// Deutsch. The same shape as en.ts, which the compiler holds it to.
//
// A friend's name can't be declined and nobody knows whether a friend is a
// he or a she: no article and no "sein/ihr" goes with a name, and one friend
// alone is "eine Person", never "Freund" or "Freundin". The user is "du",
// with a small letter inside a sentence, and has a verb form and cases of
// their own: `has`, `du`, `dir` and `dich` give them where a name could be.

import { type Family, networksOf } from "@nonbank/core/chains";
import type { Strings } from "./en.ts";
import type { Language } from "./index.ts";
import { KINDS } from "./kinds.de.ts";
import type { PartWords } from "./parts.ts";
import { joined, plurals } from "./plurals.ts";

const many = plurals("de");

/** The user where a name could stand: what `nameOf` gives for them (`you` below). */
const YOU = "Du";
/** The user as the one something is done for (`toYou` below). */
const TO_YOU = "dich";
const isYou = (who: string) => who === YOU || who === TO_YOU;
/** After "von" and "mit", and as the one who is owed. */
const dir = (who: string) => (isYou(who) ? "dir" : who);
/** After "für" and "an". */
const dich = (who: string) => (isYou(who) ? "dich" : who);
/** As the subject, but not at the start. */
const du = (who: string) => (isYou(who) ? "du" : who);
const has = (who: string) => (isYou(who) ? "Du hast" : `${who} hat`);
/** The same in a list of names: "Mila und Du" → "Mila und du". */
const named = (names: string) => names.replace(/(, | und )Du(?=, | und |$)/g, "$1du");

/** "Jeden Montag" → "jeden Montag". */
const inside = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const TODAY = "Heute";
const YESTERDAY = "Gestern";
const TOMORROW = "Morgen";
/** A day in the middle of a sentence: "morgen", but "So., 20. Dez.". */
const dayIn = (day: string) => ([TODAY, YESTERDAY, TOMORROW].includes(day) ? inside(day) : day);
/** When something happens: "morgen", "am So., 20. Dez.". */
const on = (day: string) => (dayIn(day) === day ? `am ${day}` : dayIn(day));

const splitsOf = (n: number) => many(n, { one: "# Split", other: "# Splits" });
const expensesOf = (n: number) => many(n, { one: "# Ausgabe", other: "# Ausgaben" });
const itemsOf = (n: number) => many(n, { one: "# Posten", other: "# Posten" });
const peopleOf = (n: number) => many(n, { one: "# Person", other: "# Personen" });
const linesOf = (n: number) => many(n, { one: "# Zeile", other: "# Zeilen" });
/** After "von": "2 von 5 Teilen". */
const ofParts = (n: number) => many(n, { one: "# Teil", other: "# Teilen" });

const CATEGORIES = {
  groceries: "Lebensmittel", food: "Essen", transport: "Fahrten", rent: "Miete", utilities: "Nebenkosten", subscription: "Abos",
  entertainment: "Freizeit", hotel: "Unterkunft", fashion: "Kleidung", healthcare: "Gesundheit", electronics: "Technik", maintenance: "Reparaturen",
  education: "Bildung", family: "Familie", pet: "Haustiere", gift: "Geschenke", salary: "Gehalt", investments: "Geldanlage", general: "Sonstiges",
};

/**
 * "My groceries": what an expense is called until it has a name. "My" has
 * to agree with the word after it, so each of the app's own categories has
 * its phrase here; a category the user made goes by its name alone.
 */
const MINE: Readonly<Record<string, string>> = {
  [CATEGORIES.groceries]: "Mein Einkauf", [CATEGORIES.food]: "Mein Essen", [CATEGORIES.transport]: "Meine Fahrt", [CATEGORIES.rent]: "Meine Miete",
  [CATEGORIES.utilities]: "Meine Nebenkosten", [CATEGORIES.subscription]: "Mein Abo", [CATEGORIES.entertainment]: "Meine Freizeit",
  [CATEGORIES.hotel]: "Meine Unterkunft", [CATEGORIES.fashion]: "Meine Kleidung", [CATEGORIES.healthcare]: "Meine Gesundheit",
  [CATEGORIES.electronics]: "Meine Technik", [CATEGORIES.maintenance]: "Meine Reparatur", [CATEGORIES.education]: "Meine Bildung",
  [CATEGORIES.family]: "Meine Familie", [CATEGORIES.pet]: "Mein Haustier", [CATEGORIES.gift]: "Mein Geschenk", [CATEGORIES.salary]: "Mein Gehalt",
  [CATEGORIES.investments]: "Meine Geldanlage",
};

