// What an expense is, by what it is called: "Pizza with Mila" → 🍕, food.
//
// Four things are asked, in this order. The user's own past: what they
// called the same way before goes where they filed it then, and so does what
// they called nearly so, "Lidl Berlin" after "Lidl", when it says enough
// (`filedAs`). The words below, for what is called the way everyone calls it
// (`guess`), and those of the language in use (i18n/kinds.*.ts).
// And, where these are silent or at odds, a model on the server, which reads
// any language (the store's `kindOf`): that one takes a moment, and the
// screen shows the kind making up its mind meanwhile. When it can't tell
// either, what comes nearest is still better than nothing (`nearest`).

//
// The app's first screen does without all of this: it comes in a file of its
// own (lib/later.ts).

import { kinds } from "../i18n/index.ts";
import { plain } from "./find.ts";
import { type Filed, filedBefore, titleKey, wordsOf } from "./names.ts";

export interface Guess { emoji: string; category: string }

/**
 * Words an expense is named with, the picture they call for and the
 * category that picture belongs to. Without one they only say a picture,
 * to whoever looks for it (lib/emoji.ts). A star at the end of a word
 * stands for whatever it goes on with: a language that bends its words, or
 * joins them, has them all in one.
 */
export type Kind = readonly [words: string, emoji: string, category?: string];

/** The words in English. Another language has its own in i18n/kinds.*.ts, and these after them: names of shops and services are the same everywhere. */
export const WORDS: readonly (readonly [words: string, emoji: string, category: string])[] = [
  ["pizza pizzeria trattoria", "🍕", "food"], ["sushi ramen", "🍣", "food"], ["burger mcdonald kfc", "🍔", "food"],
  ["coffee cafe starbucks latte cappuccino espresso", "☕️", "food"], ["beer pub", "🍺", "food"], ["wine", "🍷", "food"], ["cocktail bar drink", "🍸", "food"],
  ["breakfast brunch bakery", "🥐", "food"], ["dinner lunch restaurant food meal takeaway", "🍽️", "food"], ["ice cream gelato dessert", "🍦", "food"],
  ["bbq grill steak kebab", "🍖", "food"],
  ["groceries grocery supermarket market lidl aldi tesco carrefour", "🛒", "groceries"],
  ["taxi uber bolt cab lyft", "🚕", "transport"], ["train railway", "🚆", "transport"], ["flight plane airport airline", "✈️", "transport"],
  ["bus tram metro subway", "🚌", "transport"], ["fuel petrol gas gasoline diesel", "⛽️", "transport"], ["parking car toll", "🚗", "transport"],
  ["ferry boat", "⛴️", "transport"],
  ["hotel hostel", "🏨", "hotel"], ["airbnb villa cabin", "🏡", "hotel"], ["rent flat apartment", "🏠", "rent"],
  ["electricity water internet utilities bill heating wifi", "💡", "utilities"], ["netflix spotify subscription icloud youtube", "☁️", "subscription"],
  ["cinema movie", "🍿", "entertainment"], ["concert gig festival", "🎸", "entertainment"], ["museum theatre theater", "🎭", "entertainment"],
  ["karaoke", "🎤", "entertainment"], ["bowling", "🎳", "entertainment"], ["ski skiing snowboard", "⛷️", "entertainment"],
  ["present gift birthday flowers", "🎁", "gift"], ["party", "🎉", "entertainment"],
  ["pharmacy doctor medicine dentist hospital", "💊", "healthcare"], ["gym yoga", "🏋️", "healthcare"], ["cat dog vet", "🐾", "pet"],
  ["repair tools plumber", "🛠️", "maintenance"],
  ["clothes clothing shirt jacket dress zara", "👕", "fashion"], ["shoes sneakers", "👟", "fashion"],
  ["laptop computer headphones charger", "💻", "electronics"], ["phone iphone", "📱", "electronics"],
  ["course book tuition school university lesson", "📚", "education"],
  ["salary wage paycheck", "💰", "salary"], ["stocks etf dividend broker", "📈", "investments"],
];

