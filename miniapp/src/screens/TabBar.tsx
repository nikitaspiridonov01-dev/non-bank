import { t } from "../i18n/index.ts";
import { type Tab, useNav } from "../nav.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { Tap } from "../ui/kit.tsx";
import "./tabbar.css";

/** The two halves of the app and, between them, the button that adds an expense. */
export function TabBar() {
  const nav = useNav();
  const tab = (value: Tab, icon: IconName) => (
    <Tap className={nav.tab === value ? "tab on" : "tab"} aria-current={nav.tab === value ? "page" : undefined}
      feel={nav.tab === value ? null : "select"} onClick={() => nav.setTab(value)}>
      <Icon name={icon} /><span>{t.tabs[value]}</span>
    </Tap>
  );
  return (
    <nav className="tabbar">
      {tab("splits", "people")}
      {/* Among the splits the question is who to share it with; among one's own expenses there is nothing to ask. */}
      <Tap className="tabbar-add" aria-label={t.create.title} feel="thud" onClick={() => nav.open({ name: "compose", flow: nav.tab === "splits" })}>
        <Icon name="plus" size={28} />
      </Tap>
      {tab("expenses", "wallet")}
    </nav>
  );
}