const de: Strings = {
  locale: "de",
  weekdays: "short",
  appName: "Non Bank",
  you: YOU,
  toYou: TO_YOU,
  someone: "Jemand",
  done: "Fertig",
  cancel: "Abbrechen",
  save: "Speichern",
  undo: "Rückgängig",
  close: "Schließen",
  back: "Zurück",
  next: "Weiter",
  add: "Hinzufügen",
  edit: "Bearbeiten",
  remove: "Entfernen",
  delete: "Löschen",
  erase: "Löschen",
  calc: {
    operators: { "+": "Plus", "-": "Minus", "*": "Mal", "/": "Geteilt durch" },
    asPercent: (sum) => `${sum}?`,
    equals: "Ist gleich",
  },
  tryAgain: "Erneut versuchen",
  later: {
    title: "Keine Verbindung",
    note: "Diese Seite konnte nicht geladen werden. Versuch es noch mal oder schließ die App und öffne sie neu.",
  },
  today: TODAY,
  yesterday: YESTERDAY,
  tomorrow: TOMORROW,
  nothingFound: "Nichts gefunden",
  copied: (what) => `${what} kopiert`,
  repeats: "Wiederholt sich",
  byPhone: "Mit Apple Pay bezahlt",
  howMuch: "Wie viel?",
  unsent: {
    mark: "Noch nicht gesendet",
    refusedMark: "Senden hat nicht geklappt",
    waiting: "Auf diesem Handy gespeichert. Geht von selbst an den Server, sobald es eine Verbindung gibt.",
    refused: "Der Server konnte das nicht speichern. Ändere es und speichere noch mal, oder lösche es.",
    failing: "Der Server hat mehrmals nicht geantwortet. Bis er antwortet, bleibt der Split auf diesem Handy.",
    tryNow: "Jetzt versuchen",
    sent: "Gesendet",
  },
  notCounted: (codes) => `${codes} nicht mitgezählt: kein Marktkurs`,
  time: {
    units: { days: "Tage", weeks: "Wochen", months: "Monate" },
    count: {
      days: (n) => many(n, { one: "# Tag", other: "# Tage" }),
      weeks: (n) => many(n, { one: "# Woche", other: "# Wochen" }),
      months: (n) => many(n, { one: "# Monat", other: "# Monate" }),
    },
  },
  people: peopleOf,

  create: { title: "Hinzufügen" },

  home: {
    getBack: "Du bekommst",
    owe: "Du schuldest",
    square: "Alle quitt",
    hello: (name) => `Hallo ${name}!`,
    nothingYet: "Noch keine Schulden",
    squareNote: "Niemand schuldet irgendwem etwas. Genieß es.",
    friends: "Freunde",
    allFriends: "Alle Freunde",
    groups: "Gruppen",
    restOfFriends: (debts, settled) => [debts > 0 ? `noch ${debts} offen` : "", settled > 0 ? `${settled} quitt` : ""].filter(Boolean).join(" · "),
    findFriend: "Freunde suchen",
    owesYou: "schuldet dir",
    youOwe: "du schuldest",
    owedToYou: "du bekommst",
    more: (n) => many(n, { one: "# weitere Person", other: "# weitere Personen" }),
    settled: "quitt",
    offline: "Keine Verbindung. Du siehst den letzten Stand auf diesem Gerät.",
    offlineKept: (n) => many(n, {
      one: "Keine Verbindung. # Split ist auf diesem Handy gespeichert und wird später gesendet.",
      other: "Keine Verbindung. # Splits sind auf diesem Handy gespeichert und werden später gesendet.",
    }),
    sending: (n) => many(n, { one: "# Split ist unterwegs zum Server.", other: "# Splits sind unterwegs zum Server." }),
    refused: (n) => many(n, {
      one: "# Split konnte nicht gesendet werden. Öffne ihn, dann siehst du, was zu tun ist.",
      other: "# Splits konnten nicht gesendet werden. Öffne sie, dann siehst du, was zu tun ist.",
    }),
    notLoaded: "Splits konnten nicht geladen werden",
    pet: "Deine Katze streicheln",
    began: "Hier fing alles an",
  },

  welcome: {
    question: "Wer schuldet wem?",
    friend: "Jemand",
    tag: "Probier mal",
    story: (amount) => `Jemand schuldet dir ${amount} für Pizza und hat dir das Geld gerade gegeben.`,
    slide: "Münze schieben",
    hide: "Beispiel ausblenden",
    done: "Quitt!",
    doneNote: "Mehr braucht es nicht. Echte Schulden begleichst du genauso.",
    start: "Starte mit",
    scan: ["Beleg scannen", "Knipsen und wählen, wer was hatte"],
    split: ["Rechnung teilen", "Gleichmäßig, nach Beträgen oder Prozent"],
    own: ["Eigene Ausgaben notieren", "Privat: bleibt in deinem Telegram"],
    tip: "Du kannst das Foto vom Beleg auch in den Chat mit dem Bot schicken: Es öffnet sich hier, bereit zum Teilen.",
  },

  split: {
    paid: (who) => `${has(who)} bezahlt`,
    paidWord: "bezahlt",
    // Read out between two names: "schuldet" would be wrong after "Du".
    to: "an",
    gone: "Dieser Split ist weg",
    goneNote: "Jemand hat ihn gelöscht oder dich entfernt.",
    deleteAsk: "Diesen Split löschen?",
    showAll: "Alle anzeigen",
    severalPaid: (n) => many(n, { one: "# Person hat bezahlt", other: "# haben bezahlt" }),
    youLent: "du bekommst",
    youBorrowed: "du schuldest",
    lent: (sum) => `du bekommst ${sum}`,
    owe: (sum) => `du schuldest ${sum}`,
    even: "nichts offen",
    notYours: "nicht dabei",
    waits: "wartet auf Kreuze",
    paidBack: (from, to) => (isYou(from) ? `Rückzahlung an ${to}` : isYou(to) ? `Rückzahlung von ${from}` : `Rückzahlung von ${from} an ${to}`),
    paidFor: (from, to) => `${has(from)} für ${dich(to)} bezahlt`,
    paidForWord: "bezahlt für",
    payback: "Rückzahlung",
    shares: "Wer schuldet was",
    stand: {
      lent: (sum) => `Du bekommst ${sum}`,
      borrowed: (sum) => `Du schuldest ${sum}`,
      even: "Hier schuldest du nichts",
      none: "Du bist hier nicht dabei",
      waits: "Wartet, bis alle angekreuzt haben",
      todo: "Eigene Posten noch nicht angekreuzt",
    },
    mode: {
      equal: (n) => (n === 2 ? "50/50 geteilt" : `Gleichmäßig auf ${n} verteilt`),
      amounts: (n) => `Nach Beträgen auf ${n} verteilt`,
      items: (n) => `Nach Posten auf ${n} verteilt`,
      percent: (n) => `Nach Prozent auf ${n} verteilt`,
      parts: (n) => `Nach Teilen auf ${n} verteilt`,
      time: (n) => `Nach Zeit auf ${n} verteilt`,
      one: (who) => `Alles für ${dich(who)}`,
      mine: "Alles für dich",
    },
    partOf: (percent) => `${percent} der Rechnung`,
    partsOf: (parts, all) => `${parts} von ${ofParts(all)}`,
    timeOf: (count, whole) => `${count} von ${whole}`,
    // "Alle 31 Tage" would be "every 31 days".
    allTime: (count) => (count.startsWith("1 ") ? count : `volle ${count}`),
    share: "Anteil",
    part: {
      owes: (whom, sum) => `Schuldet ${dir(whom)} ${sum}`,
      owesYou: (sum) => `Schuldet dir ${sum}`,
      youOwe: (whom, sum) => `Du schuldest ${whom} ${sum}`,
      theyOweYou: (who, sum) => `${who} schuldet dir ${sum}`,
      theyOwe: (who, whom, sum) => `${who} schuldet ${dir(whom)} ${sum}`,
      back: (sum) => `Bekommt ${sum} zurück`,
      youBack: (sum) => `Du bekommst ${sum} zurück`,
      even: "Schuldet hier nichts",
      paid: (sum) => `${sum} bezahlt`,
    },
    receipt: "Beleg",
    wholeReceipt: (n) => `Der ganze Beleg, ${linesOf(n)}`,
    among: (n) => `${n} Gruppen`,
    moreLines: (n) => `noch ${linesOf(n)}`,
    history: "Verlauf",
    service: { fee: "Service", tip: "Trinkgeld", discount: "Rabatt", markup: "Aufschlag" },
    line: {
      sharedBy: (people) => `geteilt durch ${people}`,
      part: (mine, whole) => `${mine} von ${ofParts(whole)}`,
      way: {
        equal: (people) => `Gleichmäßig auf ${people} verteilt`,
        parts: "Nach Teilen verteilt",
        percent: "Nach Prozent verteilt",
        items: "Anteilig nach Posten verteilt",
      },
      open: (line) => `Aufteilung: ${line}`,
      byItems: "Anteilig nach Posten",
      equally: (who) => `${named(who)}, gleich viel`,
      everyone: "Alle gleich viel",
      only: (who) => `Nur ${du(who)}`,
      nobody: "Noch niemand",
    },
    send: "An Freunde senden",
    sendText: (title) => `„${title}“ ist in Non Bank geteilt. Öffne den Link, um deinen Anteil zu sehen.`,
    waiting: (names) => `Noch nicht sichtbar für ${names}`,
    sendIn: "In Telegram senden",
    webLink: "Kein Telegram?",
    linkCopied: "Link kopiert. Er öffnet sich in jedem Browser.",
    deleted: "Split gelöscht",
    deleteFor: "Er verschwindet bei allen, die dabei sind.",
    cancelPayback: "Stimmt nicht",
    cancelAsk: "Diese Rückzahlung stornieren?",
    cancelNote: "Dann sind die Schulden wieder wie vorher, für euch beide.",
    cancelYes: "Stornieren",
    cancelNo: "Behalten",
    created: (who) => `Von ${dir(who)} hinzugefügt`,
    changed: (who) => `Von ${dir(who)} geändert`,
    removed: (who) => `Von ${dir(who)} gelöscht`,
    restored: (who) => `Von ${dir(who)} wiederhergestellt`,
    change: {
      title: (before, after) => `Name: ${before} → ${after}`,
      total: (before, after) => `Summe: ${before} → ${after}`,
      amount: (before, after) => `Betrag: ${before} → ${after}`,
      currency: (before, after) => `Währung: ${before} → ${after}`,
      payer: (before, after) => `Wer bezahlt hat: ${du(before)} → ${du(after)}`,
      date: (before, after) => `Datum: ${before} → ${after}`,
      owed: (who, before, after) => `${who}: ${before} → ${after}`,
      paid: (who, before, after) => `${has(who)} bezahlt: ${before} → ${after}`,
      joined: (who) => (isYou(who) ? "Du bist dabei" : `${who} ist dabei`),
      left: (who) => (isYou(who) ? "Du bist raus" : `${who} ist raus`),
      lines: "Wer was hatte",
      weights: { percent: "Anteile: jetzt in Prozent", parts: "Anteile: jetzt in Teilen", time: "Anteile: jetzt nach Zeit", amounts: "Anteile: jetzt in Beträgen" },
      web: "Auf der Webseite, ohne Telegram",
      claimed: "Eigene Posten angekreuzt",
      counted: "Alle haben angekreuzt: aufgeteilt",
      other: "Details",
    },
    conflict: "Jemand hat diesen Split gerade geändert. Schau kurz drauf und versuch es noch mal.",
  },

  compose: {
    new: "Neuer Split",
    expense: "Ausgabe",
    income: "Einnahme",
    titleHint: "Wofür war das?",
    titleEdit: "Titel und Notiz",
    noteHint: "Eine Notiz, falls nötig",
    before: "Schon mal so genannt",
    who: "Wer ist dabei?",
    scan: "Beleg scannen",
    addOwn: "Eigene Ausgabe hinzufügen",
    addIncome: "Einnahme hinzufügen",
    split: (amount) => `${amount} teilen`,
    fromReceipt: "Der Betrag kommt vom Beleg",
    editItems: (n) => `${itemsOf(n)} · bearbeiten`,
    category: "Welche Kategorie passt?",
    guessing: "Suche Kategorie…",
    guessed: "am Titel erkannt",
    keys: "Zurück zu den Zahlen",
    paidFor: (who, whom) => `${has(who)} für ${dich(whom)} bezahlt`,
    slides: {
      in: { name: "Einnahme", line: "Geld, das reinkommt" },
      own: { name: "Eigene Ausgabe", line: "Ausgabe notieren oder wischen und teilen" },
      equal: { name: "Gleichmäßig teilen", line: "Wähle, wer dabei ist" },
      items: { name: "Nach Posten teilen", line: "Wähle, wer was hatte" },
      amounts: { name: "Ungleich teilen", line: "Wähle, wer dabei ist" },
      for: { name: "Für andere zahlen", line: "Wähle, wer zahlt und für wen" },
    },
    again: { equal: "Bestätige, wer dabei ist", items: "Bestätige, wer was hatte", amounts: "Bestätige alle Anteile", for: "Bestätige, wer zahlt und für wen" },
    itemsScan: "Beleg scannen, Posten zuordnen",
    ways: {
      equal: (paid, people) => `${paid} · gleichmäßig · ${peopleOf(people)}`,
      amounts: (paid, people) => `${paid} · nach Beträgen · ${peopleOf(people)}`,
      percent: (paid, people) => `${paid} · nach Prozent · ${peopleOf(people)}`,
      parts: (paid, people) => `${paid} · nach Teilen · ${peopleOf(people)}`,
      time: (paid, people) => `${paid} · nach Zeit · ${peopleOf(people)}`,
      items: (paid, people) => `${paid} · nach Posten · ${peopleOf(people)}`,
    },
    saveAs: {
      in: "Als Einnahme speichern", own: "Als eigene Ausgabe speichern", equal: "Gleichmäßig geteilt speichern", items: "Nach Posten geteilt speichern",
      amounts: "Ungleich geteilt speichern", for: "Als Zahlung für andere speichern",
    },
    waiting: (names) => `Kreuzen selbst an: ${names}`,
    waitingAll: "Jeder kreuzt Eigenes selbst an",
    problems: {
      people: "Wähle, wer dabei ist",
      unassigned: (n) => `${itemsOf(n)} noch ohne Person`,
      owedUnset: "Lege alle Anteile fest",
      owed: (total) => `Anteile ergeben nicht ${total}`,
      paid: (total) => `Zahlungen ergeben nicht ${total}`,
    },
    leave: "Ohne Speichern verlassen?",
    leaveNote: "Deine Eingaben gehen verloren.",
    leaveYes: "Verlassen",
    leaveNo: "Weiter bearbeiten",
    mine: "Als eigene Ausgabe behalten?",
    mineNote: "Der Split verschwindet bei allen anderen.",
    mineYes: "Nur für mich",
  },

  flow: {
    recent: "Zuletzt zusammen",
    step: (n, of) => `Schritt ${n}/${of}`,
    next: "Weiter",
    confirm: "Bestätigen",
    people: {
      title: "Mit wem teilst du?",
      note: {
        equal: "Daraus berechnen wir, wer wie viel schuldet.",
        items: "Danach sagst du, wer was hatte.",
        amounts: "Danach legst du die Anteile fest.",
      },
      add: "Neue Person",
      newName: "Name der Person",
      all: "Alle auswählen",
      none: "Auswahl aufheben",
      notHere: "noch nicht da",
      hint: "Deine Freunde brauchen dafür kein Telegram: Sie öffnen deinen Link, wählen ihren Namen und sehen ihren Anteil.",
      ruled: "Solche Splits nimmt diese Gruppe von selbst auf. Ändern kannst du das auf der Seite der Gruppe.",
      selected: (n) => many(n, { one: "# ausgewählt", other: "# ausgewählt" }),
    },
    shares: { title: "Wie groß ist jeder Anteil?" },
    units: { label: "Art der Anteile", amounts: "Beträge", percent: "Prozent", parts: "Teile", time: "Zeit" },
    time: {
      whole: "Die ganze Zeit",
      in: "Einheit",
      same: "Ganze Zeit. Sonst anpassen.",
      back: "Wieder die ganze Zeit",
      one: {
        days: (amount, exact) => (exact ? `1 Tag: ${amount} pro Kopf` : `1 Tag: etwa ${amount} pro Kopf`),
        weeks: (amount, exact) => (exact ? `1 Woche: ${amount} pro Kopf` : `1 Woche: etwa ${amount} pro Kopf`),
        months: (amount, exact) => (exact ? `1 Monat: ${amount} pro Kopf` : `1 Monat: etwa ${amount} pro Kopf`),
      },
      none: "Gib an, wie lange es war",
    },
    parts: {
      count: (n) => many(n, { one: "# Teil", other: "# Teile" }),
      one: (amount, exact) => (exact ? `1 Teil: ${amount}` : `1 Teil: etwa ${amount}`),
      none: "Gib jemandem einen Teil",
      more: "Ein Teil mehr",
      fewer: "Ein Teil weniger",
    },
    paid: { title: "Wer hat wie viel bezahlt?", label: "Bezahlte Beträge", evenly: "Gleich viel" },
    amounts: {
      upTo: (total) => `Bis zu ${total} eingeben`,
      left: (amount) => `${amount} übrig`,
      over: (amount) => `${amount} zu viel`,
      even: "Geht auf",
      reset: "Zurücksetzen",
      exceeds: "Mehr als die Ausgabe",
      exceedsNote: (over, from, to) => `Das sind ${over} mehr als ausgegeben. Summe von ${from} auf ${to} ändern?`,
      exceedsYes: (total) => `Auf ${total} ändern`,
      exceedsNo: "Zurück und anpassen",
    },
    items: {
      which: (who) => `Was hatte ${who}?`,
      whichYou: "Was hattest du?",
      note: "Tippe alles an, auch geteilte Posten.",
      noteYou: "Tippe alles an, auch geteilte Posten.",
      count: (n, of) => `${n} von ${of} ausgewählt`,
      all: "Alle auswählen",
      none: "Auswahl aufheben",
      skip: "Person überspringen",
      orphans: (n) => `${itemsOf(n)} noch ohne Person`,
      magic: "Automatisch aufteilen",
      magicAll: "Anhand deiner früheren Ausgaben",
      magicSome: (n, of) => `Teilweise: ${n} von ${of} Posten`,
      share: (line) => `Aufteilung: ${line}`,
      byParts: "nach Teilen",
      byPercent: "nach Prozent",
    },
    line: {
      note: "Wer teilt sich das, und wie?",
      label: "Aufteilung",
      items: "Posten",
      even: "Gleich viel",
      itemsNote: "Anteilig auf alle verteilt, nach ihren Posten.",
      nobody: "Wähle, wer sich das teilt",
      done: "Fertig",
    },
    review: {
      title: "Split prüfen",
      note: "Tippe auf eine Person, um zu sehen, woraus ihr Anteil besteht.",
      items: itemsOf,
      receipt: "Der ganze Beleg",
      receiptNote: (n) => many(n, { one: "# Zeile und wer sie hatte", other: "# Zeilen und wer was hatte" }),
      open: "Noch ohne Person",
      rest: "Der Rest",
      auto: "automatisch",
    },
    payer: {
      title: "Wer hat bezahlt?",
      note: "Wähle, wer das Geld ausgelegt hat.",
      more: "Jemand anderes oder mehrere",
    },
    payers: {
      title: "Wer hat ausgelegt?",
      note: "Wähle alle, die bezahlt haben. Sie schulden weniger: Ein Teil der Kosten ist schon gedeckt.",
    },
    for: {
      payer: "Wer zahlt?",
      payerNote: "Wähle, wer dafür zahlt.",
      other: "Für wen?",
      otherNote: "Diese Person schuldet den ganzen Betrag.",
    },
  },

  receipt: {
    title: "Beleg",
    bought: "Datum auf dem Beleg",
    items: itemsOf,
    total: "Summe",
    add: "Zeile",
    extra: "Trinkgeld, Aufschlag",
    type: "Posten eintippen",
    remove: "Beleg entfernen",
    removed: "Beleg entfernt",
    charges: "Anteilig auf alle verteilt",
    mismatch: (lines, total) => `Die Zeilen ergeben ${lines}, auf dem Beleg steht ${total}. Prüfe die Preise.`,
    friends: "Mit Freunden teilen?",
    line: {
      name: "Name", item: "Posten", new: "Neue Zeile",
      kind: "Art der Zeile",
      markupHint: "Aufschlag: Kartengebühr, Bankkurs",
      unit: "Angabe in",
      of: (part, whole) => `${part} von ${whole}`,
    },
  },

  scan: {
    title: "Beleg scannen",
    camera: "Foto aufnehmen",
    gallery: "Aus Galerie wählen",
    sample: "Mit Beispiel testen",
    reading: "Beleg wird gelesen",
    readingNotes: ["Meist etwa zehn Sekunden", "Ein langer Beleg dauert etwas länger", "Noch dabei: Das kann bis zu einer Minute dauern"],
    found: (n) => many(n, { one: "# Zeile gefunden", other: "# Zeilen gefunden" }),
    failed: "Beleg nicht lesbar",
    failedNote: "Versuch es noch mal, mit mehr Licht und dem ganzen Beleg im Bild, oder tippe die Zeilen ein.",
    offline: "Keine Verbindung",
    offlineNote: "Das Foto konnte nicht gesendet werden. Versuch es noch mal, wenn du online bist, oder tippe die Zeilen ein.",
    limit: "Keine Scans mehr für heute",
    limitNote: (when) => `Neue gibt es ${when}. Bis dahin kannst du die Zeilen eintippen.`,
    limitSoon: "morgen",
    busy: "Das Lesen klappt gerade nicht",
    busyNote: "An deinem Foto liegt es nicht. Versuch es in einer Minute noch mal oder tippe die Zeilen ein.",
    empty: "Keine Zeilen auf dem Foto gefunden",
    emptyNote: "Ist das ein Beleg? Versuch es noch mal, mit dem ganzen Beleg im Bild, oder tippe die Zeilen ein.",
    fetching: "Dein Foto wird aus dem Chat geholt",
    gone: "Dieses Foto ist nicht mehr da",
    goneNote: "Der Button darunter funktioniert einen Tag lang. Schick das Foto noch mal an den Bot oder nimm hier eins auf.",
    note: "Bis zu drei Fotos von einem Beleg",
  },

  friend: {
    owesYou: (who) => `${who} schuldet dir`,
    youOwe: (who) => `Du schuldest ${who}`,
    and: "und",
    settled: "Ihr seid quitt",
    settle: "Begleichen",
    remind: "Erinnern",
    reminded: (who) => `${who} bekommt eine Nachricht vom Bot`,
    remindedAlready: "Du hast erst vor Kurzem erinnert. Warte ein paar Tage.",
    invite: "Einladen",
    inviteNote: (who) => `${who} ist noch nicht in Non Bank. Schick einen Link, dann seht ihr beide, was ihr teilt.`,
    webLink: "Kein Telegram? Alles im Browser",
    linkText: "Alles, was wir in Non Bank geteilt haben, und wer wem was schuldet.",
    together: "Was ihr geteilt habt",
    rename: "Umbenennen",
    removed: (who) => `${who} wurde entfernt`,
    inUse: "Diese Person ist noch in einem Split oder in einer gemeinsamen Gruppe. Nimm sie zuerst dort heraus.",
    nothing: "Noch nichts geteilt",
    new: "Neue Person",
    newNote: "Ein Name genügt. Die Katze bleibt grau, bis die Person einen Link von dir in Telegram öffnet.",
    noName: "?",
    pay: (who) => `Zahlungsdaten von ${who}`,
    note: "Deine Notiz",
    payCopied: "Zahlungsdaten",
    noteCopied: "Notiz",
  },

  settle: {
    title: "Begleichen",
    iPay: "Ich zahle",
    theyPay: (who) => `${who} zahlt`,
    slidePay: () => "Zum Zahlen schieben",
    slideGot: () => "Geld da? Dann schieben",
    paid: (who) => `An ${who} zurückgezahlt`,
    got: (who) => `Von ${who} zurückbekommen`,
    note: "Zählt sofort. Die andere Seite bekommt eine Nachricht und kann es stornieren.",
    all: {
      chip: (n) => (n === 2 ? "Beide Schulden" : `Alle ${n} Schulden`),
      closes: (n) => `Begleicht ${n === 2 ? "beide" : `alle ${n}`} Schulden ganz`,
      rate: "Zusammengezählt zum Marktkurs",
      between: () => "Gegenseitig verrechnet zum Marktkurs",
      even: "Schieben, und ihr seid quitt",
      done: (who) => `Du und ${who} seid quitt`,
    },
    after: {
      then: "Danach",
      square: "seid ihr quitt",
      squareIn: (currency) => `seid ihr in ${currency} quitt`,
      theyStill: (who) => `${who} schuldet dir dann noch`,
      they: (who) => `${who} schuldet dir dann`,
      iStill: (who) => `Du schuldest ${who} dann noch`,
      i: (who) => `Du schuldest ${who} dann`,
    },
    change: "Rückzahlung ändern",
    iPaid: "Von mir",
    theyPaid: (who) => `Von ${who}`,
    changeNote: "Die andere Seite bekommt eine Nachricht über die Änderung.",
    changed: "Rückzahlung geändert",
    counts: (sum) => `Zählt als ${sum}`,
    rate: (one, other) => `Marktkurs: ${one} ≈ ${other}`,
    wallet: {
      pay: "Mit Telegram-Wallet zahlen",
      atRate: (sum) => `${sum} zum Marktkurs`,
      sent: "Gesendet? Schieb die Münze, damit es zählt: Der Transfer ist von hier aus nicht zu sehen.",
      slide: "Gesendet? Dann schieben",
      outside: "Hier öffnet Telegram seine Wallet, der Betrag steht schon drin",
    },
  },

  expenses: {
    spent: (month) => `Ausgaben im ${month}`,
    earned: (amount) => `${amount} eingenommen`,
    planned: "Demnächst",
    search: "Suchen",
    all: "Alle",
    emptyMonth: "Nichts in diesem Monat",
    deleted: "Ausgabe gelöscht",
    deleteAsk: "Diese Ausgabe löschen?",
    deleteIncomeAsk: "Diese Einnahme löschen?",
    deleteNote: "Sie verschwindet aus deiner Liste und aus der Monatssumme.",
    deleteRepeatAsk: "Diese wiederkehrende Ausgabe löschen?",
    deleteRepeatNote: "Sie kommt dann nicht mehr dazu. Was schon da ist, bleibt.",
    inDays: (n) => many(n, { one: "in # Tag", other: "in # Tagen" }),
  },

  expense: {
    split: "Mit Freunden teilen",
    planned: (day) => `Geplant für ${dayIn(day)}`,
    kind: "Kategorie",
    mine: { of: (category) => MINE[category] ?? category, expense: "Meine Ausgabe", income: "Meine Einnahme" },
    plain: "Nur für dich: Sonst sieht das niemand.",
    plainIncome: "Ging an dich: Sonst sieht das niemand.",
    gone: "Diese Ausgabe ist weg",
    goneNote: "Sie wurde gelöscht, hier oder auf einem anderen Gerät.",
  },

  repeat: {
    title: "Wiederholen",
    never: "Einmalig",
    day: "Jeden Tag",
    week: (day) => `Jeden ${day}`,
    month: (day) => `Monatlich am ${day}.`,
    year: (date) => `Jedes Jahr am ${date}`,
    short: { day: "Täglich", week: "Wöchentlich", month: "Monatlich", year: "Jährlich" },
    remind: "Der Bot erinnert dich an dem Tag",
  },

  plan: {
    ahead: "Kommt an dem Tag von selbst dazu. Der Bot sagt allen Bescheid.",
    next: (day) => `Dieser jetzt, der nächste ${on(day)} von selbst`,
    planned: (day) => `Geplant: kommt ${on(day)} dazu`,
    repeats: (day) => `Wiederholt sich: Der erste kommt ${on(day)}`,
    changed: (day) => `Gespeichert: Der nächste kommt ${on(day)}`,
    ended: "Kommt nicht mehr dazu",
    deleteAsk: "Diesen geplanten Split löschen?",
    deleteNote: "Er kommt dann nicht mehr dazu. Splits, die schon da sind, bleiben.",
    split: "Split",
    card: {
      repeats: (how) => `Wiederholt sich: ${inside(how)}`,
      title: "Kommt von selbst dazu",
      mine: "Du hast für diesen Split eine Wiederholung eingestellt. Jeder neue kommt an seinem Tag dazu, und der Bot sagt allen Bescheid.",
      theirs: (who) => `${who} hat für diesen Split eine Wiederholung eingestellt. Jeder neue kommt an seinem Tag dazu. Alle, die dabei sind, können das stoppen.`,
      edit: "Künftige ändern",
      stop: "Wiederholung stoppen",
      stopped: "Kommt nicht wieder",
    },
  },

  categories: CATEGORIES,

  category: {
    title: "Kategorien",
    settingsNote: "Anlegen, umbenennen, entfernen",
    add: "Neu",
    new: "Neue Kategorie",
    find: "Suchen",
    findOne: "Kategorie suchen",
    edit: "Kategorie",
    name: "Name",
    picture: "Bild",
    ownPicture: "Suchen oder Emoji eintippen",
    groups: {
      food: "Essen & Trinken", travel: "Reisen & Orte", activities: "Aktivitäten", objects: "Objekte", nature: "Tiere & Natur",
      smileys: "Smileys", people: "Menschen", symbols: "Symbole", flags: "Flaggen",
    },
    taken: "Eine Kategorie mit diesem Namen gibt es schon",
    pictureTaken: "Dieses Bild hat schon eine andere Kategorie. Wähle ein anderes.",
    deleted: (title) => `„${title}“ wurde entfernt`,
    note: (general) => `Ausgaben einer entfernten Kategorie bleiben und zählen als „${general}“.`,
  },

  tip: {
    row: "Danke sagen",
    rowNote: "Mit Telegram-Sternen, wenn du Non Bank magst",
    title: "Gefällt dir Non Bank?",
    text: "Die App ist kostenlos und ohne Werbung. Wenn sie dir Streit ums Geld erspart, kannst du dem Team mit Telegram-Sternen danken.",
    send: (stars) => many(stars, { one: "# Stern senden", other: "# Sterne senden" }),
    note: "Das ist eine Spende ohne Gegenleistung.",
    thanks: "Danke!",
    came: (stars) => `${many(stars, { one: "# Stern hilft", other: "# Sterne helfen" })}, Non Bank für alle kostenlos zu halten.`,
    failed: "Telegram hat die Zahlung nicht angenommen. Es wurde nichts gesendet.",
  },

  account: {
    name: "Dein Name",
    nameHint: "Wie in Telegram",
    nameNote: "Freunde sehen ihn in Splits und in den Nachrichten vom Bot. Lass das Feld leer, dann gilt dein Name aus Telegram.",
    support: "Hilfe und Support",
    supportNote: "Fragen, Ideen, Probleme",
    delete: "Konto löschen",
    deleteTitle: "Alles löschen?",
    deleteOwn: "Deine eigenen Ausgaben, Kategorien und Einstellungen werden aus deiner Telegram-Cloud entfernt.",
    deleteSplits: "Splits, die nur du siehst, werden gelöscht. In Splits mit anderen bleibt dein Name stehen, damit dort klar ist, wer was schuldete. Mit deinem Telegram ist er dann nicht mehr verknüpft.",
    deleteFiles: "Dateien, die dir der Bot geschickt hat, bleiben im Chat mit ihm. Das lässt sich nicht rückgängig machen.",
    deleteYes: "Löschen",
    deleteHalf: "Deine Splits sind gelöscht, aber deine Telegram-Cloud hat nicht geantwortet. Versuch es noch mal, um auch deine eigenen Ausgaben zu entfernen.",
    gone: "Alles ist gelöscht",
    goneNote: "Danke, dass du Non Bank ausprobiert hast. Öffne die App wieder, wann immer du magst: Sie fängt bei null an.",
  },

  settings: {
    title: "Einstellungen",
    currency: "Hauptwährung",
    currencies: "Währung",
    currencyNote: "Für alle Summen",
    messages: "Nachrichten vom Bot",
    messagesNote: "Neue Splits, Änderungen, Rückzahlungen, Erinnerungen",
    remind: "An geplante Ausgaben erinnern",
    sounds: "Töne",
    language: "Sprache",
    languageAuto: "Wie in Telegram",
    languageFailed: "Diese Sprache konnte nicht geladen werden. Versuch es noch mal, wenn du online bist.",
    export: "Export",
    exportNote: "Eine Datei mit deinen Daten, im Chat mit dem Bot",
    exportHow: "Der Bot schickt die Datei in deinen Chat mit ihm. Unterwegs läuft sie über unseren Server, der sie nicht speichert.",
    exportAll: "Alles",
    exportAllNote: "Eine Datei mit deinen Ausgaben und Splits. Der Import stellt deine eigenen Ausgaben daraus wieder her.",
    exportTable: "Tabelle",
    exportTableNote: "Ausgaben, Einnahmen und dein Anteil an Splits, für Excel, Numbers oder Google Tabellen",
    exported: "Gesendet. Die Datei ist in deinem Chat mit dem Bot.",
    exportEmpty: "Es gibt noch nichts zu exportieren",
    oneAtATime: "Eine Datei nach der anderen. Versuch es in ein paar Sekunden noch mal.",
    copies: "Monatliche Kopie",
    copiesNote: "Alle 30 Tage schickt dir der Bot eine Datei mit deinen eigenen Ausgaben",
    import: "Import",
    importNote: "Eine Datei aus dem Export, der iPhone-App oder einer anderen Split-App",
    importing: "Wird importiert",
    restore: "Diese Kopie wiederherstellen?",
    restoreNote: (date, expenses, repeats) =>
      `${date ? `Vom ${date}: ` : ""}${expensesOf(expenses)}${repeats > 0 ? ` und ${many(repeats, { one: "# wiederkehrende", other: "# wiederkehrende" })}` : ""}.`,
    restoreHow: "Was in der Datei steht, ersetzt dieselben Ausgaben hier. Alles andere bleibt, wie es ist. Splits sind nicht betroffen: Sie liegen auf unserem Server.",
    restoreOther: (name) => `Die Kopie stammt aus einem anderen Telegram-Konto${name ? `: ${name}` : ""}.`,
    restoreYes: "Wiederherstellen",
    restored: (expenses) => many(expenses, { one: "# Ausgabe ist wieder da", other: "# Ausgaben sind wieder da" }),
    imported: (splits, expenses) => `Hinzugefügt: ${splitsOf(splits)} und ${expensesOf(expenses)}`,
    adjusted: (titles) => `Hier gingen die Beträge nicht auf: ${titles}. Schau sie dir an.`,
    whoAreYou: "Wer bist du?",
    whoAreYouNote: (title) => `„${title}“ hat schon jemand importiert`,
    storage: "Telegram-Cloud",
    storageNote: (percent) => `Deine Ausgaben belegen ${percent}`,
    searchCurrency: "Währung suchen",
    kinds: { label: "Art von Geld", money: "Währungen", coins: "Krypto", found: (kind, n) => `${kind} · ${n}` },
    ratesNote: "Ungefähre Kurse",
    ratesBy: "ccvia.app",
    oneIs: (one, other) => `${one} ≈ ${other}`,
    noRate: (codes) => `Kein Marktkurs für ${codes}`,
  },

  invite: {
    from: (who) => `${who} teilt das mit dir`,
    which: "Wer bist du?",
    you: (who) => `Hier bist du ${who}`,
    yourShare: (sum) => `Dein Anteil: ${sum}`,
    notMe: "Das bin ich nicht",
    notYours: "Dann ist das nicht dein Split",
    notYoursNote: (who) => `Der Link war für ${who}. Der Split steht nicht mehr auf deiner Liste.`,
    itsMe: (who) => `Ich bin ${who}`,
    expired: "Dieser Link funktioniert nicht mehr",
    expiredNote: "Lass dir einen neuen schicken.",
    taken: "Diesen Namen hat schon jemand anderes",
    all: "Alle Namen in diesem Split sind schon vergeben",
  },

  outside: {
    title: "Non Bank lebt in Telegram",
    note: "Öffne die App dort über den Bot: Telegram sagt ihr, wer du bist.",
    site: "Über Non Bank",
  },

  errors: {
    offline: "Keine Verbindung. Versuch es gleich noch mal.",
    internal: "Bei uns ist etwas schiefgelaufen. Versuch es noch mal.",
    unauthorized: "Die Telegram-Sitzung ist abgelaufen. Schließ die App und öffne sie neu.",
    cantWrite: "Der Bot darf dir noch nicht schreiben. Erlaube es ihm und versuch es noch mal.",
    full: "Deine Telegram-Cloud ist voll, deshalb bleibt das nur auf diesem Gerät. Lösch ein paar eigene Ausgaben, dann ist wieder Platz.",
  },
};

