import { COINS, CURRENCIES, currencyFlag, currencyName, isCoin, rate } from "@nonbank/core";
import { useEffect, useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import { useApp } from "../data/view.ts";
import { useCoinBook } from "../lib/coins.ts";
import { marketRate, titled } from "../lib/format.ts";
import { openPage } from "../telegram.ts";
import { Icon } from "../ui/Icon.tsx";
import { Rows, Segmented, Sheet, Tap } from "../ui/kit.tsx";
import { Drawn, Pic, warm } from "../ui/Pic.tsx";
import "./currencies.css";

/**
 * Every currency, with the ones the user already deals with on top, and
 * next to them the coins: an expense can be in tether as it can be in
 * euros. With `from`, only those it has a market rate to.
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

/** The two lists: the money of countries, and coins. */
type Kind = "money" | "coins";
type Entry = { code: string; name: string };

/** Where the rates come from. CC asks to be named next to them. */
const CC = "https://ccvia.app";

function Currencies({ value, from, onChoose }: { value: string; from?: string; onChoose: (currency: string) => void }) {
  const { settings, splits, expenses, rates } = useApp((s) => s);
  const [search, setSearch] = useState("");
  // The list the chosen one is in is the one that is open.
  const [kind, setKind] = useState<Kind>(isCoin(value) ? "coins" : "money");
  const other: Kind = kind === "money" ? "coins" : "money";
  // What the coins are called and how they are drawn comes while the sheet is looked at; until then they go by their codes.
  const book = useCoinBook();
  const lists = useMemo((): Record<Kind, Entry[]> => {
    const used = [...new Set([settings.currency, ...splits.map((s) => s.currency), ...expenses.map((e) => e.currency)])];
    const mine = new Set([...used.filter((code) => !isCoin(code)), "EUR", "USD"]);
    const held = used.filter(isCoin);
    return {
      money: [...mine, ...CURRENCIES.filter((code) => !mine.has(code))].map((code) => ({ code, name: titled(currencyName(code, t.locale)) })),
      coins: [...held, ...COINS.filter((code) => !held.includes(code))].map((code) => ({ code, name: book?.name(code) ?? code })),
    };
  }, [settings.currency, splits, expenses, book]);
  // The flags of the rows further down are drawn while the list is looked at, not when they are scrolled to.
  useEffect(() => warm(lists.money.map(({ code }) => currencyFlag(code))), [lists.money]);
  const wanted = search.trim().toLowerCase();
  const match = (list: readonly Entry[], asked = wanted) => {
    const found = list.filter(({ code, name }) => code.toLowerCase().startsWith(asked) || name.toLowerCase().includes(asked));
    return { found, shown: from ? found.filter(({ code }) => rate(from, code, rates) !== null) : found };
  };
  const [here, there] = [match(lists[kind]), match(lists[other])];
  // Typed for what only the other list has: that list comes up, nobody has to go and look for it.
  const type = (text: string) => {
    setSearch(text);
    const asked = text.trim().toLowerCase();
    if (asked && match(lists[kind], asked).shown.length === 0 && match(lists[other], asked).shown.length > 0) setKind(other);
  };
  // While something is looked for, each list says how much of it it has.
  const named = (list: Kind, found: number) => (wanted ? t.settings.kinds.found(t.settings.kinds[list], found) : t.settings.kinds[list]);
  const count = (list: Kind) => (list === kind ? here : there).shown.length;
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
        <input id="currency-search" value={search} placeholder={t.settings.searchCurrency} onChange={(e) => type(e.target.value)} autoComplete="off" autoCorrect="off"
          enterKeyHint="search" data-finds="" />
      </label>
      <div className="currencies-kind">
        <Segmented label={t.settings.kinds.label} value={kind} onChange={setKind}
          options={[{ value: "money", label: named("money", count("money")) }, { value: "coins", label: named("coins", count("coins")) }]} />
      </div>
      <Rows items={here.shown} tall={ROW} about={`${kind} ${wanted}`} className="currencies"
        empty={<p>{here.found.length > 0 ? t.settings.noRate(here.found.map(({ code }) => code).join(", ")) : t.nothingFound}</p>}>
        {({ code, name }) => (
          <Tap key={code} className="row" feel="select" whileTap={{ scale: 0.985 }} onClick={() => onChoose(code)}>
            <span className="tile">{kind === "coins" && book ? <Drawn art={book.art(code)} /> : <Pic emoji={currencyFlag(code)} size={32} />}</span>
            <span className="row-text"><span className="row-title">{name}</span><span className="row-note">{code}{worth(code)}</span></span>
            {code === value && <Icon name="check" size={20} />}
          </Tap>
        )}
      </Rows>
      {rates && (
        <p className="rates-by">
          <span>{t.settings.ratesNote}</span>
          <Tap feel={null} onClick={() => openPage(CC)}>{t.settings.ratesBy}</Tap>
        </p>
      )}
    </>
  );
}
