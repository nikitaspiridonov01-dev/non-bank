import { MotionConfig } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Store } from "./data/store.ts";
import { StoreContext, useApp } from "./data/view.ts";
import { languageFor, remember, setLanguage, spoken, t } from "./i18n/index.ts";
import { accessPart } from "./lib/access.ts";
import { walletsPart } from "./lib/chain.ts";
import { paidByPhone } from "./lib/feed.ts";
import { payPart } from "./lib/pay.ts";
import { claimsPart } from "./lib/claims.ts";
import { peoplePart } from "./lib/people.ts";
import { setSounds } from "./lib/sound.ts";
import { type Later, bringTheRest, later, useLater, usePart } from "./lib/later.ts";
import { unfinishedPart } from "./lib/unfinished.ts";
import { Header, Navigation, type Route, useNav } from "./nav.tsx";
import { Compose } from "./screens/Compose.tsx";
import { ExpenseScreen } from "./screens/ExpenseScreen.tsx";
import { Failed } from "./screens/Failed.tsx";
import { Home } from "./screens/Home.tsx";
import { SplitScreen } from "./screens/SplitScreen.tsx";
import { language, onSettings, onTheme, paintBars, ready, theme } from "./telegram.ts";
import { Cat } from "./ui/Cat.tsx";
import "./ui/anchor.ts";
import { onSheet, stands } from "./ui/frame.ts";
import { useCopyOnHold } from "./ui/hold.ts";
import { Icon } from "./ui/Icon.tsx";
import { Empty, Tap } from "./ui/kit.tsx";
import { boards, lands, useAfterwards } from "./ui/splash.tsx";
import { Toasts, toast } from "./ui/toast.tsx";

/** While the app is on the screen, news from others come in this often. */
const SYNC_EVERY_MS = 25_000;
/** The app has been standing for this long, and what moves as it opens has come to rest: what it didn't need to get there is fetched now. */
const REST_AFTER_MS = 600;

/** Opened once in a while, and not small: it comes in a file of its own (lib/later.ts). */
const settings = later(() => import("./screens/Settings.tsx"), true);
/** Seen once by whoever comes by a link to a split, and by nobody else: asked for as soon as the app knows that it was opened by one. */
const invitation = later(() => import("./screens/InviteScreen.tsx"));
/** The list of categories, and the screen one is named and given a picture on: here by the time someone taps the plus among the bubbles. */
const categories = later(() => import("./screens/Categories.tsx"), true);

/**
 * A screen from a file of its own. Should that not be here yet, its place is
 * empty for the moment it takes, or the picture the app opens with stays
 * over it (`data-coming`, see ui/splash.tsx); if it can't be fetched, that
 * is said.
 */
function LaterScreen<T>({ part, children }: { part: Later<T>; children: (part: T) => React.ReactNode }) {
  const { here, failed, again } = usePart(part);
  if (here) return children(here);
  return <div className="layer" data-coming={failed ? undefined : ""}><Header />{failed && <Failed again={again} />}</div>;
}