/** The lines of the language in use with the English ones after them, and which of them a word belongs to: as it is, or by how it begins. */
let known: { of: readonly Kind[]; lines: readonly Kind[]; whole: ReadonlyMap<string, number>; begun: readonly (readonly [string, number])[]; found: Map<string, number> } | null = null;

function words() {
  if (known?.of !== kinds) {
    const lines = [...kinds, ...WORDS].filter(([, , category]) => category);
    const [whole, begun] = [new Map<string, number>(), [] as [string, number][]];
    lines.forEach(([words], line) => {
      for (const word of words.split(" ").map(plain)) {
        if (word.endsWith("*")) begun.push([word.slice(0, -1), line]);
        // What a word means in the language in use goes before what it means in English.
        else if (!whole.has(word)) whole.set(word, line);
      }
    });
    known = { of: kinds, lines, whole, begun, found: new Map() };
  }
  return known;
}

const set = (words: string) => new Set(words.split(" ").map(plain));
/**
 * Words that say nothing by themselves of what something is, in the
 * languages of the app: the small ones between the others, those for paying
 * and getting ("Tickets to Rome", "Оплата садика"), and those for when it
 * was: a rent of January is the rent.
 */
export const SMALL = set(
  "a an the and or of my our der die das den dem ein eine einen und oder mein meine le la les un une et ou de du des mon ma mes el los las una del mi mis мой моя мое мои наш или"
  + " pay paid payment order purchase delivery ticket tickets zahlung bezahlung bestellung lieferung karte karten pago pedido entrega entrada entradas billete billetes"
  + " paiement commande achat livraison billet billets place places оплата оплату заказ покупка доставка доставку билет билеты вход"
  + " january february march april may june july august september october november december today yesterday week weekend month"
  + " monday tuesday wednesday thursday friday saturday sunday jan feb mar apr jun jul aug sep sept oct nov dec"
  + " januar februar märz mai juni juli oktober dezember okt dez montag dienstag mittwoch donnerstag freitag samstag sonntag heute gestern woche wochenende monat"
  + " enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre ene abr ago dic lunes martes miércoles jueves viernes sábado domingo hoy ayer semana mes"
  + " janvier février mars avril juin juillet août septembre octobre novembre décembre lundi mardi mercredi jeudi vendredi samedi dimanche hier semaine mois"
  + " январь января январе февраль февраля феврале март марта марте апрель апреля апреле май мая мае июнь июня июне июль июля июле август августа августе"
  + " сентябрь сентября сентябре октябрь октября октябре ноябрь ноября ноябре декабрь декабря декабре янв фев апр июн июл авг сен окт ноя дек"
  + " понедельник вторник среда среду четверг пятница пятницу суббота субботу воскресенье сегодня вчера неделя неделю выходные месяц",
);
/** After these it says who or what came along, which changes nothing: a dinner with Dan is a dinner. */
const WITH = set("with mit avec con с со");
/** And after these, what a thing goes with: a taxi from the bar is a taxi, whatever is at its end. */
export const BESIDE = new Set([...WITH, ...set(
  "for to at in on from by after before near fur zu zum zur im am an auf von vom bei nach vor aus pour au aux en dans chez sur apres avant para por al despues antes"
  + " на в во к ко у о об от до из для за по под без после перед около",
)]);

/** Where in a title a word is: in the thing, in what goes with it, or in what came along. */
type Part = 0 | 1 | 2;
const [THING, GOES, CAME] = [0, 1, 2] as const;

