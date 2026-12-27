import { useEffect, useSyncExternalStore } from "react";
import { t } from "../i18n/index.ts";
import { onTheme, theme } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Sky } from "../ui/Sky.tsx";
import { lands } from "../ui/splash.tsx";
import "./outside.css";

/** What the app's address shows in an ordinary browser. */
export function Outside() {
  const shade = useSyncExternalStore(onTheme, theme);
  useEffect(() => { document.documentElement.dataset.shade = shade; }, [shade]);
  useEffect(() => lands(), []);
  return (
    <div className="outside">
      <Sky />
      <Cat id="u1001" size={120} />
      <h1>{t.outside.title}</h1>
      <p>{t.outside.note}</p>
      <a className="button main" href="/">{t.outside.site}</a>
    </div>
  );
}
