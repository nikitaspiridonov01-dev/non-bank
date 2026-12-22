// What a line of a receipt is, told by its words alone: something bought, a
// fee, a discount, the grand total, or a line nobody bought (tax, payment,
// change, the waiter's name).

export type LineVerdict = "keep" | "fee" | "discount" | "total" | "notProduct";

/** The bare word "total" is only here: in any language it is the best sign of the grand total. */
const TOTAL_WORDS = [
  "total", "grand total", "amount due", "total due", "balance due",
  "итого", "всего", "к оплате",
  "gesamt", "endsumme", "zu zahlen",
  "à payer",
  "totale",
  "ukupno", "ukupan iznos", "za naplatu",
  "укупно", "укупан износ", "за наплату",
  "razem", "do zapłaty", "do zaplaty",
  "totaal",
];

const NOT_PRODUCT_WORDS = [
  // Subtotals
  "subtotal", "sub-total", "sub total", "sous-total", "subtotale",
  "промежуточная", "промежуточный итог", "tussentotaal", "zwischensumme",
  "międzysuma", "miedzysuma",

  // Payment
  "cash", "credit", "debit", "card", "visa", "mastercard", "amex",
  "наличные", "карта", "картой",
  "gotovina", "kartica",
  "kreditkarte", "ec-karte", "bargeld",
  "espèces", "carte bancaire",
  "efectivo", "tarjeta",
  "dinheiro", "cartão", "cartao",
  "contanti",
  "gotówka", "gotowka",
  "apple pay", "google pay",

  // Change
  "change", "сдача", "rückgeld", "ruckgeld", "rendu",
  "monnaie", "vuelto", "troco", "kusur", "reszta", "resto",

  // Loyalty points
  "loyalty", "points", "бонусы", "punti", "pontos",
  "puntos", "punkty",

  // The receipt itself, thanks, contacts. The phone labels keep their
  // punctuation: a "Phone charger" is a product.
  "receipt", "чек", "rachunek", "paragon", "rechnung",
  "ricevuta", "recibo",
  "thank you", "спасибо", "danke", "merci", "gracias",
  "obrigado", "grazie", "hvala", "dziękuję", "dziekuje",
  "operator", "cashier", "касса", "kassa", "kasjer",
  "phone:", "tel.", "tel:", "телефон", "address", "адрес",
  "tax id", "инн", "vat id", "nip", "regon",
  "void", "refund", "возврат",
  "balance", "баланс", "saldo",

  // Staff, table, order
  "waiter", "server", "host", "hostess",
  "table", "guest", "ticket", "tab",
  "open", "opened", "closed",
  "order no", "order number",
  "официант", "стол",
  "kelner",
  "kellner", "tisch",
  "serveur", "serveuse",
  "camarero", "mesero", "mesa",
  "garçom", "garcom",
  "cameriere", "tavolo",

  // Labels on the order summaries of delivery apps
  "статус", "позиции", "доставка",
];

/**
 * Serbian printers use every case form (касир, касира, касиром), so these
 * match with any ending: cashier, waiter, turnover, articles, name, mark,
 * rate, counter, bill, fiscal device. Cyrillic only: a Latin stem would
 * catch words of other languages.
 */
const NOT_PRODUCT_STEMS = [
  "касир", "конобар", "промет", "артикл", "назив", "ознак", "стопа", "броач", "рачун", "пфр",
];

/** Tax is already inside the total and is nobody's purchase, so it never becomes a line. */
const TAX_WORDS = [
  "vat", "tax", "taxes", "tva", "iva", "mwst", "ust", "umsatzsteuer",
  "ндс", "nds", "налог", "nalog", "podatek", "pdv", "porez",
  "impôt", "impot", "impuesto",
];
const TAX_STEMS = ["пореск", "порез"];

/**
 * "Charge" counts only with a word before it: a "Charge cable" is a
 * product. Tips are not here: a tip is only ever marked by hand.
 */
const FEE_WORDS = [
  "fee", "fees", "surcharge",
  "service charge", "service fee", "delivery fee", "handling fee",
  "booking fee", "processing fee", "convenience fee",
  "cover charge", "booking charge", "extra charge", "minimum charge",
  "svc charge", "svc fee", "svc. charge", "svc. fee",
  "сбор", "сервисный сбор", "комиссия", "доставка",
  "gebühr", "gebuehr", "servicegebühr", "lieferung",
  "frais", "frais de service", "frais de livraison", "supplément",
  "tarifa de servicio", "cargo por servicio", "envío", "envio",
  "supplemento", "coperto", "consegna",
  "taxa de serviço", "taxa de entrega",
  "opłata", "oplata", "dostawa",
  "servis", "naknada", "dostava",
];

/**
 * "Service" in Russian and Serbian. This also takes a salon's "Услуга
 * стрижки" for a fee, but a wrong icon there costs less than a restaurant's
 * service charge counted as somebody's dish.
 */
const FEE_STEMS = ["обслуживан", "услуг", "сервис"];

/** Without "deal", "off" and "save" on purpose: those are found in product names. */
const DISCOUNT_WORDS = [
  "discount", "promo", "promotion", "rebate",
  "voucher", "coupon", "loyalty discount",
  "savings", "markdown", "marked down",
  "clearance", "% off", "%off",
  "скидка", "скидки", "скидку", "акция", "промо",
  "скидочка", "распродажа",
  "rabatt", "nachlass", "ermäßigung", "preisnachlass",
  "remise", "réduction", "reduction", "ristourne",
  "descuento", "rebaja", "oferta",
  "sconto", "ribasso", "saldo",
  "desconto",
  "rabat", "zniżka", "znizka", "obniżka", "obnizka",
  "popust", "akcija", "sniženje", "snizenje",
];

