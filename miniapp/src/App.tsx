import { MotionConfig } from "motion/react";
import { useEffect, useSyncExternalStore } from "react";
import type { Store } from "./data/store.ts";
import { StoreContext, useApp } from "./data/view.ts";
import { t } from "./i18n/index.ts";
import { Navigation, type Route, type Tab, useNav } from "./nav.tsx";
import { CategoriesScreen } from "./screens/Categories.tsx";
import { Compose } from "./screens/Compose.tsx";
import { Expenses } from "./screens/Expenses.tsx";
import { FriendScreen } from "./screens/FriendScreen.tsx";
import { Home } from "./screens/Home.tsx";
import { InviteScreen } from "./screens/InviteScreen.tsx";
import { Settings } from "./screens/Settings.tsx";
import { SplitScreen } from "./screens/SplitScreen.tsx";
import { TabBar } from "./screens/TabBar.tsx";
import { onSettings, onTheme, paintBars, ready, theme } from "./telegram.ts";
import { Cat } from "./ui/Cat.tsx";
import { Empty } from "./ui/kit.tsx";
import { Toasts } from "./ui/toast.tsx";

/** While the app is on the screen, news from others come in this often. */
const SYNC_EVERY_MS = 25_000;

/** `start` is what followed `?startapp=` in the link, see packages/server/src/bot.ts. */
export function App({ store, start }: { store: Store; start: string | null }) {
  const shade = useSyncExternalStore(onTheme, theme);
  useEffect(() => {
    document.documentElement.dataset.shade = shade;
    const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    paintBars(color("--field"), color("--card"));
  }, [shade]);

  useEffect(() => {
    void store.start();
    const visible = () => document.visibilityState === "visible";
    const timer = setInterval(() => { if (visible()) void store.sync(); }, SYNC_EVERY_MS);
    // Back from another chat, or from another device.
    const back = () => { if (visible()) void store.refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [store]);

  const { route, tab } = place(start);
  return (
    <StoreContext value={store}>
      <MotionConfig reducedMotion="user">
        {/* Browsers without `overflow: clip` scroll the app to a focused field: it goes back at once. */}
        <div className="app" onScroll={(event) => { event.currentTarget.scrollTop = 0; }}>
          <Ready>
            <Navigation first={route} tab={tab} tabs={(current) => <Tabs tab={current} />} screen={screen} />
          </Ready>
          <Toasts />
          <div id="sheets" />
        </div>
      </MotionConfig>
    </StoreContext>
  );
}

/** Nothing for the first moment: an empty app would look like lost data. */
function Ready({ children }: { children: React.ReactNode }) {
  const isReady = useApp((state) => state.ready);
  const gone = useApp((state) => state.gone);
  const me = useApp((state) => state.me.id);
  useEffect(() => { if (isReady) ready(); }, [isReady]);
  // After the account is deleted there is one thing left to say. Telegram closes the app; a browser shows this.
  if (gone) return <div className="layer farewell"><Empty picture={<Cat id={me} size={84} asleep />} title={t.account.gone} note={t.account.goneNote} /></div>;
  return isReady ? children : null;
}

function Tabs({ tab }: { tab: Tab }) {
  const nav = useNav();
  useEffect(() => onSettings(() => nav.open({ name: "settings" })), [nav]);
  return (
    <>
      {tab === "splits" ? <Home /> : <Expenses />}
      <TabBar />
    </>
  );
}

function screen(route: Route) {
  switch (route.name) {
    case "split": return <SplitScreen id={route.id} fresh={route.fresh} />;
    case "friend": return <FriendScreen id={route.id} />;
    case "compose": return <Compose split={route.split} expense={route.expense} repeat={route.repeat} plan={route.plan} people={route.people} flow={route.flow} photo={route.photo} />;
    case "invite": return <InviteScreen token={route.token} />;
    case "settings": return <Settings />;
    case "categories": return <CategoriesScreen />;
  }
}

/** Where a link leads: `s_<split>`, `p_<person>`, `i_<invite>`, `r_<reminder>`. */
function place(start: string | null): { route: Route | null; tab: Tab } {
  const [, kind, id = ""] = /^([spirf])_([\w.-]{1,64})$/.exec(start ?? "") ?? [];
  if (kind === "s") return { route: { name: "split", id }, tab: "splits" };
  // A photo of a receipt from the bot's chat: straight to reading it.
  if (kind === "f") return { route: { name: "compose", photo: id }, tab: "splits" };
  if (kind === "p") return { route: { name: "friend", id }, tab: "splits" };
  if (kind === "i") return { route: { name: "invite", token: id }, tab: "splits" };
  return { route: null, tab: kind === "r" ? "expenses" : "splits" };
}
