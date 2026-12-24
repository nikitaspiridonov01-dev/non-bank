import { CURRENCIES, currencyFlag, currencyName, rate } from "@nonbank/core";
import { useEffect, useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import { useApp } from "../data/view.ts";
import { marketRate } from "../lib/format.ts";
import { Icon } from "../ui/Icon.tsx";
import { Rows, Sheet, Tap } from "../ui/kit.tsx";
import { Pic, warm } from "../ui/Pic.tsx";
import "./currencies.css";

/**
 * Every currency, with the ones the user already deals with on top. With
 * `from`, only those it has a market rate to.
 */
export function CurrencySheet({ open, value, from, onChoose, onClose }: {
  open: boolean; value: string; from?: string; onChoose: (currency: string) => void; onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} tall title={t.settings.currencies}>
      {open && <Currencies value={value} from={from} onChoose={(code) => { onChoose(code); onClose(); }} />}
    </Sheet>
  );
}

/** How tall a row of the list is: see `.currencies .row`. */
const ROW = 64;

function Currencies({ value, from, onChoose }: { value: string; from?: string; onChoose: (currency: string) => void }) {
  const { settings, splits, expenses, rates } = useApp((s) => s);
  const [search, setSearch] = useState("");
  const all = useMemo(() => {
    const used = new Set([settings.currency, ...splits.map((s) => s.currency), ...expenses.map((e) => e.currency), "EUR", "USD"]);
    return [...used, ...CURRENCIES.filter((code) => !used.has(code))].map((code) => ({ code, name: currencyName(code, t.locale) }));
  }, [settings.currency, splits, expenses]);
  // The flags of the rows further down are drawn while the list is looked at, not when they are scrolled to.
  useEffect(() => warm(all.map(({ code }) => currencyFlag(code))), [all]);
  const wanted = search.trim().toLowerCase();
  const found = all.filter(({ code, name }) => code.toLowerCase().startsWith(wanted) || name.toLowerCase().includes(wanted));
  const shown = from ? found.filter(({ code }) => rate(from, code, rates) !== null) : found;
  // What one of the main currency is in each: the reason to look a currency up, more often than not.
  const main = from ?? settings.currency;
  const worth = (code: string) => {
    const pair = code === main ? null : marketRate(main, code, rates);
    return pair === null ? "" : ` · ${t.settings.oneIs(...pair)}`;
  };
  return (
    <>
      <label className="search">
        <Icon name="search" size={20} />
        <input id="currency-search" value={search} placeholder={t.settings.searchCurrency} onChange={(e) => setSearch(e.target.value)} autoComplete="off" autoCorrect="off"
          enterKeyHint="search" data-finds="" />
      </label>
      <Rows items={shown} tall={ROW} about={wanted} className="currencies"
        empty={<p>{found.length > 0 ? t.settings.noRate(found.map(({ code }) => code).join(", ")) : t.nothingFound}</p>}>
        {({ code, name }) => (
          <Tap key={code} className="row" feel="select" whileTap={{ scale: 0.985 }} onClick={() => onChoose(code)}>
            <span className="tile"><Pic emoji={currencyFlag(code)} size={32} /></span>
            <span className="row-text"><span className="row-title">{name}</span><span className="row-note">{code}{worth(code)}</span></span>
            {code === value && <Icon name="check" size={20} />}
          </Tap>
        )}
      </Rows>
    </>
  );
}