/** `start` is what followed `?startapp=` in the link, see packages/server/src/bot.ts. */
export function App({ store, start }: { store: Store; start: string | null }) {
  const shade = useSyncExternalStore(onTheme, theme);
  // What Telegram draws over the app is of the sky under it: the pages of people have one of their own, and so have those of groups, see .garden.
  const [top, setTop] = useState<Route["name"] | null>(null);
  const sky = top === "friend" || top === "person" ? "--garden" : top === "group" || top === "groupEdit" || top === "join" ? "--camp" : "--field";
  useEffect(() => {
    document.documentElement.dataset.shade = shade;
    const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    // Under the app is what the window leaves to a keyboard, see `onSheet`. The first page is sky down to its lower edge.
    const paint = () => paintBars(color(sky), color(onSheet.now() ? "--card" : top === null ? "--low" : "--page"));
    paint();
    return onSheet.listen(paint);
  }, [shade, sky, top]);
  useLayoutEffect(() => boards(store.state.me.id), [store]);

  useEffect(() => {
    void store.start();
    const visible = () => document.visibilityState === "visible";
    const timer = setInterval(() => { if (visible()) void store.poll(); }, SYNC_EVERY_MS);
    // Back from another chat, or from another device.
    const back = () => { if (visible()) void store.refresh(); };
    document.addEventListener("visibilitychange", back);
    // The connection is back: what was made without it goes now, and what others did comes.
    window.addEventListener("online", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, [store]);

  // The language the settings name, or Telegram's own while they name none. The settings come after the first
  // screen, and say what was picked on another device as well; a change of language draws every screen again.
  const chosen = useSyncExternalStore(store.subscribe, () => (store.state.ready ? store.state.settings.language : null));
  const [speaks, setSpeaks] = useState(spoken);
  const [reopen, setReopen] = useState<Route | null | undefined>(undefined);
  const last = useRef(top);
  last.current = top;
  useEffect(() => {
    if (chosen === null) return;
    remember(chosen);
    if (languageFor(chosen || language) === spoken()) return;
    let late = false;
    void setLanguage(chosen || language).then((changed) => {
      if (late) return;
      if (!changed) return toast(t.settings.languageFailed);
      // Picked in the settings: that is where the user still is, now in the other language.
      setReopen(last.current === "settings" ? { name: "settings" } : null);
      setSpeaks(spoken());
    });
    return () => { late = true; };
  }, [chosen]);

  const frame = useRef<HTMLDivElement>(null);
  useCopyOnHold(frame);
  // The app stands as tall as its place is with no keyboard, and stays so while something is typed.
  useEffect(() => stands(frame.current!), []);

  const [{ route, due }] = useState(() => place(start));
  // On its way while the app is still being told who is who.
  useEffect(() => {
    const part = route?.name === "invite" ? invitation : route?.name === "join" ? peoplePart : null;
    void part?.load().catch(() => {});
  }, [route]);
  return (
    <StoreContext value={store}>
      <MotionConfig reducedMotion="user">
        {/* Browsers without `overflow: clip` scroll the app to a focused field: it goes back at once. */}
        <div className="app" ref={frame} onScroll={(event) => { event.currentTarget.scrollTop = 0; }}>
          <Ready>
            <Navigation key={speaks} first={reopen === undefined ? route : reopen} home={<Main due={reopen === undefined ? due : null} />} screen={screen} onTop={setTop} />
          </Ready>
          <Toasts />
          <div id="sheets" />
        </div>
      </MotionConfig>
    </StoreContext>
  );
}

/** Nothing until there is something to show: an empty app would look like lost data. The picture it opens with is over it until then. */
function Ready({ children }: { children: React.ReactNode }) {
  const isReady = useApp((state) => state.ready);
  const gone = useApp((state) => state.gone);
  const me = useApp((state) => state.me.id);
  const sounds = useApp((state) => state.settings.sounds);
  useEffect(() => setSounds(sounds), [sounds]);
  useLayoutEffect(() => { if (isReady || gone) lands(me); }, [isReady, gone, me]);
  useEffect(() => {
    if (!isReady) return;
    ready();
    const rest = setTimeout(bringTheRest, REST_AFTER_MS);
    return () => clearTimeout(rest);
  }, [isReady]);
  // After the account is deleted there is one thing left to say. Telegram closes the app; a browser shows this.
  if (gone) return <div className="layer farewell"><Empty picture={<Cat id={me} size={84} asleep />} title={t.account.gone} note={t.account.goneNote} /></div>;
  return isReady ? children : null;
}

/** The home screen, and over it the plus that adds an expense: the user's own until someone else is in it. */
function Main({ due }: { due: string | null }) {
  const nav = useNav();
  useEffect(() => onSettings(() => nav.open({ name: "settings" })), [nav]);
  // Asked for by whoever has paid for something with a phone that tells of it, now or before, and by nobody else.
  const paid = useLater(payPart, useApp((state) => state.bought.length > 0 || state.expenses.some(({ id }) => paidByPhone(id))));
  const unfinished = useAfterwards(unfinishedPart);
  const access = useAfterwards(accessPart, useApp((state) => state.settings.access !== ""));
  return (
    <>
      <Home />
      <Tap className="fab" aria-label={t.create.title} feel="thud" whileTap={{ scale: 0.92 }} onClick={() => nav.open({ name: "compose" })}>
        <Icon name="plus" size={28} />
      </Tap>
      {unfinished && <unfinished.Waiting />}
      {access && <access.Keeping />}
      {due && <Due id={due} />}
      {paid && <paid.Arrivals />}
    </>
  );
}

/**
 * The bot wrote that something is due, and its button led here: the thing
 * itself is opened, once it is known. A planned expense by its id; one that
 * repeats by the latest it has added, or by its rule if it has added none.
 */
function Due({ id }: { id: string }) {
  const nav = useNav();
  const expenses = useApp((state) => state.expenses);
  const repeats = useApp((state) => state.repeats);
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    const expense = expenses.find((one) => one.id === id) ?? expenses.find((one) => one.id.startsWith(`${id}.`));
    const repeat = repeats.find((one) => one.id === id);
    // Not here yet: the Telegram cloud may still bring it.
    if (!expense && !repeat) return;
    opened.current = true;
    // An expense is shown; a rule that has added nothing yet can only be changed.
    nav.open(expense ? { name: "expense", id: expense.id } : { name: "compose", repeat: repeat! });
  }, [expenses, repeats, id, nav]);
  return null;
}