// The parts that come after the app's start.

const FAMILY: Readonly<Record<Family, string>> = { ton: "TON", btc: "Bitcoin", ltc: "Litecoin", tron: "TRON", evm: "Ethereum", sol: "Solana" };
const EVM = networksOf("evm");

const wallets: PartWords["wallets"] = {
  title: "Wallets",
  add: "Adresse hinzufügen",
  manage: "Verwalten",
  all: (n) => `Alle ${n}`,

  emptyTitle: "Wallet beobachten",
  emptyNote: "Füge eine öffentliche Adresse ein. Hier siehst du dann das Guthaben, und die Transfers kommen zu deinen Ausgaben.",
  onlyLooks: "Nur zum Ansehen: Mit einer Adresse lässt sich nichts bewegen. Guthaben und Transfers kommen aus den öffentlichen Daten der Netzwerke.",
  total: (n) => many(n, { one: "in # Wallet, zum Marktkurs", other: "in # Wallets, zum Marktkurs" }),
  atRate: "zum Marktkurs",
  atTodaysRate: (sum) => `${sum} zum heutigen Kurs`,

  address: "Adresse",
  addressHint: "Adresse einfügen",
  name: "Name",
  unknown: "Das sieht nicht nach einer Adresse aus, die wir schon lesen können.",
  watched: "Diese Adresse beobachtest du schon.",
  open: "Öffnen",
  samples: "Beispiele",
  family: FAMILY,
  about: {
    ton: "Gram und die Token, die wir kennen: USDT, NOT, MAJOR.",
    btc: "Nur diese Adresse. Wallet-Apps nehmen oft für jede Zahlung eine neue.",
    ltc: "Nur diese Adresse. Wallet-Apps nehmen oft für jede Zahlung eine neue.",
    tron: "TRX und USDT.",
    evm: `${EVM.slice(0, 2).map(({ name }) => name).join(", ")} und ${EVM.length - 2} weitere: ihre Coins, USDT, USDC und ein paar andere.`,
    sol: "SOL und die Token, die wir kennen: USDC, USDT, JUP, BONK und andere.",
  },
  unnamed: (family) => `${FAMILY[family]}-Wallet`,

  looking: "Wird geladen…",
  unreachable: "Das Netzwerk antwortet gerade nicht",
  unreachableNote: "Vielleicht ist es überlastet, oder die Verbindung fehlt. Nichts ist verloren: Wir fragen noch mal nach.",
  stale: "Aktualisieren ging gerade nicht. Das ist der letzte bekannte Stand.",
  holds: "Bestand",
  transfers: "Transfers",
  noTransfers: "Noch keine Transfers.",
  earlierComing: "Ältere Transfers werden geladen…",
  earlierLate: "Ältere Transfers ließen sich noch nicht laden.",
  earlierRetry: "Nochmal versuchen",
  earlierShort: (names) => `${names}: Ältere Transfers lassen sich nicht lesen.`,
  earlierShortOne: "Ältere Transfers lassen sich nicht lesen.",
  latestMany: (n) => `Hier stehen die letzten ${n.toLocaleString("de")} Transfers.`,
  wholeHistory: "Das ist der gesamte Verlauf dieser Adresse.",
  silent: (names) => `${names}: Die neuesten Transfers konnten gerade nicht geladen werden.`,
  silentOne: "Die neuesten Transfers konnten gerade nicht geladen werden.",
  holdsOnly: (names) => `${names}: Vorerst lesen wir nur das Guthaben, keine Transfers.`,
  refreshed: (ago) => `Aktualisiert ${ago}`,
  justNow: "gerade eben",
  minutesAgo: (n) => many(n, { one: "vor # Minute", other: "vor # Minuten" }),
  hoursAgo: (n) => many(n, { one: "vor # Stunde", other: "vor # Stunden" }),
  refresh: "Aktualisieren",
  rename: "Umbenennen",
  renameHint: "Wie du sie nennst",
  stop: "Nicht mehr beobachten",
  stopped: "Wird nicht mehr beobachtet",
  stopAsk: "Diese Adresse nicht mehr beobachten?",
  stopNote: "Ihre Transfers verschwinden aus deinen Ausgaben. Der Wallet selbst passiert nichts, und du kannst sie wieder hinzufügen.",
  copyAddress: "Adresse kopieren",
  addressCopied: "Adresse",

  to: (who) => `An ${who}`,
  from: (who) => `Von ${who}`,
  transfer: "Transfer",
  between: "Zwischen deinen Wallets",
  swapped: "Tausch",
  notCounted: "Zählt nicht",
  pending: "Noch nicht bestätigt",
  yours: "deine",
  whoTitle: "Wer ist das?",
  whoAsk: (address) => `Wem gehört ${address}?`,
  whoNote: "Einmal sagen reicht: Dann gilt es für alle Transfers mit dieser Adresse.",
  whoName: "Laden, Person, Börse",
  whoCall: "So nennen",
  whoForget: "Vergessen, wer das ist",
  whoNotMine: "Das ist nicht meine Adresse",
  whoMine: "Das ist meine Adresse",
  whoMineNote: "Transfers zwischen deinen eigenen Adressen sind keine Ausgaben.",
  several: (n) => many(n, { one: "und # weitere Adresse", other: "und # weitere Adressen" }),
  counts: { expense: "Als Ausgabe zählen", income: "Als Einnahme zählen" },
  countsNote: { own: "Zwischen deinen eigenen Adressen, zählt also nicht.", swap: "Ein Coin gegen einen anderen, zählt also nicht." },
  countsAll: { in: "Gilt für alle Transfers von dieser Adresse.", out: "Gilt für alle Transfers an diese Adresse." },
  countsAlike: (n) => many(n, { one: "Gilt auch für # weiteren Transfer", other: "Gilt auch für # weitere Transfers" }),
  category: "Kategorie",
  titleAndNote: "Titel und Notiz",
  titleHint: "Wofür war das?",
  noteHint: "Eine Notiz für dich",
  details: "Details",
  network: "Netzwerk",
  fee: "Netzwerkgebühr",
  feeTheirs: "zahlt die andere Seite",
  comment: "Kommentar",
  hash: "Transaktion",
  hashCopied: "Transaktions-Hash",
  received: "Ging an",
  changeHint: "Gehört eine davon zu deiner eigenen Wallet, für das Wechselgeld? Tippe sie an und gib das an: Dann zählt nur, was die Wallet wirklich verlassen hat.",
  sent: "Kam von",
  gone: "Diesen Transfer gibt es hier nicht mehr",
  goneNote: "Die Wallet wird nicht mehr beobachtet, oder das Netzwerk hat ihn verworfen.",
  walletGone: "Diese Wallet wird nicht mehr beobachtet",
  walletGoneNote: "Sie wurde entfernt, auf diesem oder einem anderen Gerät.",
};

