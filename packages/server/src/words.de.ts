// What the bot says in German: the same keys as the English in words.ts,
// where the rules every language is written by are.
//
// A name can't be declined and nobody knows whether a friend is a he or a
// she: no article and no "sein/ihr" goes with a name, and "von", "an" or
// "aus" stands before it instead of an ending. The reader is "du", with a
// small letter.

import { plurals } from "./plurals.ts";
import { type Words, both } from "./words.ts";

const manyDe = plurals("de");
const sterne = (n: number) => manyDe(n, { one: "# Stern", other: "# Sterne" });

/** A payback after "bei": one the reader got, or their own. */
const payback = (amount: string, got: boolean) => (got ? `der Rückzahlung von ${amount} an dich` : `deiner Rückzahlung von ${amount}`);

export const de: Words = {
  locale: "de",
  someone: "Jemand",
  split: "Split",
  plannedExpense: "eine geplante Ausgabe",
  group: "Gruppe",
  quote: (title) => `„${title}“`,

  open: "Öffnen",
  openApp: "Non Bank öffnen",
  settleUp: "Begleichen",
  splitIt: "Teilen",
  notThem: "Falsche Person",
  wrong: "Stimmt nicht",
  join: "Gruppe beitreten",
  joinApp: "Bei Non Bank mitmachen",

  added: (emoji, who, title, total) => `${emoji} ${who} hat dich zu ${title} hinzugefügt, insgesamt ${total}.`,
  repeated: (who, title, total) => `🔁 ${title} von ${who} ist wieder da, insgesamt ${total}.`,
  repeatedOwn: (title, total) => `🔁 ${title} ist wieder dazugekommen, insgesamt ${total}.`,
  plannedOwn: (emoji, title, total) => `${emoji} ${title} ist wie geplant dazugekommen, insgesamt ${total}.`,
  edited: (who, title, news) => `✏️ ${who} hat ${title} geändert${news}.`,
  news: {
    total: (before, after) => `: ${before} → ${after}`,
    title: (was) => `, vorher ${was}`,
    shares: ": Die Anteile sind jetzt anders",
    payer: ": Bezahlt hat jemand anderes",
  },
  deleted: (who, title) => `🗑 ${who} hat ${title} gelöscht.`,
  restored: (who, title) => `↩️ ${who} hat ${title} wiederhergestellt.`,
  removed: (who, title) => `${who} hat dich aus ${title} entfernt.`,
  youOwe: (sum) => `Du schuldest ${sum}.`,
  youGetBack: (sum) => `Du bekommst ${sum} zurück.`,

  paidYouBack: (who, amount) => `💸 ${who} hat dir ${amount} zurückgezahlt.`,
  markedPaid: (who, amount) => `✅ ${who} hat deine Rückzahlung von ${amount} eingetragen.`,
  payback: {
    cancelled: (who, amount) => `↩️ ${who} hat die Rückzahlung von ${amount} storniert. Die Schulden sind wieder wie vorher.`,
    restored: (who, amount) => `↩️ ${who} hat die Rückzahlung von ${amount} wiederhergestellt. Sie zählt wieder.`,
    turned: (who, amount, got) => `✏️ ${who} hat eine Rückzahlung umgedreht: ${amount} gelten jetzt als Zahlung ${got ? "an dich" : "von dir"}.`,
    total: (who, got, before, amount) => `✏️ ${who} hat den Betrag ${got ? "der Rückzahlung an dich" : "deiner Rückzahlung"} geändert: ${before} → ${amount}.`,
    day: (who, amount, got) => `✏️ ${who} hat bei ${payback(amount, got)} den Tag geändert.`,
    something: (who, amount, got) => `✏️ ${who} hat bei ${payback(amount, got)} etwas geändert.`,
  },
  settled: {
    closed: (who, sums) => `🤝 ${who} hat alles zwischen euch beglichen: ${sums}.`,
    toYou: (sum) => `Für alles zusammen an dich gezahlt: ${sum}.`,
    byYou: (sum) => `Für alles zusammen von dir gezahlt: ${sum}.`,
    cancelled: (who, sums) => `↩️ ${who} hat die Rückzahlung von ${sums} storniert. Die Schulden sind wieder wie vorher.`,
  },
  webPaid: (name, amount, to, title) =>
    `💸 ${name} hat ${amount}${to === null ? "" : ` an ${to}`} als zurückgezahlt markiert, auf der Webseite ${title === null ? "mit allem, was ihr teilt" : `zu ${title}`}.`,

  reminder: (emoji, what) => `${emoji} Heute fällig: ${what}.`,
  joined: (who, name) => `👋 ${who} ist jetzt ${name === null ? "" : `als ${name} `}dabei und sieht eure gemeinsamen Splits.`,
  groupJoined: (who, group, name) => `👋 ${who} ist jetzt in der Gruppe ${group}${name === null ? "" : `, bei dir als ${name}`}.`,
  nudge: (who, sum) => `👋 ${who} erinnert dich: Du schuldest ${sum}.`,
  imported: (who, count) => `📥 ${who} hat den Verlauf aus einer anderen App mitgebracht. ${manyDe(count, {
    one: "# Split mit dir ist jetzt in deiner Liste",
    other: "# Splits mit dir sind jetzt in deiner Liste",
  })}.`,
  planStopped: (emoji, title, who) => `${emoji} ${title} kommt nicht mehr von selbst dazu: ${who} hat das gestoppt.`,
  planLeft: (emoji, title, name) => `${emoji} ${title} kommt nicht mehr von selbst dazu: ${name} hat das Konto gelöscht.`,
  planUnfriended: (emoji, title) => `${emoji} ${title} kommt nicht mehr von selbst dazu: Eine Person daraus ist nicht mehr unter deinen Freunden.`,

  purchase: {
    told: (shop, sum) => `💳 ${both(shop, sum)}\n${sum === null ? "Steht jetzt bei deinen Ausgaben, aber das iPhone hat keinen Betrag genannt." : "Steht jetzt bei deinen Ausgaben. Hast du auch für andere bezahlt? Dann teile sie."}`,
    type: "Betrag eingeben",
    drop: "Nicht behalten",
    dropped: "Wird nicht behalten. Steht die Ausgabe schon in der App, verschwindet sie beim nächsten Öffnen.",
  },

  start: (name) =>
    `Hallo ${name}! Mit Non Bank teilst du Rechnungen mit Freunden: gleichmäßig, nach Beträgen ` +
    "oder Posten für Posten per Foto vom Beleg. Die App merkt sich, wer wem was schuldet, in jeder Währung.\n\n" +
    "Hast du einen Beleg? Schick mir einfach hier ein Foto davon, und ich lese ihn für dich.",
  help: (bot) =>
    "Öffne die App, tippe auf + und füge einen Split hinzu. Von dort schickst du ihn an deine Freunde: Sie öffnen den Link, wählen ihren Namen " +
    "und sehen ihren Anteil. Ich schreibe hier, wenn dich jemand zu einem Split hinzufügt, ihn ändert oder dir etwas zurückzahlt.\n\n" +
    "Schick ein Foto vom Beleg in diesen Chat, und die App öffnet sich mit allen Zeilen: einmal tippen, und du sagst, wer was hatte.\n\n" +
    "Hältst du im Laden das iPhone ans Terminal, kann der Kauf von selbst dazukommen: in der App unter Einstellungen → Apple Pay.\n\n" +
    `Um Freunde in eine Gruppe einzuladen, gib in einem beliebigen Chat @${bot} ein und wähle die Gruppe: Wer auf den Button tippt, ist dabei.`,
  receipt: "🧾 Ein Beleg? Ich lese, was draufsteht, und du sagst, wer was hatte.",
  done: "Erledigt",
  undone: "Storniert. Die Schulden sind wieder wie vorher.",
  undoneAll: "Storniert. Alles ist wieder wie vorher.",
  unlinked: "Diese Person sieht deine Splits nicht mehr.",
  tooLate: "Das geht nicht mehr.",

  tip: {
    title: "Non Bank unterstützen",
    description: "Eine Spende an das Team von Non Bank, ohne Gegenleistung. Die App bleibt für alle kostenlos.",
    label: "Danke",
    outdated: "Dieses Zahlungsformular ist veraltet. Öffne Non Bank und versuch es noch mal.",
    thanks: (n) => `⭐ Danke! ${sterne(n)} angekommen: Das hilft, Non Bank für alle kostenlos zu halten.`,
    support: (link) => `Sterne für Non Bank sind eine Spende ohne Gegenleistung. Wenn bei einer Zahlung etwas schiefgegangen ist, schreib uns: ${link}`,
  },

  files: {
    export: "📦 Deine Daten aus Non Bank, wie gewünscht.",
    copy: "📦 Eine Kopie deiner eigenen Ausgaben: Jeden Monat kommt eine. Heb die Datei auf. Einstellungen → Import stellt alles daraus wieder her.",
    other: "📤 Deine Splits für eine andere App. Öffne dort den Import und wähle diese Datei.",
  },

  card: {
    dates: "de",
    even: "Ihr seid quitt",
    kinds: {
      groceries: "Lebensmittel", food: "Essen", transport: "Fahrten", rent: "Miete", utilities: "Nebenkosten", subscription: "Abos",
      entertainment: "Freizeit", hotel: "Unterkunft", fashion: "Kleidung", healthcare: "Gesundheit", electronics: "Technik", maintenance: "Reparaturen",
      education: "Bildung", family: "Familie", pet: "Haustiere", gift: "Geschenke", salary: "Gehalt", investments: "Geldanlage",
    },
  },
  share: {
    split: (title) => `„${title}“ ist in Non Bank geteilt. Öffne den Link, um deinen Anteil zu sehen.`,
    debts: "Alles, was wir in Non Bank geteilt haben, und wer wem was schuldet.",
    group: (name) => `Gruppe „${name}“ in Non Bank: gemeinsame Ausgaben und wer wem was schuldet.`,
    app: "Rechnungen teilen wir am besten mit Non Bank: Die App merkt sich, wer wem was schuldet, in jeder Währung.",
  },
  inline: {
    people: (n) => (n === 1 ? "Bisher nur du" : manyDe(n, { one: "# Person", other: "# Personen" })),
    app: "Zu Non Bank einladen",
    noGroup: "Zur App selbst, nicht zu einer Gruppe",
    noGroups: "Du hast noch keine Gruppen. Das hier lädt zur App selbst ein.",
  },
};
