import { CURRENCIES, currencyFlag, currencyName } from "@nonbank/core";
import { useMemo, useState } from "react";
import { t } from "../i18n/index.ts";
import { useApp } from "../data/view.ts";
import { Icon } from "../ui/Icon.tsx";
import { Sheet, Tap } from "../ui/kit.tsx";
import "./currencies.css";

/** Every currency, with the ones the user already deals with on top. */
export function CurrencySheet({ open, value, onChoose, onClose }: {
  open: boolean; value: string | null; onChoose: (currency: string) => void; onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} tall title={t.settings.currencies}>
      {open && <Currencies value={value} onChoose={(code) => { onChoose(code); onClose(); }} />}
    </Sheet>
  );
}

function Currencies({ value, onChoose }: { value: string | null; onChoose: (currency: string) => void }) {
  const { settings, splits, expenses } = useApp((s) => s);
  const [search, setSearch] = useState("");
  const all = useMemo(() => {
    const used = new Set([settings.currency, ...splits.map((s) => s.currency), ...expenses.map((e) => e.currency), "EUR", "USD"]);
    return [...used, ...CURRENCIES.filter((code) => !used.has(code))].map((code) => ({ code, name: currencyName(code, t.locale) }));
  }, [settings.currency, splits, expenses]);
  const wanted = search.trim().toLowerCase();
  const shown = wanted ? all.filter(({ code, name }) => code.toLowerCase().startsWith(wanted) || name.toLowerCase().includes(wanted)) : all;
  return (
    <>
      <label className="search">
        <Icon name="search" size={20} />
        <input id="currency-search" value={search} placeholder={t.settings.searchCurrency} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
      </label>
      <div className="scroll currencies">
        {shown.map(({ code, name }) => (
          <Tap key={code} className="row" feel="select" whileTap={{ scale: 0.985 }} onClick={() => onChoose(code)}>
            <span className="tile">{currencyFlag(code)}</span>
            <span className="row-text"><span className="row-title">{name}</span><span className="row-note">{code}</span></span>
            {code === value && <Icon name="check" size={20} />}
          </Tap>
        ))}
      </div>
    </>
  );
}