function screen(route: Route) {
  switch (route.name) {
    case "split": return <SplitScreen id={route.id} fresh={route.fresh} />;
    case "claim": return <LaterScreen part={claimsPart}>{({ Mark }) => <Mark id={route.id} card={route.card} />}</LaterScreen>;
    case "friend": return <LaterScreen part={peoplePart}>{({ FriendScreen }) => <FriendScreen id={route.id} />}</LaterScreen>;
    case "friends": return <LaterScreen part={peoplePart}>{({ FriendsScreen }) => <FriendsScreen />}</LaterScreen>;
    case "group": return <LaterScreen part={peoplePart}>{({ GroupScreen }) => <GroupScreen id={route.id} fresh={route.fresh} />}</LaterScreen>;
    case "join": return <LaterScreen part={peoplePart}>{({ JoinScreen }) => <JoinScreen token={route.token} />}</LaterScreen>;
    case "groupEdit": return <LaterScreen part={peoplePart}>{({ GroupEdit }) => <GroupEdit id={route.id} first={route.first} />}</LaterScreen>;
    case "expense": return <ExpenseScreen id={route.id} />;
    case "person": return <LaterScreen part={peoplePart}>{({ NewFriend }) => <NewFriend onAdded={route.onAdded} />}</LaterScreen>;
    case "compose": return <Compose split={route.split} expense={route.expense} card={route.card} repeat={route.repeat} plan={route.plan} people={route.people} group={route.group} flow={route.flow} photo={route.photo} scan={route.scan} resume={route.resume} />;
    case "invite": return <LaterScreen part={invitation}>{({ InviteScreen }) => <InviteScreen token={route.token} />}</LaterScreen>;
    case "settings": return <LaterScreen part={settings}>{({ Settings }) => <Settings />}</LaterScreen>;
    case "categories": return <LaterScreen part={categories}>{({ CategoriesScreen }) => <CategoriesScreen />}</LaterScreen>;
    case "category": return <LaterScreen part={categories}>{({ CategoryScreen }) => <CategoryScreen id={route.id} called={route.title} onSaved={route.onSaved} />}</LaterScreen>;
    case "access": return <LaterScreen part={accessPart}>{({ Screen }) => <Screen />}</LaterScreen>;
    case "pay": return <LaterScreen part={payPart}>{({ Screen }) => <Screen bought={route.bought} look={route.look} phone={route.phone} />}</LaterScreen>;
    case "wallets": return <LaterScreen part={walletsPart}>{({ Screen }) => <Screen wallet={route.wallet} move={route.move} />}</LaterScreen>;
  }
}

/** Where a link leads: `s_<split>`, `p_<person>`, `g_<group>`, `i_<invite>` to a split and `j_<invite>` to a group, `e_<what was bought>` to look at and `b_<what was bought>` to split, `a_<an iPhone that is to tell of its payments>`, `m_<a split whose receipt the reader is to tick their own items of>`, `r_<reminder>`. */
function place(start: string | null): { route: Route | null; due: string | null } {
  const [, kind, id = ""] = /^([spgijrfbeam])_([\w.-]{1,64})$/.exec(start ?? "") ?? [];
  if (kind === "s") return { route: { name: "split", id }, due: null };
  if (kind === "m") return { route: { name: "claim", id }, due: null };
  // A photo of a receipt from the bot's chat: straight to reading it.
  if (kind === "f") return { route: { name: "compose", photo: id }, due: null };
  if (kind === "p") return { route: { name: "friend", id }, due: null };
  if (kind === "g") return { route: { name: "group", id }, due: null };
  if (kind === "i") return { route: { name: "invite", token: id }, due: null };
  if (kind === "j") return { route: { name: "join", token: id }, due: null };
  if (kind === "b") return { route: { name: "pay", bought: id }, due: null };
  if (kind === "e") return { route: { name: "pay", bought: id, look: true }, due: null };
  if (kind === "a") return { route: { name: "pay", phone: id }, due: null };
  // What a reminder is about is the user's own, and may not have come from their cloud yet.
  return { route: null, due: kind === "r" ? id : null };
}