const more: PartWords["more"] = {
  wallets: "Krypto-Wallets",
  walletsNote: "Guthaben und Transfers per Adresse",
  pay: "Apple Pay",
  payNote: "Käufe im Laden tragen sich selbst ein",
  receiptDate: "Datum vom Beleg nehmen",
  receiptDateNote: "Steht auf dem Beleg ein Datum, gilt es als Datum der Ausgabe",
  access: "KI und API",
  accessNote: "ChatGPT nach deinen Ausgaben fragen",
  share: "Non Bank teilen",
  shareNote: "Eine Einladung für deine Freunde",
  stickers: "Sticker mit deiner Katze",
  stickersNote: "Für jeden Chat in Telegram",
};

const people: PartWords["people"] = {
  checked: (name, day) => `${day} · bestätigt von ${name}`,
  copy: "Kopieren",

  noteAdd: "Notiz hinzufügen",
  noteOnly: "Siehst nur du",
  noteTitle: (name) => `Notiz zu ${name}`,
  noteHint: "Karte oder Konto, Telefonnummer, alles zum Merken",

  mine: "Deine Zahlungsdaten",
  mineHint: "Telefonnummer, Karte, Konto, Währung: was für dich passt",
  mineSeen: "Alle, mit denen du teilst, sehen das neben deinem Namen.",
  mineNone: "Nicht angegeben",
  remove: "Entfernen",
  saved: "Gespeichert. Freunde sehen es jetzt.",
  removed: "Entfernt",

  tip: "Wohin zahlen Freunde?",
  tipAdd: "Eintragen",
  tipLater: "Nicht jetzt",
  ask: (name) => `${name} sieht das. Stimmt es noch?`,
  yes: "Ja",
  change: "Ändern",

  group: "Gruppe",
  groupNew: "Neue Gruppe",
  groupShort: "Gruppe",
  groupName: "WG, Reise, Büro…",
  groupNobody: "Wähle, wer dabei ist",
  groupNeedsName: "Gib ihr einen Namen",
  groupSave: (n) => (n === 0 ? "Speichern" : `Speichern · ${peopleOf(n)}`),
  groupEdit: (name) => `${name} ändern`,
  groupsOf: (name) => `Gruppen mit ${name}`,
  groupDeleteAsk: (name) => `Gruppe „${name}“ löschen?`,
  groupDeleteNote: "Nur die Gruppe verschwindet. Deine Freunde und alles Geteilte bleiben.",
  groupDeleted: (name) => `Gruppe „${name}“ gelöscht`,
  groupLeave: "Gruppe verlassen",
  groupLeaveAsk: (name) => `Gruppe „${name}“ verlassen?`,
  groupLeaveNote: "Für die anderen bleibt die Gruppe. Was ihr geteilt habt, bleibt auch bei dir, samt offenen Schulden.",
  groupLeaveYes: "Verlassen",
  groupLeftIt: (name) => `Du hast „${name}“ verlassen`,
  groupPeople: "Mitglieder",
  groupRest: (n) => `${n} weitere`,
  groupLeft: "nicht in der Gruppe",
  groupSpent: { about: "Seit Beginn, ohne Rückzahlungen", net: "Ohne Rückzahlungen", all: "Zusammen ausgegeben", mine: "Du hast ausgegeben" },
  period: "Zeitraum",
  periodAll: "Seit Beginn",
  periodDates: "Tage wählen",
  periodFirst: "Ab welchem Tag?",
  periodLast: "Bis zu welchem Tag?",
  periodShow: "Anzeigen",
  periodNone: "An diesen Tagen wurde nichts geteilt",
  groupNone: "Hier ist noch nichts geteilt",
  groupNoneNote: "Was du hier hinzufügst, zählt in der Gruppe und auch in deiner Gesamtsumme.",
  groupBring: (n) => (n === 1 ? "Früheren Split hinzufügen" : `${n} frühere Splits hinzufügen`),
  groupBringSome: (n) => (n === 1 ? "Früheren Split hinzufügen" : "Frühere Splits hinzufügen"),
  groupBringTitle: (name) => `Zu „${name}“ hinzufügen`,
  groupBringNote: "Daran waren nur Leute aus dieser Gruppe beteiligt. An den Splits ändert sich nichts, sie zählen ab jetzt auch in der Gruppe.",
  groupBringYes: (n) => `${splitsOf(n)} hinzufügen`,
  groupBrought: (n) => `${splitsOf(n)} zur Gruppe hinzugefügt`,
  groupTaken: (n) => `${splitsOf(n)} aus der Gruppe entfernt`,
  ruleKey: { marked: "Automatisch hinzufügen: aus", exact: "Automatisch hinzufügen: ganze Gruppe", inside: "Automatisch hinzufügen: beliebige Mitglieder", pair: (who) => `Automatisch hinzufügen: Splits mit ${who}` },
  ruleTitle: "Splits automatisch hinzufügen",
  rules: {
    marked: { name: "Aus", note: "Du legst die Gruppe selbst fest, wenn du einen Split anlegst." },
    exact: { name: "Splits der ganzen Gruppe", note: "Ein Split kommt in die Gruppe, wenn alle ihre Mitglieder dabei sind und sonst niemand." },
    inside: { name: "Splits beliebiger Mitglieder", note: "Ein Split kommt in die Gruppe, wenn nur ihre Mitglieder dabei sind, auch wenn nicht alle." },
  },
  rulePair: { name: (who) => `Splits mit ${who}`, note: (who) => `Ein Split kommt in die Gruppe, wenn nur du und ${who} dabei seid.` },
  ruleNote: "Die Einstellung gilt für die ganze Gruppe. Jedes Mitglied kann sie ändern, und der Bot sagt den anderen Bescheid.",
  ruleSave: (coming, going) => (coming > 0 ? `Speichern und ${splitsOf(coming)} hinzufügen` : going > 0 ? `Speichern und ${splitsOf(going)} entfernen` : "Speichern"),
  amongTitle: "Der Split passt zu mehreren Gruppen",
  amongNote: "Wähle, wo er zählen soll, oder ändere das automatische Hinzufügen in den Einstellungen der Gruppen.",
  among: { whole: "Die ganze Gruppe", part: (n, of) => `${n} von ${of} Mitgliedern`, hand: "Von dir gewählt" },
  amongDone: (name) => `Zählt jetzt in „${name}“`,
  ruleSaved: "Gespeichert",
  groupInvite: "Einladen",
  groupAlone: "Bisher siehst nur du diese Gruppe. Schick sie in euren Chat: Wer auf den Button tippt, ist dabei.",
  groupInviteText: (name) => `Gruppe „${name}“ in Non Bank: gemeinsame Ausgaben und wer wem was schuldet.`,
  joinFrom: (who) => `${who} lädt dich ein`,
  joinAre: (who) => `Bist du ${who}?`,
  joinOther: "Ich stehe nicht auf der Liste",
  joined: (friends) => (friends === 0 ? "Du bist dabei" : `Du bist dabei · ${many(friends, { one: "# neuer Freund", other: "# neue Freunde" })}`),
  joinFull: "Diese Gruppe ist voll",
  joinFullNote: "In eine Gruppe passen 50 Personen. Bitte darum, eine weitere anzulegen.",
  joinMany: "Du bist schon in 50 Gruppen",
  joinManyNote: "Verlasse eine, die du nicht mehr brauchst, und öffne den Link noch einmal.",
  groupGone: "Diese Gruppe gibt es nicht mehr",
  groupGoneNote: "Sie wurde gelöscht, oder du bist nicht mehr dabei. Alles Geteilte steht weiter in deiner Liste.",
  noteShort: "Notiz",
};

