// What a phone tells of a payment it has just made with Apple Pay: the name
// of the shop and the sum, both as texts, and nothing else (the automations
// of Apple's Shortcuts; docs/telegram-mini-app-migration-plan.md, 3.21).
//
// The sum is written the way that phone writes money: "RSD 1,240.00",
// "12,34 €", "CA$4.50", "1 234,56 kr". Which currency it is has to be read
// off its sign, and several share one: the dollar sign on a phone from
// Canada is a Canadian dollar. So the user's main currency is asked first
// and then the money of the place they are in, before the best known.

import { CURRENCIES, currencyOfRegion } from "./currency.ts";
import { type Minor, maxAmount, minorDigits, toMinor } from "./money.ts";

/** What is known of the one who paid. */
export interface Payer {
  /** Their main currency. */
  main: string;
  /** The currency of the country they are in, where their device tells. */
  home?: string | null;
  /** The languages of their phone: signs that only one of them has are looked up there. */
  languages?: readonly string[];
}

/** Signs of money in small letters and without a point at the end, each with the currencies that are written with it, the best known first. */
const SIGNS: Readonly<Record<string, string>> = {
  $: "USD CAD AUD NZD SGD HKD TWD MXN ARS CLP COP UYU BBD BMD BND BSD BZD CUP DOP FJD GYD JMD KYD LRD NAD SBD SRD TTD XCD",
  "£": "GBP EGP GIP FKP SHP SYP LBP SSP", "¥": "JPY CNY", kr: "SEK NOK DKK ISK", lei: "RON MDL", br: "BYN ETB", bs: "BOB VES", "руб": "RUB BYN", "р": "RUB BYN",
  "€": "EUR", "₹": "INR", "₽": "RUB", "₴": "UAH", "₺": "TRY", tl: "TRY", "₩": "KRW", "원": "KRW", "₪": "ILS", "₫": "VND", "đ": "VND", "฿": "THB", "₱": "PHP",
  "₸": "KZT", "₾": "GEL", "₼": "AZN", "֏": "AMD", "₦": "NGN", "₵": "GHS", "gh₵": "GHS", "₡": "CRC", "₲": "PYG", "₮": "MNT", "₭": "LAK", "៛": "KHR", "৳": "BDT",
  "zł": "PLN", "kč": "CZK", ft: "HUF", "лв": "BGN", din: "RSD", "дин": "RSD", "рсд": "RSD", km: "BAM", "км": "BAM", "ден": "MKD", rp: "IDR", rm: "MYR",
  "s/": "PEN", "b/": "PAB", q: "GTQ", r: "ZAR", "元": "CNY", "円": "JPY", fcfa: "XAF", "f cfa": "XOF", cfpf: "XPF",
};
/** What stands before a dollar sign where it isn't the two letters of the country. */
const DOLLARS: Readonly<Record<string, string>> = {
  a: "AUD", c: "CAD", r: "BRL", s: "SGD", nt: "TWD", ec: "XCD", rd: "DOP", j: "JMD", g: "GYD", n: "NAD", b: "BND", tt: "TTD", t: "TOP", si: "SBD",
};
/** The noughts of digits that are not ours: Arabic, Persian, Devanagari, Bengali, Thai. */
const NOUGHTS = [0x660, 0x6f0, 0x966, 0x9e6, 0xe50];
const FOREIGN = new RegExp(`[${NOUGHTS.map((nought) => `${String.fromCharCode(nought)}-${String.fromCharCode(nought + 9)}`).join("")}]`, "g");

/** Text as it is compared: digits and points of ours, one kind of space, and none of the marks that only turn the direction of writing. */
const plain = (text: string): string => text.normalize("NFKC").replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ")
  .replace(FOREIGN, (digit) => String(digit.charCodeAt(0) - NOUGHTS.filter((nought) => nought <= digit.charCodeAt(0)).at(-1)!)).replace(/\u066b/g, ".").replace(/\u066c/g, ",");
const signOf = (text: string): string => plain(text).trim().replace(/\.+$/, "").trim().toLowerCase();

/** What each currency is written as in a language, the short way and the one that tells it from others with the same sign. */
const books = new Map<string, ReadonlyMap<string, readonly string[]>>();
function signsIn(language: string): ReadonlyMap<string, readonly string[]> {
  const known = books.get(language);
  if (known) return known;
  const signs = new Map<string, string[]>();
  for (const currencyDisplay of ["symbol", "narrowSymbol"] as const) {
    for (const currency of CURRENCIES) {
      let sign = "";
      try {
        sign = signOf(new Intl.NumberFormat(language, { style: "currency", currency, currencyDisplay }).formatToParts(1).find(({ type }) => type === "currency")?.value ?? "");
      } catch {
        // Not a language this device knows of.
      }
      const those = signs.get(sign) ?? [];
      if (sign && !those.includes(currency)) signs.set(sign, [...those, currency]);
    }
  }
  books.set(language, signs);
  return signs;
}

/** The currencies that what stands beside a number may be, the likeliest first. */
function currenciesOf(mark: string, languages: readonly string[]): readonly string[] {
  // The code says it all: "RSD 1,240.00", "USD $12".
  const code = plain(mark).split(/[^\p{L}]+/u).find((word) => CURRENCIES.includes(word));
  if (code) return [code];
  const sign = signOf(mark);
  if (!sign) return [];
  if (Object.hasOwn(SIGNS, sign)) return SIGNS[sign]!.split(" ");
  const [, letters = "", money] = /^([a-z]{1,2})([$¥£])$/.exec(sign) ?? [];
  if (money) {
    const one = (money === "$" && Object.hasOwn(DOLLARS, letters) ? DOLLARS[letters] : undefined) ?? currencyOfRegion(letters);
    if (one) return [one];
  }
  for (const language of languages) {
    const those = signsIn(language).get(sign);
    if (those) return those;
  }
  return [];
}