/** The words of a title that say something, each with its place: "Taxi" and "bar", "Подарок" and "маме". A title that begins with a small word has its thing after it. */
function partsOf(words: readonly string[]): { word: string; at: Part }[] {
  const parts: { word: string; at: Part }[] = [];
  let [at, letters]: [Part, string] = [THING, ""];
  // A letter alone is no word, two in a row are a name that a sign has taken apart: H&M.
  const put = (word: string) => {
    if (letters.length > 1) parts.push({ word: letters, at });
    letters = "";
    if (word) parts.push({ word, at });
  };
  for (const word of words) {
    if (BESIDE.has(word)) {
      put("");
      if (parts.length > 0) at = WITH.has(word) ? CAME : GOES;
    } else if (word.length === 1) letters += word;
    else if (!SMALL.has(word)) put(word);
  }
  put("");
  return parts;
}

/** Which of the lines a word is in: a whole word, or more than one of it. "McDonald's" comes apart at its sign, and what is left of it is the name. */
function lineOf(word: string): number {
  const { whole, begun, found } = words();
  let line = found.get(word);
  if (line === undefined) {
    line = Math.min(
      whole.get(word) ?? (word.endsWith("s") ? whole.get(word.slice(0, -1)) ?? (word.endsWith("es") ? whole.get(word.slice(0, -2)) : undefined) : undefined) ?? Infinity,
      begun.find(([beginning]) => word.startsWith(beginning))?.[1] ?? Infinity,
    );
    found.set(word, line);
  }
  return line;
}
/** What is meant before a word is typed to its end: the categories of all the words that begin like this, those of the likelier lines first. */
export function meant(beginning: string): string[] {
  const { lines, whole, begun } = words();
  const at = [...whole, ...begun].filter(([word]) => word.startsWith(beginning)).map(([, line]) => line);
  return [...new Set(at.sort((a, b) => a - b).map((line) => lines[line]![2]!))];
}
/** What everyone would say a word is of. Undefined for one nobody knows, which may well be the user's own. */
const kindOf = (word: string): string | undefined => words().lines[lineOf(word)]?.[2];

/** What a title is by the words everyone names such a thing with, and which of its words says so: one for the thing, or else one for what goes with it. */
function worded(title: string): (Guess & { by: string; at: Part }) | null {
  const parts = partsOf(wordsOf(title));
  for (const part of [parts.filter(({ at }) => at === THING), parts]) {
    const lines = part.map(({ word }) => lineOf(word));
    const first = Math.min(...lines);
    const [, emoji, category] = words().lines[first] ?? [];
    const by = part[lines.indexOf(first)];
    if (emoji && category && by) return { emoji, category, by: by.word, at: by.at };
  }
  return null;
}

/**
 * By the words everyone names such a thing with. A whole word, or more
 * than one of it: "bar" is in "Bar Luce" and in "two bars", not in
 * "barber" or "Zanzibar". What is named goes before what goes with it: a
 * taxi from the bar is a taxi. Of two lines that fit all the same, the one
 * that stands first above has it: a hotel breakfast is a breakfast.
 */
export function guess(title: string): Guess | null {
  const said = worded(title);
  return said && { emoji: said.emoji, category: said.category };
}

/** A letter of the Cyrillic alphabets and the one it is written with in Latin, one after another. */
const LETTERS = new Map("аaбbвvгgдdеeжzзzиiкkлlмmнnоoпpрrсsтtуuфfхhцkчkшsщsыiэeјiљlњnћkђdџdіiєeґg".match(/../g)!.map((pair) => [pair[0]!, pair[1]!]));
const sounds = new Map<string, string>();
/** How a word sounds, about: "Лидл" is "Lidl" and "МАКСИ" is "Maxi", as the one is printed and the other is typed. */
function soundOf(word: string): string {
  let sound = sounds.get(word);
  if (sound === undefined) {
    sound = word.replace(/[ъь]/g, "").replace(/я/g, "ia").replace(/ю/g, "iu").replace(/[^a-z]/g, (letter) => LETTERS.get(letter) ?? letter)
      .replace(/x/g, "ks").replace(/[cq]/g, "k").replace(/w/g, "v").replace(/[yj]/g, "i").replace(/oo/g, "u").replace(/(.)\1+/g, "$1");
    sounds.set(word, sound);
  }
  return sound;
}

