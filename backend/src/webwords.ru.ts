// What the pages on the web say in Russian: the same keys as the English in
// webwords.ts. Names are never declined and nobody's gender is guessed, as
// in the bot's words (packages/server/src/words.ru.ts).

import { counted } from "./webcount.ts";
import type { WebWords } from "./webwords.ts";

const ruParts = counted("ru", { one: "доля", few: "доли", many: "долей", other: "доли" });
const ruOfParts = counted("ru", { one: "доли", other: "долей" });
const ruLines = counted("ru", { one: "строка", few: "строки", many: "строк", other: "строки" });
const ruEarlier = counted("ru", { one: "более ранний", other: "более ранних" });

export const ru: WebWords = {
  lang: "ru",
  locale: "ru",
  dates: "ru",
  someone: "Кто-то",
  untitled: "Сплит",

  from: (name) => `${name} делит это с вами`,
  description: (name) => `${name} делит это с вами в Non Bank. Откройте, чтобы увидеть свою долю.`,
  who: "Кто вы?",
  whoNote: "Выберите своё имя, чтобы увидеть свою долю.",
  share: (name) => `${name}, ваша доля`,
  notYou: "Это не вы?",
  sharedBy: (people) => `поделено на ${people}`,
  part: (mine, whole) => `${mine} из ${whole} ${ruOfParts(whole)}`,
  parts: (count) => `${count} ${ruParts(count)}`,
  percent: (value) => `${String(value).replace(".", ",")} %`,
  charge: { fee: "Сервис", tip: "Чаевые", discount: "Скидка", markup: "Наценка" },
  owe: (name, sum) => `${name} ждёт от вас ${sum}`,
  iPaid: () => "Оплачено",
  where: (name) => `Реквизиты: ${name}`,
  notYet: "Ещё нет",
  ask: (name, sum) => `Отметить ${sum} как оплаченные? ${name} получит сообщение и сможет отменить отметку, если деньги не пришли.`,
  yes: (sum) => `Да, оплачено ${sum}`,
  paid: (name, sum) => `${name} видит вашу оплату: ${sum}`,
  paidNote: (name) => `${name} сможет отменить отметку, если деньги не пришли.`,
  more: (sum) => `Ещё ${sum} к оплате: сплит изменился.`,
  cancelled: (name) => `${name} сообщает: этот платёж не пришёл`,
  noMore: (name) => `Договоритесь напрямую: отметить оплату теперь может только ${name}.`,
  settled: (name) => `Платить нечего: вы и ${name} в расчёте`,
  getBack: (name, sum) => `${name} вернёт вам ${sum}`,
  even: "В этом сплите вы в расчёте",
  shares: "Доли",
  paidUp: (sum) => `внесено ${sum}`,
  owes: (name) => `долг: ${name}`,
  paidTo: (name) => `оплачено: ${name}`,
  evenWith: (name) => `в расчёте: ${name}`,
  receipt: (lines) => `Чек · ${lines} ${ruLines(lines)}`,
  bought: "Дата на чеке",
  telegram: "Есть Telegram?",
  telegramNote: "Откройте этот сплит в Non Bank: он будет рядом с другими вашими сплитами, а вы сможете делить и свои счета.",
  openTelegram: "Открыть в Telegram",
  tagline: "Non Bank · делите счета с друзьями",
  privacy: "Конфиденциальность",
  gone: "Эта ссылка больше не работает",
  goneNote: "Возможно, она устарела или сплит удалён. Попросите новую у того, кто её прислал.",
  busy: "Слишком много запросов",
  busyNote: "Попробуйте через минуту.",
  broken: "Что-то пошло не так",
  brokenNote: "Попробуйте через минуту.",

  debts: {
    title: (from) => `Вы и ${from}`,
    hello: (name, from) => `Привет, ${name}! Здесь все ваши общие сплиты: вы и ${from}.`,
    description: (from) => `${from} ведёт в Non Bank учёт ваших общих трат. Откройте, чтобы увидеть, кто кому должен.`,
    all: (from) => `Всё общее: вы и ${from}`,
    payAll: "Оплатить вместе с остальным",
    owe: (from) => `${from} ждёт от вас`,
    owed: (from) => `${from} вернёт вам`,
    even: (from) => `Вы и ${from} в расчёте`,
    iPaid: () => "Оплачено",
    where: (from) => `Реквизиты: ${from}`,
    cancelled: (from, sum) => `${from} сообщает: ваш платёж ${sum} не пришёл`,
    shared: "Общие сплиты",
    nothing: "Пока пусто. Здесь будет то, что вы делите.",
    payback: "Возврат",
    split: "Сплит",
    rowOwe: "вы должны",
    rowOwed: "вам должны",
    rowEven: "в расчёте",
    youPaid: "вы вернули",
    theyPaid: () => "вам вернули",
    earlier: (n) => `И ещё ${n} ${ruEarlier(n)}.`,
    telegramNote: "Откройте это в Non Bank: всё будет рядом с другими вашими сплитами, а вы сможете делить и свои счета.",
    joined: (name) => `${name} теперь в Telegram`,
    joinedNote: (from) => `Всё общее (вы и ${from}) теперь там, в Non Bank.`,
  },

  phone: {
    paid: "Эта оплата уже в Non Bank.",
    trial: "Всё работает. Теперь оплатите что-нибудь на кассе, приложив iPhone к терминалу: трата добавится в Non Bank сама.",
    bare: "Non Bank получил сообщение без магазина и суммы. Метод должен быть POST, тело запроса — JSON с двумя текстовыми полями: shop и sum. Если всё так и есть, проверьте настоящей оплатой на кассе.",
    unknown: "Этот адрес больше не работает. Скопируйте новый в Non Bank: Настройки → Apple Pay.",
    often: "Слишком много оплат подряд. Попробуйте через несколько минут.",
    broken: "Что-то пошло не так. Попробуйте через минуту.",
  },
};