// Whole words, by hand. JS's `\b` only knows ASCII letters, and a lookbehind
// keeps Safari before 16.4 from loading the script at all. So the text is
// taken run by run, a word or what lies between two words, and a keyword is
// tried only where a run starts. Accents typed as separate characters and
// invisible formatting characters don't end a word.
const MARK = String.raw`[\p{Grapheme_Extend}\p{Cf}]`;
const LETTER = String.raw`(?!${MARK})[\p{Alphabetic}\p{M}\p{Nd}\p{Pc}]`;
const WORD = `${LETTER}(?:${LETTER}|${MARK})*`;
const BETWEEN = `(?:(?!${LETTER})[^])+`;
const WORD_END = `(?!${LETTER}|${MARK})`;

/** Captures what `source` matches at the edge of a word; everything else matches without a capture. */
const atWordEdge = (source: string) =>
  new RegExp(`^${BETWEEN}|(${source})|${WORD}|${BETWEEN}`, "giu");

const sourceOf = (word: string) => word
  .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  // Words of a phrase come apart in many ways: "Service  charge", "Service-charge".
  .replaceAll(" ", String.raw`[\s\-]+`)
  // In capitals ß is SS: "ERMÄSSIGUNG".
  .replace(/ß|ss/g, "(?:ß|ss)");

function anyOf(words: readonly string[], stems: readonly string[] = []): RegExp {
  const endsInLetter = (word: string) => /\p{L}$/u.test(word);
  const whole = [
    ...words.filter(endsInLetter).map(sourceOf),
    ...stems.map((stem) => String.raw`${stem}\p{L}*`),
  ].join("|");
  // A label like "tel." ends in a dot, so its edge is where the number after it starts.
  const labels = words.filter((word) => !endsInLetter(word)).map((word) => `|${sourceOf(word)}(?=${LETTER})`);
  return atWordEdge(`(?:${whole})${WORD_END}${labels.join("")}`);
}

const TOTAL = anyOf(TOTAL_WORDS);
const NOT_PRODUCT = anyOf([...NOT_PRODUCT_WORDS, ...TAX_WORDS], [...NOT_PRODUCT_STEMS, ...TAX_STEMS]);
const TAX = anyOf(TAX_WORDS, TAX_STEMS);
const FEE = anyOf(FEE_WORDS, FEE_STEMS);
const DISCOUNT = anyOf(DISCOUNT_WORDS);

/** Masked cards (XX 1234), dates, links and e-mail addresses. */
const NOT_PRODUCT_AT_EDGE = atWordEdge([
  String.raw`x{2,}\s?\p{Nd}{2,4}${WORD_END}`,
  String.raw`\p{Nd}{1,2}[.\/\-]\p{Nd}{1,2}[.\/\-]\p{Nd}{2,4}${WORD_END}`,
  String.raw`\p{Nd}{4}[.\/\-]\p{Nd}{1,2}[.\/\-]\p{Nd}{1,2}${WORD_END}`,
  String.raw`\p{Nd}{1,2}\s+\p{L}{3,}\s+(?:19|20)\p{Nd}{2}${WORD_END}`,
  String.raw`https?:\/\/`,
  String.raw`[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}${WORD_END}`,
].join("|"));

/**
 * Masked cards (**** 1234, "ending in 1234") and phone numbers. A phone has
 * nine digits or more, counted without the spaces and brackets between them:
 * grocery names on fiscal receipts end in a seven-digit code and a bracket.
 */
const NOT_PRODUCT_ANYWHERE =
  /\*{2,}\s?\p{Nd}{2,4}|ending\s+in\s+\p{Nd}{2,4}|\+?\p{Nd}(?:[\s\-()]*\p{Nd}){8,}/iu;

function has(keywords: RegExp, text: string): boolean {
  for (const match of text.matchAll(keywords)) if (match[1] !== undefined) return true;
  return false;
}

const without = (keywords: RegExp, text: string) =>
  text.replace(keywords, (run: string, keyword?: string) => (keyword === undefined ? run : " "));

/**
 * The order matters: "Total discount" is a discount, "VAT id" is no fee, and
 * the total is what nothing more specific claims.
 */
export function classifyLine(text: string): LineVerdict {
  // `trim` leaves zero-width spaces, and one at the end would hide the end of the last word.
  const line = text.replace(/^[\s\u200B]+|[\s\u200B]+$/g, "");
  const words = line.toLowerCase();
  if (line === "") return "notProduct";
  if (has(DISCOUNT, words)) return "discount";
  if (has(NOT_PRODUCT, words)) return "notProduct";
  if (has(FEE, words)) return "fee";
  // As printed: lowercasing puts a separate dot into "27 NİSAN 2026", and the month falls apart.
  if (has(NOT_PRODUCT_AT_EDGE, line) || NOT_PRODUCT_ANYWHERE.test(line)) return "notProduct";
  if (has(TOTAL, words)) return "total";
  return "keep";
}

export const isTaxLine = (text: string): boolean => has(TAX, text.toLowerCase());

/**
 * True when no word of three letters or more is left once the total and
 * not-a-product keywords are taken out: "TOTAL", "Card **** 1234", "Tax ID
 * 123". The keyword lists also hit products that a model rightly read as
 * items, "Colgate Total 75ml" or "Table salt"; this tells the two apart.
 */
export function isBareLabel(text: string): boolean {
  return !/\p{L}{3,}/u.test(without(TOTAL, without(NOT_PRODUCT, text.toLowerCase())));
}