const paybacksOf = (n: number) => many(n, { one: "# Rückzahlung", other: "# Rückzahlungen" });
const incomesOf = (n: number) => many(n, { one: "# Einnahme", other: "# Einnahmen" });
const entriesOf = (n: number) => many(n, { one: "# Eintrag", other: "# Einträge" });

const exchange: PartWords["exchange"] = {
  ai: "Egal was, mit deiner KI",
  aiNote: "Notizen, Fotos, Auszüge, Chats",
  asks: {
    title: "Mit deiner KI",
    give: "Gib deiner KI diesen Prompt",
    giveNote: "Darin steht, welche Tabelle die App lesen kann.",
    share: "Prompt teilen",
    copy: "Prompt kopieren",
    copied: "Prompt",
    add: "Gib dazu, was du hast",
    addNote: "Notizen, Fotos, Auszüge, Chats: egal was.",
    bring: "Bring die Antwort hierher",
    bringNote: "Du siehst alles, bevor es dazukommt.",
    paste: "Einfügen",
    file: "Datei wählen",
    pasteTitle: "Antwort einfügen",
    pasteHint: "Die Tabelle oder die ganze Antwort",
    check: "Lesen",
    same: "Das ist der Prompt selbst. Füge ein, was deine KI geantwortet hat.",
    none: "Darin ist keine Tabelle für diese App. Bitte deine KI, sie mit der Zeile aus dem Prompt zu beginnen.",
  },
  request: `Ich ziehe mit meinen Ausgaben zu Non Bank um, einer App, mit der man sein Geld im Blick behält und Ausgaben mit Freunden teilt. Mach aus allem, was ich dir gebe, eine einzige Tabelle dafür: aus Notizen, Tabellen, Chats, Fotos, Kontoauszügen, Exporten anderer Apps.

Gib mir die Tabelle als Datei namens nonbank.csv in UTF-8. Wenn du keine Dateien erstellen kannst, schreib sie in einen Codeblock, oder in mehrere, wenn sie lang ist, jeder davon beginnt mit der ersten Zeile von unten.

Mach alles allein, ohne mich etwas bestätigen zu lassen. Wo etwas nicht klar ist, nimm das Wahrscheinlichste und sag mir nach der Tabelle in wenigen Worten, was du angenommen hast. Frag nur, wo ein Irrtum ändern würde, wer wem etwas schuldet oder wie viel. Dann frag alles auf einmal, in einfachen Worten und ohne die Namen der Spalten.

Die erste Zeile lautet immer so, Buchstabe für Buchstabe:
{head}

Jede Zeile danach ist eine Ausgabe:
- nonbank-1: eines von drei Wörtern: expense, income oder payback. expense ist eine Ausgabe. income ist Geld, das ich bekommen habe: ein Gehalt, eine Erstattung. payback ist Geld, mit dem jemand seine Schulden zurückzahlt.
- date: in der Form 2026-05-31. Ein Datum ohne Jahr ist das letzte, das schon war; heute ist {today}.
- title: kurz, so wie ich es nennen würde: Einkauf, Taxi nach Hause.
- category: eine von diesen, Buchstabe für Buchstabe, oder nichts, wenn keine passt: {categories}.
- amount: der ganze Betrag, mit Punkt und ohne Leerzeichen: 1234.50. Nie unter null.
- currency: ihre drei Buchstaben, etwa EUR. Wo keine genannt ist, ist es {currency}.
- paid_by: wer bezahlt hat: me, wenn ich es war, sonst der Name. Haben mehrere bezahlt: me=50.00; Mila=34.00
- for: für wen es war. Nichts, wenn es nur für mich war. Zu gleichen Teilen: me; Mila; Dan. Anders geteilt: me=20.00; Mila=64.00, zusammen der ganze Betrag.
- note: was sonst noch wichtig ist. In der Regel nichts.
Bei payback steht in paid_by, wer das Geld gegeben hat, und in for, wer es bekommen hat.

Zum Beispiel:
{head}
expense,2026-05-01,Kaffee,{food},3.40,EUR,me,,
expense,2026-05-02,Abendessen,{food},84.00,EUR,me,me; Mila; Dan,
expense,2026-05-03,Taxi,{transport},25.00,EUR,Dan,me=10.00; Dan=15.00,zum Flughafen
income,2026-05-05,Gehalt,{salary},2400.00,EUR,,,
payback,2026-05-10,,,28.00,EUR,Mila,me,

Und außerdem:
- Jede Ausgabe hat ihre eigene Zeile. Lass keine weg und zähl keine zusammen. Summen und Kontostände sind keine Ausgaben.
- Dieselbe Person schreibst du überall gleich.
- Eine Zelle mit einem Komma darin steht in doppelten Anführungszeichen.

Das habe ich:
`,

  sources: [
    ["Non Bank", "Kopie aus dem Export oder der iPhone-App"],
    ["Splitwise", "„Export as spreadsheet“ in einer Gruppe"],
    ["Settle Up", "Die CSV-Datei, die per E-Mail kommt"],
    ["Spliit", "Export einer Gruppe als JSON"],
    ["IHateMoney", "bills.csv oder bills.json eines Projekts"],
    ["Cospend", "Export eines Projekts"],
  ],
  samples: "Beispiele:",

  unknown: "Allein kann die App diese Datei nicht lesen. Deine KI macht eine daraus, die sie lesen kann.",
  spliitTable: "In der Tabelle von Spliit steht nicht, wer bezahlt hat. Exportiere die Gruppe dort als JSON und nimm diese Datei.",
  nothing: "In dieser Datei gibt es nichts zu importieren",
  columns: "In der Tabelle fehlt die Spalte mit den Daten oder die mit den Beträgen. Bitte deine KI um alle Spalten aus dem Prompt.",

  from: (service) => `Aus ${service}`,
  made: "Vor dem Hinzufügen prüfen",
  holds: (expenses, incomes, paybacks, count) =>
    `${joined("und", [[expenses, expensesOf(expenses)], [incomes, incomesOf(incomes)], [paybacks, paybacksOf(paybacks)]]) || "Nichts"}${count > 0 ? ` zwischen ${peopleOf(count)}` : ""}`,
  spent: (sums) => `${sums} ausgegeben`,
  skipped: (n) => many(n, { one: "# Zeile war nicht lesbar und wird ausgelassen.", other: "# Zeilen waren nicht lesbar und werden ausgelassen." }),
  unsure: (n) => `${many(n, { one: "# Ausgabe wurde", other: "# Ausgaben wurden" })} von mehreren bezahlt, und in der Datei steht nicht, wer wie viel gezahlt hat: Wir nehmen gleiche Teile an.`,
  theirs: (n) => many(n, { one: "# Zeile ist die eigene Ausgabe von jemand anderem und wird ausgelassen.", other: "# Zeilen sind eigene Ausgaben von anderen und werden ausgelassen." }),
  wrong: (n) => many(n, { one: "# Zeile ist nicht lesbar", other: "# Zeilen sind nicht lesbar" }),
  row: (n) => `Zeile ${n}`,
  why: {
    kind: (said) => `„${said}“ ist weder Ausgabe noch Einnahme noch Rückzahlung`,
    day: (said) => (said ? `der Tag ist nicht klar: ${said}` : "kein Datum"),
    amount: (said) => (said ? `der Betrag ist nicht klar: ${said}` : "kein Betrag"),
    currency: (said) => `diese Währung gibt es nicht: ${said}`,
    payer: "es steht nicht da, wer bezahlt hat",
    payee: "es steht nicht da, wer das Geld bekommen hat",
    payback: "mehrere haben gegeben und mehrere haben bekommen",
    paid: (comes, total) => `bezahlt wurden zusammen ${comes}, nicht ${total}`,
    shares: (comes, total) => `die Anteile ergeben ${comes}, nicht ${total}`,
  },
  wrongMore: (n) => `und ${many(n, { one: "# weitere Zeile", other: "# weitere Zeilen" })}`,
  wrongHow: "Sie bleiben erst mal draußen. Lass sie von deiner KI richtigstellen und bring die neue Tabelle: Doppelt kommt nichts dazu.",
  wrongCopy: "Für deine KI kopieren",
  wrongCopied: "Liste für deine KI",
  mend: "Diese Zeilen der Tabelle sind nicht lesbar. Berichtige sie und gib mir die ganze Tabelle noch einmal, in derselben Form:",
  me: "Wer bist du?",
  others: "Die anderen",
  self: "Das bin ich",
  fresh: "Neue Person",
  known: "Schon bekannt",
  whoIs: (name) => `Wer ist ${name}?`,
  currency: "Währung",
  currencyNote: "In der Datei steht keine",
  rows: "Was dazukommt",
  all: "Alle auswählen",
  none: "Alle abwählen",
  hereSame: "Hast du schon",
  here: (title) => `Hast du schon: ${title}`,
  add: (n, kind) => (n === 0 ? "Nichts hinzuzufügen" : `${kind === "splits" ? splitsOf(n) : kind === "expenses" ? expensesOf(n) : entriesOf(n)} hinzufügen`),
  adding: (part) => `Wird hinzugefügt… ${part}`,
  again: "Dieselbe Datei noch mal? Dann kommt nur dazu, was neu ist.",
  allHere: "Alles aus dieser Datei ist schon da.",
  added: (added, kind, known, unseen) => {
    const said = added === 0 ? (unseen === 0 ? "Alles aus dieser Datei ist schon da" : "Nichts Neues dabei")
      : `${kind === "splits" ? splitsOf(added) : kind === "expenses" ? expensesOf(added) : entriesOf(added)} hinzugefügt${known > 0 ? `. ${many(known, { one: "# war schon da", other: "# waren schon da" })}` : ""}`;
    return unseen === 0 ? (added > 0 && known > 0 ? `${said}.` : said)
      : `${said}. ${many(unseen, { one: "# Split mit dir liegt", other: "# Splits mit dir liegen" })} bei der Person, die diese Datei zuerst importiert hat: Lass dich einladen.`;
  },
  handed: (from, to) => `${from} hat an ${to} gezahlt`,

  other: "Für eine andere App",
  otherNote: "Deine Splits als Datei, die andere Split-Apps lesen können",
  otherHow: "Öffne den Import der anderen App und wähle dort die Datei.",
  whose: "Wessen Splits",
  everyone: "Alle",
  count: (n) => (n === 0 ? "Hier gibt es noch keine Splits" : splitsOf(n)),
  table: "Splitwise-Tabelle",
  tableNote: "Für Tricount, Splitser, Settle Up und Cospend",
  bills: "IHateMoney-Rechnungen",
  billsNote: "Für IHateMoney",
};