/**
 * How much was paid, from the sum as the phone wrote it. Null when there is
 * none to read: some terminals don't tell it, some say nought until the
 * payment has gone through, and what is less than that is money coming back.
 */
export function readSum(text: string, { main, home = null, languages = [] }: Payer): { amount: Minor; currency: string } | null {
  const clean = plain(text);
  const found = /\d[\d.,'’ ]*/.exec(clean);
  if (!found) return null;
  const before = clean.slice(0, found.index);
  if (/^\s*[-−(]|[-−]\s*$/.test(before)) return null;
  // Between the thousands there may be a space or an apostrophe.
  const number = found[0].replace(/[ '’]/g, "").replace(/[.,]+$/, "");
  const those = currenciesOf(`${before} ${clean.slice(found.index + found[0].length)}`, languages);
  // Nothing is bought with a coin of a blockchain at a till.
  const own = CURRENCIES.includes(main) ? main : home ?? "USD";
  const currency = those.length === 0 || those.includes(own) ? own : home && those.includes(home) ? home : those[0]!;
  // The last point or comma parts off the cents where one or two digits follow it, and three only of money that is written with three.
  const cents = (placesOf(currency) === 3 ? /[.,](\d{1,3})$/ : /[.,](\d{1,2})$/).exec(number);
  const amount = toMinor(Number(`${number.slice(0, cents?.index).replace(/[.,]/g, "")}.${cents?.[1] ?? 0}`), currency);
  return amount > 0 && amount <= maxAmount(currency) ? { amount, currency } : null;
}

/** How many places a phone writes after the point: none for the dinars of Iraq, whose thousandths are there only in the books. */
const placesOf = (currency: string): number =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? minorDigits(currency);

/** What a name of a shop may take: as much as the title of an expense. */
const NAME = 60;
const isVowel = (letter: string) => /[AEIOUY]/.test(letter.normalize("NFD")[0]!) || /[АЕЁИОУЫЭЮЯЄІЇ]/.test(letter);
/** What is written in capitals throughout, whether it is a word or an abbreviation. Of three letters or fewer it is one as a rule, "KD", "DOO", "LTD"; but with a vowel between two others it is a word: "KOD", "BAR". */
const isWord = (caps: string) => caps.length > 3 || (caps.length === 3 && [...caps].map(isVowel).join() === "false,true,false");

/**
 * The name of a shop as it goes into the list. Where Apple doesn't know the
 * shop the phone has what its terminal is called, which shouts: "LIDL SRBIJA
 * KD BEOGRAD". A name of one word is a sign over a door, and stays as it is
 * written there: "IKEA".
 */
export function shopName(text: string): string {
  const name = text.normalize("NFC").replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim();
  const shouts = !/\p{Ll}/u.test(name) && (name.match(/\p{Lu}{2,}/gu) ?? []).length > 1;
  const said = shouts ? name.replace(/\p{Lu}[\p{Lu}'’]+/gu, (word) => (isWord(word) ? word[0]! + word.slice(1).toLowerCase() : word)) : name;
  if (said.length <= NAME) return said;
  const cut = said.slice(0, NAME + 1);
  return cut.slice(0, cut.lastIndexOf(" ") > NAME / 2 ? cut.lastIndexOf(" ") : NAME).trim();
}

const SHOP = /^(shop|store|merchant|seller|vendor|payee|name|title|where|händler|geschäft|commerçant|magasin|comercio|tienda|продавец|магазин|название)$/;
const SUM = /^(sum|amount|total|price|value|betrag|summe|preis|montant|somme|prix|importe|monto|suma|precio|сумма|цена)$/;
const CARD = /card|pass|kart|carte|tarjeta|карт/;
/** The address to send all this to, pasted into a field instead. */
const LINK = /^\w+:\/\//;

/**
 * What the phone sent, by the names of its fields. The app tells people to
 * call them "shop" and "sum"; but it is people who set it up, and what they
 * called by another name is told by what it says. Null when there is no
 * field for either. Both empty: it was run by hand, with nothing paid.
 */
export function toldOf(fields: readonly (readonly [name: string, value: string])[]): { shop: string; sum: string } | null {
  const said = fields.map(([name, value]) => [plain(name).trim().toLowerCase(), value.trim()] as const).filter(([name]) => !CARD.test(name));
  const named = (what: RegExp) => said.find(([name, value]) => what.test(name) && value !== "") ?? said.find(([name]) => what.test(name));
  const others = said.filter((field) => field !== named(SHOP) && field !== named(SUM) && field[1] !== "" && !LINK.test(field[1]));
  // A number with a few letters by it at the most: a sum. Whatever else there is, is the shop.
  const sum = named(SUM) ?? others.find(([, value]) => /\d/.test(value) && (value.match(/\p{L}/gu) ?? []).length <= 5);
  const shop = named(SHOP) ?? others.find((field) => field !== sum);
  return sum || shop ? { shop: shop?.[1] ?? "", sum: sum?.[1] ?? "" } : null;
}

/** The fields of a text: a line for each, "Merchant: Maxi", or only what it says. */
export function fieldsOf(text: string): [name: string, value: string][] {
  return text.split(/\r?\n/).filter((line) => line.trim() !== "").map((line) => {
    const [, name, value] = /^\s*([\p{L} ]{2,20})\s*[:=]\s*(.*)$/u.exec(line) ?? [];
    return name === undefined ? ["", line.trim()] : [name, value ?? ""];
  });
}