/** Two words that are one begin with this many letters that are the same. */
const BEGIN = 3;
/** What words end with when they are bent, as they sound: "билет", "билеты", "билетов". A short word has less of it to spare. */
const [ENDING, SHORT] = [/^(|[sn]|er|i?[aeiou]([himnsvu]|mi)?|aia|uiu|[io]e|[eo](go|mu))$/, /^[aeious]?$/];
/** Whether two words, as they sound, are one: with another ending, or with a slip of the finger in one long enough to be known all the same. */
function same(a: string, b: string): boolean {
  if (a === b) return true;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  if (i < BEGIN) return false;
  const [x, y] = [a.slice(i), b.slice(i)];
  const ending = i > BEGIN ? ENDING : SHORT;
  if (ending.test(x) && ending.test(y)) return true;
  // Two letters that have changed places, or one instead of another, one too many, one too few.
  const long = Math.min(a.length, b.length);
  return (long > 4 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
    || (long > 5 && (x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y));
}

/** A word of a name, where in it that is, and how it sounds. */
interface Word { word: string; at: Part; sound: string }
const heard = (words: readonly string[]): Word[] => partsOf(words).map(({ word, at }) => ({ word, at, sound: soundOf(word) }));
const thingOf = (words: readonly Word[]) => words.filter(({ at }) => at === THING);
/** Whether all of these words are among those. */
const covered = (these: readonly Word[], those: readonly Word[]) => these.every((one) => those.some((other) => same(one.sound, other.sound)));

/** Everything that was called the same: the last of it, how many there were, its words, and which of them say why it was filed there. `loose`: it was filed nowhere. */
interface Name { last: Filed; uses: number; words: Word[]; telling: ReadonlySet<Word>; loose?: boolean }

/** What the user filed before, ready to be asked. */
export interface Past {
  names: ReadonlyMap<string, Name>;
  /** The names that have a word beginning like this. Those that were filed under nothing are among them: they are `loose`. */
  begun: (beginning: string) => ReadonlySet<Name> | undefined;
  /** Puts the words of all the names in order, ahead of the first question about a word. */
  ready: () => void;
  newest: number;
  /** The categories there are, each with its picture. */
  pictures: ReadonlyMap<string, string>;
}

/**
 * Makes the past ready. `pictures` are the categories there are, each with
 * its picture: what was filed under one that is gone says nothing, and
 * neither does whatever was left under "general", which nobody chose.
 */
export function pastOf(past: Iterable<Filed>, pictures: ReadonlyMap<string, string>): Past {
  const [names, left] = [new Map<string, Name>(), new Map<string, Name>()];
  let newest = 0;
  for (const filed of past) {
    if (!pictures.has(filed.category)) continue;
    const key = titleKey(filed.title);
    if (!key) continue;
    const loose = filed.category === "general";
    const those = loose ? left : names;
    if (!loose) newest = Math.max(newest, filed.date);
    const name = those.get(key);
    if (!name) those.set(key, { last: filed, uses: 1, words: [], telling: new Set(), loose });
    else {
      name.uses += 1;
      if (filed.date > name.last.date) name.last = filed;
    }
  }
  // A name that is there as it is asks for no more than that.
  let begun: Map<string, Set<Name>> | null = null;
  const ordered = () => {
    if (begun) return begun;
    begun = new Map();
    for (const [key, name] of [...names, ...left]) {
      name.words = heard(key.split(" "));
      const [said, some] = [name.words.filter(({ word }) => kindOf(word) === name.last.category), name.words.filter(({ at }) => at !== CAME)];
      // "Phone bill" is under the bills because of the bill: that says nothing of a phone. Where no word is known to say it, it is one of
      // the user's own that does: "Car insurance" under "Insurance" says nothing of a car. And where there is none, any of them may.
      name.telling = new Set([said, some.filter(({ word }) => !kindOf(word)), some].find((words) => words.length > 0));
      for (const { sound } of some) {
        const start = sound.slice(0, BEGIN);
        if (!begun.has(start)) begun.set(start, new Set());
        begun.get(start)!.add(name);
      }
    }
    return begun;
  };
  return { names, newest, pictures, begun: (beginning) => ordered().get(beginning), ready: () => void ordered() };
}

type Before = Parameters<typeof filedBefore>;
/** The past that was asked last, and what it was made of. */
let kept: { of: readonly unknown[]; past: Past } | null = null;
/**
 * Everything this user filed before, ready to be asked. It is put in order
 * once, and kept while nothing is added to it: with thousands of expenses
 * that takes a moment, which is felt when it falls on a screen that moves.
 */
export function pastWith(expenses: Before[0], splits: Before[1], categories: readonly { id: string; emoji: string }[], income = false): Past {
  // With the words of the language in use: they are what says why something was filed where it was.
  const of = [expenses, splits, categories, income, kinds];
  if (!kept || of.some((one, i) => one !== kept!.of[i])) kept = { of, past: pastOf(filedBefore(expenses, splits, income), new Map(categories.map(({ id, emoji }) => [id, emoji]))) };
  return kept.past;
}

/** A name counts for half as much when nothing was called so for a year, in seconds. */
const YEAR = 365 * 86400;
/** More than this is no chance any more: it is what the user does. */
const OFTEN = 2;

/**
 * A category that names like this one were filed under. `proof` is how much
 * speaks for it: less than 1 is only a likeness. `by` are the words of the
 * title that do. `names` were filed there for nothing but such a word, and
 * so many times in all: `uses`.
 */
interface Likely { last: Filed; weight: number; proof: number; names: number; uses: number; by: string[]; at: Part }

/**
 * Where the names went that have a word of this one. It is enough
 *  - when it has all of a name that can have been the reason: "Lidl Berlin"
 *    goes where "Lidl" does, "Сауна с Катей" where "Сауна с Милой" went, and
 *    "Coffee to go" where "Coffee with Dan" did, under the treats;
 *  - when it is the same thing somewhere else, "Садик на Ленина", or all of
 *    it was in a longer name: "Oil" after "Olive oil";
 *  - or when two names say no more than that they share a word.
 * And nearly all of what has that word has to be in one place: a word that
 * is everywhere says nothing. What a thing goes with is asked last, and has
 * to be said more often: "Снеки из Maxi".
 */
function likely(title: string, past: Past): Likely | null {
  const mine = heard(wordsOf(title)).filter(({ at }) => at !== CAME);
  const near = new Set(mine.flatMap(({ sound }) => [...(past.begun(sound.slice(0, BEGIN)) ?? [])]));
  let perhaps: Likely | null = null;
  for (const at of [THING, GOES]) {
    const votes = new Map<string, Likely>();
    let [all, loose] = [0, false];
    for (const name of near) {
      const shared = mine.flatMap((word) => (word.at === at ? name.words.filter((other) => other.at !== CAME && same(word.sound, other.sound)).map((other) => ({ word, other })) : []));
      if (shared.length === 0) continue;
      if (name.loose) { loose = true; continue; }
      const things = at === THING && shared.some(({ other }) => other.at === THING);
      const telling = shared.filter(({ other }) => name.telling.has(other));
      const firm = telling.length > 0 && covered([...name.telling], mine);
      const [my, its] = [thingOf(mine), thingOf(name.words)];
      const alike = covered(my, its) && (covered(its, my) || covered(mine, name.words));
      const worth = things ? (firm || alike ? 1 : 0.5) : firm ? 0.5 : 0.25;
      const proof = telling.length > 0 ? Math.min(1, worth * (name.uses > OFTEN ? 2 : 1)) : 0;
      const weight = (proof || (things ? 0.5 : 0.25)) * (1 + Math.log2(name.uses)) * 0.5 ** ((past.newest - name.last.date) / YEAR);
      all += weight;
      // A word that wasn't the reason says nothing of what it is known for, and little of a name nobody knows: "Wolt pizza" is food because of the
      // pizza, and what is only called "Wolt" may be food as well.
      const by = proof > 0 ? telling : things ? shared.filter(({ word }) => !kindOf(word.word)) : [];
      if (by.length === 0) continue;
      const vote = votes.get(name.last.category);
      votes.set(name.last.category, {
        last: vote && vote.last.date > name.last.date ? vote.last : name.last, weight: weight + (vote?.weight ?? 0), proof: proof + (vote?.proof ?? 0),
        names: (firm ? 1 : 0) + (vote?.names ?? 0), uses: (firm ? name.uses : 0) + (vote?.uses ?? 0), by: [...by.map(({ word }) => word.word), ...(vote?.by ?? [])], at,
      });
    }
    const [best] = [...votes.values()].sort((a, b) => b.weight - a.weight);
    if (best && best.proof >= 1 && best.weight >= all * 0.75) return best;
    // Only a likeness, for when nobody knows better. Where no word of it was the reason, it takes that all of them went to one place, and none was left lying.
    if (best && (best.proof > 0 ? best.weight > all / 2 : best.weight === all && !loose)) perhaps ??= { ...best, proof: 0 };
  }
  return perhaps;
}

/** What is known of a title: where the user filed the like, and what everyone would say. `open` when the two are at odds and neither goes before the other. */
function judged(title: string, past: Past): { filed: Guess | null; said: Guess | null; open: boolean } {
  const known = worded(title);
  const said = known && past.pictures.has(known.category) ? { emoji: known.emoji, category: known.category } : null;
  // Where the two agree, the words have the picture that says more: a pizza, not a plate.
  const pictured = ({ category }: Filed, own?: string): Guess => ({ category, emoji: own ?? (said?.category === category ? said.emoji : past.pictures.get(category) ?? "") });
  const before = past.names.get(titleKey(title))?.last;
  if (before) return { filed: pictured(before, before.emoji), said, open: false };
  const like = likely(title, past);
  if (!like?.proof) return { filed: null, said, open: false };
  const filed = pictured(like.last, said?.category === like.last.category ? undefined : like.last.emoji);
  // Nothing is at odds, or it is the very word everyone knows that was filed there. Or things of all kinds were, for what they went with: a trip.
  if (!said || said.category === filed.category || like.by.includes(known!.by) || like.names > OFTEN) return { filed, said, open: false };
  // The thing goes before what goes with it: a sauna at the hotel is a sauna.
  if (like.names === 0 || like.at > known!.at) return { filed: null, said, open: false };
  if (like.at < known!.at) return { filed, said, open: false };
  // Two words for the thing. When everyone knows both, everyone knows what they make: a hotel breakfast is a breakfast, wherever the hotel was
  // filed. When one is the user's own it can be either: "Insurance" makes a car insurance, and "Yandex" doesn't make a Yandex food.
  if (like.by.some(kindOf)) return { filed: null, said, open: false };
  return like.uses > OFTEN ? { filed, said, open: false } : { filed: null, said, open: true };
}

/** Where the user files such a thing: where the last one of this very name went, or the ones of a name like it. */
export const filedAs = (title: string, past: Past): Guess | null => judged(title, past).filed;

/** What a name says by itself, without asking anyone: the user's past first, then the words. Nothing when they are at odds: that is for whoever reads all of it. */
export function told(title: string, past: Past): Guess | null {
  const { filed, said, open } = judged(title, past);
  return filed ?? (open ? null : said);
}

/** What comes nearest when there is nobody to ask: what the words say, or something in the past that is a little like it. Too little to go by, and better than nothing. */
export function nearest(title: string, past: Past): Guess | null {
  const said = judged(title, past).said;
  const like = likely(title, past)?.last;
  return said ?? (like ? { category: like.category, emoji: like.emoji ?? past.pictures.get(like.category) ?? "" } : null);
}