const pay: PartWords["pay"] = {
  title: "Apple Pay",
  head: "Käufe tragen sich selbst ein",
  note: "Bezahl im Laden mit dem iPhone, und Geschäft und Betrag stehen in deiner Liste. Du wählst nur noch, mit wem du teilst.",
  only: ["Klappt nur, wenn du das iPhone ans Terminal hältst", "Was du mit Apple Pay im Internet oder in einer App bezahlst, kommt nicht an: Davon meldet das iPhone nichts."],
  once: "Das richtest du einmal ein, auf dem iPhone, in Apples App „Kurzbefehle“.",
  which: "iOS-Version",
  versions: { earlier: "iOS 17–26", latest: "iOS 27" },

  steps: {
    copy: ["Kopier deine Adresse", "Sie gehört nur dir: Wer sie hat, kann etwas in deine Liste setzen."],
    automation: ["Leg eine Automation an", "Öffne „Kurzbefehle“, dann *Automation*, *Neue Automation* und *Wallet*. In iOS 17 und 18 heißt es *Transaktion*."],
    cards: ["Hak deine Karten an", "Und *Sofort ausführen*, damit nie nachgefragt wird. Dann *Kurzbefehl erstellen*, auf manchen iPhones erst nach *Weiter*."],
    shortcut: ["Leg einen Kurzbefehl an", "Öffne „Kurzbefehle“, dann *+*, *Automation* und *Wallet*. *Jede Karte* passt so, wie es ist."],
    fetch: ["Füge *Inhalte von URL abrufen* hinzu", "Such die Aktion nach ihrem Namen und setz die Adresse ein, wo *URL* steht."],
    open: ["Klapp sie mit dem Pfeil auf", "*Mehr anzeigen*, am Ende der Zeile. Die Methode ist *POST*, der Haupttext *JSON*."],
    names: ["Füge zwei Textfelder hinzu", "Tipp unten, unter dem Haupttext, auf das grüne Plus, nimm *Text* und nenn das Feld *shop*. Das zweite genauso: *sum*."],
    fields: ["Setz in beide eine Variable ein", "An ihre Stelle setzt das iPhone bei jeder Zahlung das Geschäft oder den Betrag."],
    payment: ["Setz in beide eine Variable ein", "An ihre Stelle setzt das iPhone bei jeder Zahlung das Geschäft oder den Betrag."],
    locked: ["Erlaub es auch bei gesperrtem iPhone", "Tipp unten auf *ⓘ*, dann auf *Datenschutz*, und schalte dort den Schalter für den Sperrbildschirm ein."],
    run: ["Drück einmal auf *▶*", "Das iPhone fragt, ob es darf: *Immer erlauben*. Dann *Fertig* oder der Haken oben. Hier siehst du, dass es angekommen ist."],
    launch: ["Drück einmal auf *▶*", "Das iPhone fragt, ob es darf: *Erlauben*. Dann *Fertig* oder der Haken oben. Hier siehst du, dass es angekommen ist."],
    ready: ["Füge den fertigen Kurzbefehl hinzu", "Tipp auf der Seite, die sich öffnet, auf *Kurzbefehl laden* und dann auf *Kurzbefehl hinzufügen*."],
    switch: ["Schalte seine Automation ein", "Halte den neuen Kurzbefehl gedrückt und wähle *Bearbeiten*. Tipp dann auf den Pfeil in seinem ersten Block, und leg den Schalter um. Fragt das iPhone, ob es darf, erlaub es."],
    join: ["Drück darin einmal auf *▶*", "Das iPhone fragt, ob es darf, meist zweimal: jedes Mal *Erlauben*. Telegram öffnet sich, und dein iPhone ist verbunden."],
  },
  taps: {
    fields: [
      "Tipp rechts neben *shop* auf die leere Stelle.",
      "Tipp in der Zeile über der Tastatur auf *Kurzbefehleingabe*.",
      "Das Wort steht jetzt im Feld. Tipp dort darauf.",
      "Nimm *Händler* und schließ die Liste.",
      "Genauso mit *sum*, nur mit *Betrag*.",
    ],
    payment: [
      "Tipp rechts neben *shop* auf die leere Stelle.",
      "Tipp am Anfang der Zeile über der Tastatur auf *Variable auswählen*.",
      "Der ganze Kurzbefehl öffnet sich. Tipp direkt unter seinem obersten Block auf *Transaktion*.",
      "*Transaktion* steht jetzt im Feld. Tipp dort darauf.",
      "Nimm *Händler* und zieh die Liste nach unten.",
      "Genauso mit *sum*, nur mit *Betrag*.",
    ],
  },
  like: "So soll es aussehen:",
  add: "Kurzbefehl hinzufügen",
  byHand: "Manuell einrichten",
  given: "Fertigen Kurzbefehl für iOS 27 nehmen",
  copy: "Adresse kopieren",
  address: "Adresse",
  action: { get: "Inhalte abrufen von", method: "Methode", body: "Haupttext anfordern", shop: "Händler", sum: "Betrag" },
  there: {
    get: "Kurzbefehl laden", add: "Kurzbefehl hinzufügen",
    off: "", before: "", card: "Jede Karte", after: "", on: "", notify: "",
    edit: "Bearbeiten",
    allow: "Erlauben", always: "Immer erlauben",
    privacy: "Datenschutz", locked: "",
    automation: "Automation", start: "Neue Automation", wallet: "Wallet", now: "Sofort ausführen", next: "Weiter", make: "Kurzbefehl erstellen",
    fetch: "Inhalte von URL abrufen",
    field: "", text: "Text", variable: "Variable auswählen", input: "Kurzbefehleingabe", payment: "Transaktion",
  },

  waiting: "Warten auf dein iPhone",
  waitingNote: "Sobald es sich meldet, steht es hier.",
  works: "Dein iPhone hat sich gemeldet!",
  worksNote: "Jetzt bezahl damit etwas im Laden.",
  bare: "Es kam etwas an, aber ohne Geschäft und Betrag",
  bareNote: "Vergleich die Aktion mit dem Bild. Stimmt alles, versuch es mit einer echten Zahlung im Laden.",

  joinAsk: "Dieses iPhone verbinden?",
  joinNote: "Was du damit an der Kasse bezahlst, kommt dann von selbst in deine Liste. Sag nur Ja, wenn du gerade selbst im Kurzbefehl Non Bank auf ▶ gedrückt hast.",
  joinYes: "Verbinden",
  other: "Dieses iPhone gehört zu einem anderen Konto",
  otherNote: "Schalte Apple Pay dort aus und drück dann noch einmal auf ▶.",

  on: "Es läuft",
  last: "Zuletzt",
  tell: "Nachricht vom Bot",
  tellNote: "Nach jedem Kauf",
  again: "So richtest du es ein",
  againNote: "Auf einem anderen iPhone genauso",
  off: "Ausschalten",
  offTitle: "Apple Pay ausschalten?",
  offNote: "Neue Käufe kommen dann nicht mehr an. Was in deiner Liste steht, bleibt. Lösch auch die Automation in „Kurzbefehle“.",
  offYes: "Ausschalten",
  start: "Einrichten",

  card: "Neue Karte in *Wallet*? Hak sie auch in der Automation an: „Kurzbefehle“, *Automation*.",
  limits: [
    "Es kommt nichts an? In den Einstellungen des iPhones müssen unter *Apps*, *Wallet* die mobilen Daten an sein.",
    "Geschäft und Betrag laufen über unseren Server und werden dort gelöscht, sobald die App sie hat.",
  ],

  many: (n) => many(n, { one: "# neuer Kauf", other: "# neue Käufe" }),
  split: "Teilen",

  twice: "Derselbe Kauf?",
  twiceNote: "Einer kam vom iPhone, den anderen hast du selbst eingetragen. Ist es derselbe, bleibt deiner.",
  keepOne: "Ja, derselbe",
  keepBoth: "Nein, zwei",

  gone: "Diesen Kauf gibt es hier nicht mehr",
  goneNote: "Er wurde nach der Nachricht des Bots gelöscht.",
};

