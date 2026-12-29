// What the pages on the web say in German: the same keys as the English in
// webwords.ts. Names are never declined and nobody's gender is guessed, as
// in the bot's words (packages/server/src/words.de.ts).

import { counted } from "./webcount.ts";
import type { WebWords } from "./webwords.ts";

const deParts = counted("de", { one: "Teil", other: "Teile" });
const deOfParts = counted("de", { one: "Teil", other: "Teilen" });
const deLines = counted("de", { one: "Zeile", other: "Zeilen" });
const deEarlier = counted("de", { one: "früherer Eintrag", other: "frühere Einträge" });

export const de: WebWords = {
  lang: "de",
  locale: "de",
  dates: "de",
  someone: "Jemand",
  untitled: "Split",

  from: (name) => `${name} teilt diesen Split mit dir`,
  description: (name) => `${name} teilt das in Non Bank mit dir. Öffne den Link, um deinen Anteil zu sehen.`,
  who: "Wer bist du?",
  whoNote: "Wähle deinen Namen, um deinen Anteil zu sehen.",
  share: (name) => `${name}, dein Anteil`,
  notYou: "Nicht du?",
  sharedBy: (people) => `geteilt durch ${people}`,
  part: (mine, whole) => `${mine} von ${whole} ${deOfParts(whole)}`,
  parts: (count) => `${count} ${deParts(count)}`,
  percent: (value) => `${String(value).replace(".", ",")}\u00a0%`,
  charge: { fee: "Service", tip: "Trinkgeld", discount: "Rabatt", markup: "Aufschlag" },
  owe: (name, sum) => `Du schuldest ${name} ${sum}`,
  iPaid: () => "Ich habe gezahlt",
  where: (name) => `Zahlungsdaten von ${name}`,
  notYet: "Noch nicht",
  ask: (name, sum) => `Hast du ${sum} an ${name} gezahlt? ${name} bekommt eine Nachricht und kann es rückgängig machen, wenn das Geld nicht angekommen ist.`,
  yes: (sum) => `Ja, ${sum} gezahlt`,
  paid: (name, sum) => `Als gezahlt markiert: ${sum} an ${name}`,
  paidNote: (name) => `${name} kann es rückgängig machen, wenn das Geld nicht angekommen ist.`,
  more: (sum) => `Seit der Änderung am Split sind noch ${sum} offen.`,
  cancelled: (name) => `${name} sagt: Diese Zahlung ist nicht angekommen`,
  noMore: (name) => `Klär das direkt mit ${name}: Nur ${name} kann es jetzt noch als gezahlt markieren.`,
  settled: (name) => `Nichts zu zahlen: Du und ${name} seid quitt`,
  getBack: (name, sum) => `${name} schuldet dir ${sum}`,
  even: "In diesem Split bist du quitt",
  shares: "Anteile",
  paidUp: (sum) => `${sum} bezahlt`,
  owes: (name) => `schuldet ${name}`,
  paidTo: (name) => `an ${name} gezahlt`,
  evenWith: (name) => `quitt mit ${name}`,
  receipt: (lines) => `Beleg · ${lines} ${deLines(lines)}`,
  bought: "Datum auf dem Beleg",
  telegram: "Hast du Telegram?",
  telegramNote: "Öffne diesen Split in Non Bank: Dort bleibt er bei deinen anderen Splits, und du kannst eigene Rechnungen teilen.",
  openTelegram: "In Telegram öffnen",
  tagline: "Non Bank · Rechnungen mit Freunden teilen",
  privacy: "Datenschutz",
  gone: "Dieser Link funktioniert nicht mehr",
  goneNote: "Vielleicht ist er zu alt, oder der Split wurde gelöscht. Lass dir einen neuen schicken.",
  busy: "Zu viele Anfragen",
  busyNote: "Versuch es in einer Minute noch mal.",
  broken: "Etwas ist schiefgelaufen",
  brokenNote: "Versuch es in einer Minute noch mal.",

  debts: {
    title: (from) => `Du und ${from}`,
    hello: (name, from) => `Hallo ${name}! Hier ist alles, was du und ${from} geteilt habt.`,
    description: (from) => `${from} hält in Non Bank fest, was ihr teilt. Öffne den Link, um zu sehen, wie es steht.`,
    all: (from) => `Alles, was du und ${from} teilt`,
    payAll: "Zusammen mit dem Rest zahlen",
    owe: (from) => `Du schuldest ${from}`,
    owed: (from) => `${from} schuldet dir`,
    even: (from) => `Du und ${from} seid quitt`,
    iPaid: () => "Ich habe gezahlt",
    where: (from) => `Zahlungsdaten von ${from}`,
    cancelled: (from, sum) => `${from} sagt: Deine Zahlung von ${sum} ist nicht angekommen`,
    shared: "Was ihr geteilt habt",
    nothing: "Noch nichts. Was ihr teilt, erscheint hier.",
    payback: "Rückzahlung",
    split: "Split",
    rowOwe: "du schuldest",
    rowOwed: "du bekommst",
    rowEven: "quitt",
    youPaid: "du hast gezahlt",
    theyPaid: (from) => `${from} hat gezahlt`,
    earlier: (n) => `Und ${n} ${deEarlier(n)}.`,
    telegramNote: "Öffne das in Non Bank: Dort bleibt es bei deinen anderen Splits, und du kannst eigene Rechnungen teilen.",
    joined: (name) => `${name} ist jetzt bei Telegram`,
    joinedNote: (from) => `Alles, was du mit ${from} teilst, findest du dort in Non Bank.`,
  },

  phone: {
    paid: "Diese Zahlung ist jetzt in Non Bank.",
    trial: "Es klappt. Bezahl jetzt etwas im Laden und halte dafür das iPhone ans Terminal: Die Ausgabe kommt in Non Bank von selbst dazu.",
    bare: "Bei Non Bank kam eine Nachricht ohne Geschäft und Betrag an. Die Methode muss POST sein und der Haupttext JSON, mit zwei Textfeldern: shop und sum. Stimmt alles, versuch es mit einer echten Zahlung im Laden.",
    unknown: "Diese Adresse gilt nicht mehr. Kopiere die neue in Non Bank: Einstellungen → Apple Pay.",
    often: "Zu viele Zahlungen auf einmal. Versuch es in ein paar Minuten noch einmal.",
    broken: "Da ist etwas schiefgelaufen. Versuch es in einer Minute noch einmal.",
  },
};