const unfinished: PartWords["unfinished"] = {
  title: "Nicht fertig",
  label: (what) => `Nicht fertig: ${what}`,
  heads: {
    own: "Diese Ausgabe ist noch nicht fertig",
    income: "Diese Einnahme ist noch nicht fertig",
    split: "Dieser Split ist noch nicht fertig",
    change: "Diese Änderung ist noch nicht fertig",
    payback: "Diese Rückzahlung ist noch nicht fertig",
  },
  note: "Die App wurde vor dem Speichern geschlossen. Alles, was du eingegeben hast, ist noch da.",
  go: "Weiter",
  drop: "Entwurf löschen",
  dropped: "Entwurf gelöscht",
  moved: "Dieser Split wurde inzwischen geändert. So sieht er jetzt aus.",
};

const access: PartWords["access"] = {
  title: "KI und API",
  halves: { label: "Wofür", ai: "KI", api: "API" },

  head: "Frag eine KI nach deinen Ausgaben",
  note: "Schick den Prompt an ChatGPT, Claude oder eine andere KI. Sie öffnet deinen privaten Link und liest die Ausgaben. Ändern kann sie nichts.",
  share: "Prompt teilen",
  copy: "Prompt kopieren",
  text: "Prompt",

  connect: "Einmal verbinden (MCP)",
  claude: {
    name: "Claude",
    note: "Danach in jedem Chat, ohne Prompt",
    title: "Claude verbinden",
    steps: [
      ["Öffne Claude", "Name und URL sind dort schon eingetragen."],
      ["Drück auf *Continue*, dann auf *Add*", "Fragt es nach der Anmeldung, wähl *No sign-in*. Steht am Ende *Connect* da, drück auch das."],
      ["Schalte Non Bank in einem Chat ein", "Tipp im Nachrichtenfeld auf *+*, öffne *Connectors* oder *Plugins* und schalte *Non Bank* ein. Dann frag los."],
    ],
    open: "Claude öffnen",
    copy: ["URL kopieren", "um den Connector von Hand anzulegen"],
    waits: ["Warten auf Claude", "Sobald es verbunden ist, erscheint hier ein Haken."],
    came: ["Claude ist verbunden!", "Schalte Non Bank in einem Chat ein und frag."],
    lost: "Claude schreibt, dass ihm die Werkzeuge dafür fehlen? Prüf Schritt 3 oder fang einen neuen Chat an.",
  },
  others: { name: "ChatGPT und andere", note: "Die URL zum Verbinden" },
  linked: (when) => `Verbunden: ${when}`,
  chatgpt: "ChatGPT lässt sich nur auf der Website verbinden und nicht in jedem Tarif: *Plugins* → *+* → *Add custom MCP server*.",

  scene: {
    kind: (category, month) => `${category} im ${month}?`,
    today: "Heute ausgegeben?",
    owe: "Wer schuldet mir was?",
    nobody: "Niemand",
  },

  request: (at) => `Hilf mir, meine Ausgaben zu verstehen. Ich führe sie in einer App namens Non Bank, und über die Links unten kann man sie lesen. Nur lesen: Ändern lässt sich dort nichts. Wenn Non Bank schon mit dir verbunden ist (MCP), lies sie darüber.

Alles in Kürze: ${at.all}
Ausgaben diesen Monat: ${at.month}
Ausgaben letzten Monat: ${at.last}
Ausgaben dieses Jahr: ${at.year}
Wer wem etwas schuldet: ${at.debts}

Öffne jetzt den ersten Link und die anderen, wenn du sie brauchst. Öffne sie genau so, wie sie hier stehen, ohne einen Buchstaben zu ändern. Minus heißt ausgegeben, Plus heißt eingenommen.

Wenn sich ein Link nicht öffnen lässt oder du gar keine Links öffnen kannst, sag es und denk dir nichts aus. Erklär mir dann, wie ich dir die Websuche erlaube oder diesen MCP-Server mit dir verbinde, eine Anmeldung braucht er nicht: ${at.connector}

Beginn mit ein paar Sätzen zu diesem Monat: wie viel ich ausgebe, wofür, und was auffällt. Dann warte auf meine Fragen.`,

  api: {
    head: "Deine Ausgaben in anderen Apps",
    note: "Nutz diese Links in deinen Integrationen: Sie liefern dieselben Zahlen wie Non Bank. Zum Kopieren antippen.",
    dots: "Die Punkte sind dein privater Schlüssel. Kopiert wird er vollständig.",
    any: {
      name: "Für jede App",
      today: "Summe von heute",
      says: (sum) => `„Heute ausgegeben: ${sum}“`,
      month: ["Ausgaben dieses Monats", "Summen nach Kategorie und die ganze Liste"],
      debts: ["Wer wem etwas schuldet", "Eine Zeile pro Person"],
      how: "Zum Beispiel in *Kurzbefehle* auf dem iPhone: Füg den Link in die Aktion *Inhalte von URL abrufen* ein. Die Antwort lässt sich anzeigen oder vorlesen.",
    },
    sheets: {
      name: "Google Tabellen",
      formula: ["Formel für eine leere Tabelle", "In eine Zelle einfügen: Alle Ausgaben erscheinen und bleiben aktuell"],
    },
    raw: { name: "CSV und JSON", table: "Alle Ausgaben", data: "Ausgaben dieses Monats" },
    narrow: {
      name: "Zeitraum und Filter",
      period: ["Zeitraum", "Um welche Tage es geht. Statt *last-month* kannst du schreiben:"],
      category: ["Filter nach Kategorie", "Nur die Ausgaben einer Kategorie. Schreib ihren Namen wie in der App."],
      search: ["Suche", "Nur Ausgaben, bei denen das Wort im Titel, in der Notiz, im Namen einer Person oder der Gruppe steht."],
      word: "kaffee",
      how: (both) => `Filter kommen ganz ans Ende eines Links mit Ausgaben oder ihrer Summe. Beide zusammen: *${both}*`,
    },
  },
  link: "Link",
  url: "URL",
  formula: "Formel",

  access: "Dein privater Link",
  about: "Er steckt in allem, was du hier kopierst. Wer ihn hat, kann deine Ausgaben lesen, mehr nicht.",
  closed: "Noch gibt es ihn nicht: Er entsteht, sobald du hier etwas kopierst. Wer ihn hat, kann deine Ausgaben lesen, mehr nicht.",
  seen: "Ansehen, was er zeigt",
  seenTitle: "Was dein Link zeigt",
  seenNote: "Das liest deine KI. Wenn sie keine Links öffnet, kopier den Text und füg ihn in den Chat ein.",
  whole: "Alles kopieren",
  all: "Ganzer Text",
  sending: "Deine Ausgaben sind unterwegs dorthin …",
  unsent: "Die neuesten Ausgaben sind noch nicht dort",
  unopened: "Noch von niemandem geöffnet",
  opened: (when) => `Zuletzt geöffnet: ${when}`,
  heard: "Deine Ausgaben wurden gerade gelesen",

  anew: "Neuer Link",
  anewNote: "Falls der alte in falsche Hände geriet",
  anewTitle: "Neuen Link machen?",
  anewText: "Der alte geht sofort nicht mehr. Deine KI und die anderen Apps brauchen dann den neuen.",
  anewYes: "Neuen machen",
  made: "Dein Link ist jetzt neu",
  off: "Link löschen",
  offTitle: "Link löschen?",
  offText: "Über ihn ist dann nichts mehr zu lesen, und die Kopie deiner Ausgaben wird von unserem Server gelöscht. Deine Ausgaben bleiben dir.",
  offYes: "Löschen",
  mind: [
    "Die Firma hinter einer KI sieht, was die KI gelesen hat.",
    "Solange es den Link gibt, liegt auf unserem Server eine verschlossene Kopie deiner Ausgaben. Den einzigen Schlüssel dazu enthält der Link selbst.",
  ],
};

const claims: PartWords["claims"] = {
  hand: { one: (name) => `${name} kreuzt selbst an`, friends: "Freunde kreuzen selbst an", rest: "Die anderen kreuzen selbst an" },
  mark: {
    done: (n) => `Fertig, ${n} angekreuzt`,
    none: "Nichts davon ist meins",
    saved: "Deine Posten sind angekreuzt",
    counted: "Alle haben angekreuzt: Der Split ist berechnet",
    late: "Dieser Beleg ist schon aufgeteilt",
  },
  card: {
    you: "Kreuz an, was vom Beleg deins war. Alle anderen haben das schon getan, der Split wird also gleich berechnet.",
    youAnd: (names) => `Kreuz an, was vom Beleg deins war. Noch offen: ${names}.`,
    them: (names) => `Noch nicht angekreuzt: ${names}. Bis dahin schuldet niemand etwas.`,
    loose: (n) => many(n, {
      one: "Alle haben angekreuzt, aber # Posten gehört noch niemandem. Verteil ihn, dann ist der Split fertig.",
      other: "Alle haben angekreuzt, aber # Posten gehören noch niemandem. Verteil sie, dann ist der Split fertig.",
    }),
    unclear: "Alle haben angekreuzt, aber die Anteile gehen nicht auf. Teil den Beleg von Hand auf.",
    mark: "Meine Posten ankreuzen",
    again: "Meine Auswahl ändern",
    finish: "Von Hand aufteilen",
    rest: "Den Rest verteilen",
  },
  code: {
    show: "QR-Code zeigen",
    label: "QR-Code",
    title: "Zeig den Code deinen Freunden",
    note: "Sie halten die Handykamera darauf und kreuzen ihre Posten an. Telegram braucht es dafür nicht.",
  },
};

const stickers: PartWords["stickers"] = {
  title: "Deine Katze als Sticker",
  note: (n) => `${n} Sticker rund ums Geld unter Freunden, jeder mit deiner eigenen Katze.`,
  add: "Zu Telegram hinzufügen",
  making: "Dein Set wird erstellt …",
  busy: "Dein Set ist noch in Arbeit. Versuch es in ein paar Sekunden noch einmal.",
};

export const language: Language = { words: de, parts: { wallets, more, people, exchange, pay, unfinished, access, claims, stickers }, kinds: KINDS };
