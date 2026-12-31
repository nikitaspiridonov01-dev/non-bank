// Русский. The same shape as en.ts, which the compiler holds it to.
//
// Two things English doesn't have to mind decide how much of this is put.
// A friend's name can't be declined, and nobody knows whether a friend is
// a he or a she: so a name always stands as it is written, as the subject
// or after a colon, and what is said of a named person is said in a tense
// that has no gender ("Мила вернёт", never "Мила должна"). The user is
// "вы", which has none either.

import { type Family, networksOf } from "@nonbank/core/chains";
import type { Strings } from "./en.ts";
import type { Language } from "./index.ts";
import { KINDS } from "./kinds.ru.ts";
import type { PartWords } from "./parts.ts";
import { joined, plurals } from "./plurals.ts";

const many = plurals("ru");

/** The user where a name could stand: what `nameOf` gives for them (`you` below). */
const YOU = "Вы";
/** The user as the one something is done for (`toYou` below). */
const TO_YOU = "вас";
const isYou = (who: string) => who === YOU;

/** A day in the middle of a sentence: "Завтра" → "завтра". */
const inside = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const splits = (n: number) => many(n, { one: "# сплит", few: "# сплита", many: "# сплитов", other: "# сплита" });
const expensesOf = (n: number) => many(n, { one: "# трата", few: "# траты", many: "# трат", other: "# траты" });
const itemsOf = (n: number) => many(n, { one: "# позиция", few: "# позиции", many: "# позиций", other: "# позиции" });
const friendsOf = (n: number) => many(n, { one: "# друг", few: "# друга", many: "# друзей", other: "# друга" });
const peopleOf = (n: number) => many(n, { one: "# человек", few: "# человека", many: "# человек", other: "# человека" });
const paying = (n: number) => many(n, { one: "Платит # человек", few: "Платят # человека", many: "Платят # человек", other: "Платят # человека" });
/** The share each person has of a line or of an expense: "доля" and not "часть", which sounds like paying in instalments. */
const partsOf = (n: number) => many(n, { one: "# доля", few: "# доли", many: "# долей", other: "# доли" });
const membersOf = (n: number) => many(n, { one: "# участник", few: "# участника", many: "# участников", other: "# участника" });
const ownerless = (n: number) => many(n, { one: "# позиция пока ничья", few: "# позиции пока ничьи", many: "# позиций пока ничьи", other: "# позиции пока ничьи" });

/** "Every Monday": the day of the week decides the word before it. */
const WEEKLY: Readonly<Record<string, string>> = {
  понедельник: "Каждый понедельник", вторник: "Каждый вторник", среда: "Каждую среду", четверг: "Каждый четверг",
  пятница: "Каждую пятницу", суббота: "Каждую субботу", воскресенье: "Каждое воскресенье",
};

const CATEGORIES = {
  groceries: "Продукты", food: "Еда", transport: "Транспорт", rent: "Аренда", utilities: "Коммуналка", subscription: "Подписки",
  entertainment: "Развлечения", hotel: "Отели", fashion: "Одежда", healthcare: "Здоровье", electronics: "Техника", maintenance: "Ремонт",
  education: "Учёба", family: "Семья", pet: "Питомцы", gift: "Подарки", salary: "Зарплата", investments: "Инвестиции", general: "Другое",
};

/**
 * "My groceries": what an expense is called until it has a name. "My" has
 * to agree with the word after it, so each of the app's own categories has
 * its phrase here; a category the user made goes by its name alone.
 */
const MINE: Readonly<Record<string, string>> = {
  [CATEGORIES.groceries]: "Мои продукты", [CATEGORIES.food]: "Моя еда", [CATEGORIES.transport]: "Мой транспорт", [CATEGORIES.rent]: "Моя аренда",
  [CATEGORIES.utilities]: "Моя коммуналка", [CATEGORIES.subscription]: "Мои подписки", [CATEGORIES.entertainment]: "Мои развлечения",
  [CATEGORIES.hotel]: "Мои отели", [CATEGORIES.fashion]: "Моя одежда", [CATEGORIES.healthcare]: "Моё здоровье", [CATEGORIES.electronics]: "Моя техника",
  [CATEGORIES.maintenance]: "Мой ремонт", [CATEGORIES.education]: "Моя учёба", [CATEGORIES.family]: "Моя семья", [CATEGORIES.pet]: "Мои питомцы",
  [CATEGORIES.gift]: "Мои подарки", [CATEGORIES.salary]: "Моя зарплата", [CATEGORIES.investments]: "Мои инвестиции",
};

const ru: Strings = {
  locale: "ru",
  weekdays: "short",
  appName: "Non Bank",
  you: YOU,
  toYou: TO_YOU,
  someone: "Кто-то",
  done: "Готово",
  cancel: "Отмена",
  save: "Сохранить",
  undo: "Отменить",
  close: "Закрыть",
  back: "Назад",
  next: "Далее",
  add: "Добавить",
  edit: "Изменить",
  remove: "Убрать",
  delete: "Удалить",
  erase: "Стереть",
  calc: {
    operators: { "+": "Плюс", "-": "Минус", "*": "Умножить", "/": "Разделить" },
    asPercent: (sum) => `${sum}?`,
    equals: "Равно",
  },
  tryAgain: "Повторить",
  later: {
    title: "Нет связи",
    note: "Экран не загрузился. Попробуйте ещё раз или закройте приложение и откройте снова.",
  },
  today: "Сегодня",
  yesterday: "Вчера",
  tomorrow: "Завтра",
  nothingFound: "Ничего не найдено",
  copied: (what) => `Скопировано: ${what}`,
  repeats: "Повторяется",
  byPhone: "Оплачено через Apple Pay",
  howMuch: "Сколько?",
  unsent: {
    mark: "Ещё не отправлено",
    refusedMark: "Не удалось отправить",
    waiting: "Сохранено на этом телефоне. Уйдёт на сервер само, когда появится связь.",
    refused: "Сервер это не принял. Измените и сохраните ещё раз или удалите.",
    failing: "Сервер несколько раз не ответил. Сплит останется на этом телефоне, пока он не ответит.",
    tryNow: "Отправить сейчас",
    sent: "Отправлено",
  },
  notCounted: (codes) => `${codes}: не учтено, нет рыночного курса`,
  time: {
    units: { days: "Дни", weeks: "Недели", months: "Месяцы" },
    count: {
      days: (n) => many(n, { one: "# день", few: "# дня", many: "# дней", other: "# дня" }),
      weeks: (n) => many(n, { one: "# неделя", few: "# недели", many: "# недель", other: "# недели" }),
      months: (n) => many(n, { one: "# месяц", few: "# месяца", many: "# месяцев", other: "# месяца" }),
    },
  },
  people: peopleOf,

  create: { title: "Добавить" },

  home: {
    getBack: "Вам вернут",
    owe: "Вы должны",
    square: "Все в расчёте",
    hello: (name) => `Привет, ${name}!`,
    nothingYet: "Долгов пока нет",
    squareNote: "Никто никому не должен. Можно выдохнуть.",
    friends: "Друзья",
    allFriends: "Все друзья",
    groups: "Группы",
    restOfFriends: (debts, settled) =>
      [debts > 0 ? many(debts, { one: "ещё # долг", few: "ещё # долга", many: "ещё # долгов", other: "ещё # долга" }) : "", settled > 0 ? `${settled} в расчёте` : ""].filter(Boolean).join(" · "),
    findFriend: "Найти друга",
    owesYou: "вернёт вам",
    youOwe: "вы должны",
    owedToYou: "вам должны",
    more: (n) => `ещё ${friendsOf(n)}`,
    settled: "в расчёте",
    offline: "Нет связи. Показано то, что помнит это устройство.",
    offlineKept: (n) => many(n, {
      one: "Нет связи. # сплит сохранён на этом телефоне и уйдёт позже.",
      few: "Нет связи. # сплита сохранены на этом телефоне и уйдут позже.",
      many: "Нет связи. # сплитов сохранено на этом телефоне, они уйдут позже.",
      other: "Нет связи. # сплита сохранены на этом телефоне и уйдут позже.",
    }),
    sending: (n) => many(n, { one: "# сплит отправляется на сервер.", few: "# сплита отправляются на сервер.", many: "# сплитов отправляются на сервер.", other: "# сплита отправляются на сервер." }),
    refused: (n) => many(n, {
      one: "# сплит не удалось отправить. Откройте его, чтобы решить, что делать.",
      few: "# сплита не удалось отправить. Откройте их, чтобы решить, что делать.",
      many: "# сплитов не удалось отправить. Откройте их, чтобы решить, что делать.",
      other: "# сплита не удалось отправить. Откройте их, чтобы решить, что делать.",
    }),
    notLoaded: "Не удалось загрузить сплиты",
    pet: "Погладить котика",
    began: "Всё началось",
  },

  welcome: {
    question: "Кто кому должен?",
    friend: "Друг",
    tag: "Попробуйте",
    story: (amount) => `Друг должен вам ${amount} за пиццу и только что их вернул.`,
    slide: "Сдвиньте монету",
    hide: "Скрыть пример",
    done: "В расчёте!",
    doneNote: "Вот и всё. Настоящие долги закрываются так же.",
    start: "С чего начать",
    scan: ["Сканировать чек", "Сфотографируйте и отметьте, кто что брал"],
    split: ["Разделить счёт", "Поровну, по суммам или в процентах"],
    own: ["Вести свои траты", "Только для вас: хранится в вашем Telegram"],
    tip: "Фото чека можно отправить и в чат с ботом: оно откроется здесь, готовое к делению.",
  },

  split: {
    paid: (who) => (isYou(who) ? "Вы платите" : `Платит ${who}`),
    paidWord: "внесено",
    to: "вернёт",
    gone: "Этого сплита больше нет",
    goneNote: "Его удалили, или вас из него убрали.",
    deleteAsk: "Удалить этот сплит?",
    showAll: "Показать все",
    severalPaid: paying,
    youLent: "вам должны",
    youBorrowed: "вы должны",
    lent: (sum) => `вам должны ${sum}`,
    owe: (sum) => `вы должны ${sum}`,
    even: "без долга",
    notYours: "без вас",
    paidBack: (from, to) => (isYou(from) ? `Вы вернули долг: ${to}` : isYou(to) ? `Вам вернули долг: ${from}` : `Возврат долга: ${from} → ${to}`),
    paidFor: (from, to) => (isYou(to) ? `${from} платит, вы вернёте` : `${isYou(from) ? "Вы платите" : `${from} платит`}, ${to} вернёт`),
    paidForWord: "платит за",
    payback: "Возврат долга",
    shares: "Кто сколько должен",
    stand: {
      lent: (sum) => `Вам должны ${sum}`,
      borrowed: (sum) => `Вы должны ${sum}`,
      even: "Здесь вы ничего не должны",
      none: "Вы в этом сплите не участвуете",
    },
    mode: {
      equal: (n) => (n === 2 ? "Пополам" : `Поровну · ${membersOf(n)}`),
      amounts: (n) => `По суммам · ${membersOf(n)}`,
      items: (n) => `По позициям чека · ${membersOf(n)}`,
      percent: (n) => `В процентах · ${membersOf(n)}`,
      parts: (n) => `По долям · ${membersOf(n)}`,
      time: (n) => `По времени · ${membersOf(n)}`,
      one: (who) => `Вся сумма на одном: ${who}`,
      mine: "Вся сумма на вас",
    },
    partOf: (percent) => `${percent} счёта`,
    partsOf: (parts, all) => `${partsOf(parts)} из ${all}`,
    timeOf: (count, whole) => `${count} из ${whole}`,
    allTime: (count) => `все ${count}`,
    share: "Доля",
    part: {
      owes: (whom, sum) => `${whom} ждёт ${sum}`,
      owesYou: (sum) => `Вернёт вам ${sum}`,
      youOwe: (whom, sum) => `${whom} ждёт от вас ${sum}`,
      theyOweYou: (who, sum) => `${who} вернёт вам ${sum}`,
      theyOwe: (who, whom, sum) => `${who} вернёт ${sum}, получит ${whom}`,
      back: (sum) => `Получит назад ${sum}`,
      youBack: (sum) => `Вам вернут ${sum}`,
      even: "Без долга",
      paid: (sum) => `внесено ${sum}`,
    },
    receipt: "Чек",
    wholeReceipt: (n) => many(n, { one: "Весь чек, # строка", few: "Весь чек, # строки", many: "Весь чек, # строк", other: "Весь чек, # строки" }),
    moreLines: (n) => many(n, { one: "ещё # строка", few: "ещё # строки", many: "ещё # строк", other: "ещё # строки" }),
    history: "История",
    service: { fee: "Сервис", tip: "Чаевые", discount: "Скидка", markup: "Наценка" },
    line: {
      sharedBy: (people) => `поделено на ${people}`,
      part: (mine, whole) => `${mine} из ${many(whole, { one: "# доли", few: "# долей", many: "# долей", other: "# доли" })}`,
      way: {
        equal: (people) => `Поровну · ${membersOf(people)}`,
        parts: "По долям",
        percent: "В процентах",
        items: "Пропорционально позициям каждого",
      },
      open: (line) => `Как разделили: ${line}`,
      byItems: "Пропорционально позициям",
      equally: (who) => `${who}, поровну`,
      everyone: "Все, поровну",
      only: (who) => `Только ${who}`,
      nobody: "Пока никто",
    },
    send: "Отправить друзьям",
    sendText: (title) => `Сплит «${title}» в Non Bank. Откройте, чтобы увидеть свою долю.`,
    waiting: (names) => `Пока не видят это: ${names}`,
    sendIn: "Отправить в Telegram",
    webLink: "Нет Telegram?",
    linkCopied: "Ссылка скопирована. Открывается в любом браузере.",
    deleted: "Сплит удалён",
    deleteFor: "Он исчезнет у всех участников.",
    cancelPayback: "Этого не было",
    cancelAsk: "Отменить этот возврат?",
    cancelNote: "Долг станет таким, как был, — у вас обоих.",
    cancelYes: "Отменить возврат",
    cancelNo: "Оставить",
    created: (who) => (isYou(who) ? "Вы добавили" : `${who}: добавлено`),
    changed: (who) => (isYou(who) ? "Вы изменили" : `${who}: изменено`),
    removed: (who) => (isYou(who) ? "Вы удалили" : `${who}: удалено`),
    restored: (who) => (isYou(who) ? "Вы восстановили" : `${who}: восстановлено`),
    change: {
      title: (before, after) => `Название: ${before} → ${after}`,
      total: (before, after) => `Сумма: ${before} → ${after}`,
      amount: (before, after) => `Сумма: ${before} → ${after}`,
      currency: (before, after) => `Валюта: ${before} → ${after}`,
      payer: (before, after) => `Платит: ${before} → ${after}`,
      date: (before, after) => `Дата: ${before} → ${after}`,
      owed: (who, before, after) => `${who}: ${before} → ${after}`,
      paid: (who, before, after) => `${who}, внесено: ${before} → ${after}`,
      joined: (who) => `Новый участник: ${who}`,
      left: (who) => `Больше не участвует: ${who}`,
      lines: "Кто что брал",
      weights: { percent: "Теперь делим в процентах", parts: "Теперь делим по долям", time: "Теперь делим по времени", amounts: "Теперь делим по суммам" },
      web: "На веб-странице, без Telegram",
      other: "Детали",
    },
    conflict: "Кто-то только что изменил этот сплит. Посмотрите и попробуйте ещё раз.",
  },

  compose: {
    new: "Новый сплит",
    expense: "Трата",
    income: "Доход",
    titleHint: "Что это было?",
    titleEdit: "Название и заметка",
    noteHint: "Заметка, если нужна",
    before: "Так уже называли",
    who: "Кто участвует",
    scan: "Сканировать чек",
    addOwn: "Добавить как личную трату",
    addIncome: "Добавить как доход",
    split: (amount) => `Разделить ${amount}`,
    fromReceipt: "Сумма взята из чека",
    editItems: (n) => `${itemsOf(n)} · изменить`,
    category: "Что это за трата?",
    guessing: "Подбираем категорию…",
    guessed: "выбрана по названию",
    keys: "Назад к цифрам",
    paidFor: (who, whom) => (whom === TO_YOU ? `${who} платит, вы вернёте` : `${isYou(who) ? "Вы платите" : `${who} платит`}, ${whom} вернёт`),
    slides: {
      in: { name: "Доход", line: "Деньги, которые пришли" },
      own: { name: "Личная трата", line: "Запишите трату или смахните, чтобы разделить" },
      equal: { name: "Разделить поровну", line: "Выберите, кто участвует" },
      items: { name: "Разделить по позициям чека", line: "Выберите, кто что брал" },
      amounts: { name: "Разделить не поровну", line: "Выберите, кто участвует" },
      for: { name: "Заплатить за другого", line: "Выберите, кто платит и за кого" },
    },
    again: { equal: "Подтвердите, кто участвует", items: "Подтвердите, кто что брал", amounts: "Подтвердите доли", for: "Подтвердите, кто платит и за кого" },
    itemsScan: "Сначала отсканируйте чек",
    ways: {
      equal: (paid, people) => `${paid}, делим ${people === 2 ? "пополам" : `поровну на ${people}`}`,
      amounts: (paid, people) => `${paid}, делим по суммам на ${people}`,
      percent: (paid, people) => `${paid}, делим в процентах на ${people}`,
      parts: (paid, people) => `${paid}, делим по долям на ${people}`,
      time: (paid, people) => `${paid}, делим по времени на ${people}`,
      items: (paid, people) => `${paid}, делим по чеку на ${people}`,
    },
    saveAs: {
      in: "Сохранить как доход", own: "Сохранить как личную трату", equal: "Сохранить поровну", items: "Сохранить по чеку",
      amounts: "Сохранить не поровну", for: "Сохранить как оплату за другого",
    },
    problems: {
      people: "Выберите, кто участвует",
      unassigned: ownerless,
      owedUnset: "Укажите долю каждого",
      owed: (total) => `Сумма долей не равна ${total}`,
      paid: (total) => `Сумма оплат не равна ${total}`,
    },
    leave: "Выйти без сохранения?",
    leaveNote: "Введённое пропадёт.",
    leaveYes: "Выйти",
    leaveNo: "Продолжить",
    mine: "Оставить как личную трату?",
    mineNote: "Сплит исчезнет у всех остальных участников.",
    mineYes: "Сделать личной",
  },

  flow: {
    recent: "Недавно вместе",
    step: (n, of) => `Шаг ${n} из ${of}`,
    next: "Продолжить",
    confirm: "Подтвердить",
    people: {
      title: "С кем делим",
      note: {
        equal: "По числу людей считаем, кто сколько должен.",
        items: "Потом отметите, кто что брал.",
        amounts: "Потом укажете, какая у кого доля.",
      },
      add: "Новый друг",
      newName: "Имя друга",
      all: "Выбрать всех",
      none: "Снять выбор",
      notHere: "ещё не здесь",
      hint: "Другу для этого не нужен Telegram: он откроет вашу ссылку, выберет своё имя и увидит свою долю.",
      selected: (n) => `Выбрано: ${n}`,
    },
    shares: { title: "Какая у кого доля?" },
    units: { label: "Как заданы доли", amounts: "Суммы", percent: "Проценты", parts: "Доли", time: "Время" },
    time: {
      whole: "Весь срок",
      in: "Считаем в",
      same: "Весь срок. Меньше — впишите.",
      back: "Вернуть весь срок",
      one: {
        days: (amount, exact) => (exact ? `1 день — ${amount} с каждого` : `1 день ≈ ${amount} с каждого`),
        weeks: (amount, exact) => (exact ? `1 неделя — ${amount} с каждого` : `1 неделя ≈ ${amount} с каждого`),
        months: (amount, exact) => (exact ? `1 месяц — ${amount} с каждого` : `1 месяц ≈ ${amount} с каждого`),
      },
      none: "Укажите, сколько это длилось",
    },
    parts: {
      count: partsOf,
      one: (amount, exact) => (exact ? `1 доля — ${amount}` : `1 доля ≈ ${amount}`),
      none: "Дайте кому-нибудь долю",
      more: "На долю больше",
      fewer: "На долю меньше",
    },
    paid: { title: "Кто сколько заплатил?", label: "Кто сколько внёс", evenly: "Поровну" },
    amounts: {
      upTo: (total) => `Введите до ${total}`,
      left: (amount) => `осталось ${amount}`,
      over: (amount) => `лишние ${amount}`,
      even: "Сходится",
      reset: "Сбросить всё",
      exceeds: "Больше, чем трата",
      exceedsNote: (over, from, to) => `Это на ${over} больше потраченного. Изменить итог с ${from} на ${to}?`,
      exceedsYes: (total) => `Итог: ${total}`,
      exceedsNo: "Вернуться и исправить",
    },
    items: {
      which: (who) => `${who}: какие позиции?`,
      whichYou: "Что брали вы?",
      note: "Отметьте всё, что относится к этому человеку, включая общее.",
      noteYou: "Отметьте всё, что брали вы, включая общее.",
      count: (n, of) => `Выбрано ${n} из ${of}`,
      all: "Выбрать все",
      none: "Снять выбор",
      skip: "Пропустить",
      orphans: ownerless,
      share: (line) => `Как делится: ${line}`,
      byParts: "по долям",
      byPercent: "в процентах",
    },
    line: {
      note: "Кто делит и как.",
      label: "Делится",
      items: "По позициям",
      even: "Поровну",
      itemsNote: "Делится между всеми пропорционально их позициям.",
      nobody: "Отметьте, кто делит",
      done: "Готово",
    },
    review: {
      title: "Проверьте сплит",
      note: "Нажмите на человека, чтобы увидеть, из чего сложилась доля.",
      items: itemsOf,
      receipt: "Весь чек",
      receiptNote: (n) => many(n, { one: "# строка и кто её брал", few: "# строки и кто что брал", many: "# строк и кто что брал", other: "# строки и кто что брал" }),
    },
    payer: {
      title: "Кто платил",
      note: "Выберите, кто оплатил счёт.",
      more: "Другой человек или несколько",
    },
    payers: {
      title: "Кто вносил деньги",
      note: "Отметьте всех, кто платил. Они должны меньше: часть уже покрыта.",
    },
    for: {
      payer: "Кто платит",
      payerNote: "Выберите, кто платит.",
      other: "За кого",
      otherNote: "Этот человек вернёт всю сумму.",
    },
  },

  receipt: {
    title: "Чек",
    bought: "Дата на чеке",
    items: itemsOf,
    total: "Итого",
    add: "Строка",
    extra: "Чаевые или наценка",
    type: "Ввести позиции вручную",
    remove: "Убрать чек",
    removed: "Чек убран",
    charges: "Делится между всеми пропорционально",
    mismatch: (lines, total) => `Строки в сумме дают ${lines}, а в чеке ${total}. Проверьте цены.`,
    friends: "Разделить с\u00a0друзьями?",
    line: {
      name: "Название", item: "Позиция", new: "Новая строка",
      kind: "Что это за строка",
      markupHint: "Наценка: комиссия карты, курс банка",
      unit: "Задано как",
      of: (part, whole) => `${part} от ${whole}`,
    },
  },

  scan: {
    title: "Сканировать чек",
    camera: "Сделать фото",
    gallery: "Выбрать из галереи",
    sample: "Попробовать на примере",
    reading: "Читаем чек",
    readingNotes: ["Обычно около десяти секунд", "Длинный чек читается чуть дольше", "Ещё читаем: это может занять до минуты"],
    found: (n) => many(n, { one: "Найдена # строка", few: "Найдено # строки", many: "Найдено # строк", other: "Найдено # строки" }),
    failed: "Не удалось прочитать чек",
    failedNote: "Попробуйте ещё раз: больше света и весь чек в кадре. Или введите строки вручную.",
    offline: "Нет связи",
    offlineNote: "Фото не удалось отправить. Попробуйте, когда появится связь, или введите строки вручную.",
    limit: "На сегодня сканирования закончились",
    limitNote: (when) => `Новые будут ${when}. А пока строки можно ввести вручную.`,
    limitSoon: "завтра",
    busy: "Сервис чтения не отвечает",
    busyNote: "Дело не в фото. Попробуйте через минуту или введите строки вручную.",
    empty: "На фото не нашлось строк",
    emptyNote: "Это точно чек? Попробуйте ещё раз, чтобы он был в кадре целиком, или введите строки вручную.",
    fetching: "Получаем ваше фото из чата",
    gone: "Этого фото уже нет",
    goneNote: "Кнопка под ним работает сутки. Отправьте фото боту ещё раз или сделайте снимок здесь.",
    note: "До трёх фото одного чека",
  },

  friend: {
    owesYou: (who) => `${who} вернёт вам`,
    youOwe: (who) => `${who} ждёт от вас`,
    and: "и",
    settled: "Вы в расчёте",
    settle: "Рассчитаться",
    remind: "Напомнить",
    reminded: (who) => `${who} получит сообщение от бота`,
    remindedAlready: "Вы недавно напоминали. Подождите пару дней.",
    invite: "Пригласить",
    inviteNote: (who) => `${who} пока не в Non Bank. Отправьте ссылку, и общие сплиты будут видны вам обоим.`,
    webLink: "Нет Telegram? Всё это — в браузере",
    linkText: "Всё, что мы делили в Non Bank, и кто кому сколько должен.",
    together: "Общие сплиты",
    rename: "Переименовать",
    removed: (who) => `Друг удалён: ${who}`,
    inUse: "Этот друг есть в сплите или в общей группе. Сначала уберите его оттуда.",
    nothing: "Пока ничего общего",
    new: "Новый друг",
    newNote: "Достаточно имени. Котик останется серым, пока друг не откроет вашу ссылку в Telegram.",
    noName: "?",
    pay: () => "Реквизиты",
    note: "Ваша заметка",
    payCopied: "реквизиты",
    noteCopied: "заметка",
  },

  settle: {
    title: "Рассчитаться",
    iPay: "Плачу я",
    theyPay: (who) => `Платит ${who}`,
    slidePay: () => "Сдвиньте, чтобы заплатить",
    slideGot: (who) => `Сдвиньте, когда ${who} заплатит`,
    paid: (who) => `Вы вернули долг: ${who}`,
    got: (who) => `Вам вернули долг: ${who}`,
    note: "Засчитывается сразу. Другая сторона получит сообщение и сможет отменить.",
    all: {
      chip: (n) => (n === 2 ? "Оба долга" : `Все ${many(n, { one: "# долг", few: "# долга", many: "# долгов", other: "# долга" })}`),
      closes: (n) => `Закроет целиком ${n === 2 ? "оба долга" : `все ${many(n, { one: "# долг", few: "# долга", many: "# долгов", other: "# долга" })}`}`,
      rate: "Сложены по рыночному курсу",
      between: (mine) => `${mine ? "Ваши долги минус долги друга" : "Долги друга минус ваши"}, по курсу`,
      even: "Сдвиньте, чтобы закрыть всё",
      done: (who) => `Вы в расчёте: ${who}`,
    },
    after: {
      then: "После этого",
      square: "вы в расчёте",
      squareIn: (currency) => `долг в ${currency} закрыт`,
      theyStill: () => "Вам ещё будут должны",
      they: () => "Вам будут должны",
      iStill: () => "Вы ещё будете должны",
      i: () => "Вы будете должны",
    },
    change: "Изменить возврат",
    iPaid: "Плачу я",
    theyPaid: (who) => `Платит ${who}`,
    changeNote: "Другая сторона получит сообщение об изменении.",
    changed: "Возврат изменён",
    counts: (sum) => `Засчитается как ${sum}`,
    rate: (one, other) => `Рыночный курс: ${one} ≈ ${other}`,
    wallet: {
      pay: "Из кошелька Telegram",
      atRate: (sum) => `${sum} по курсу`,
      sent: "Отправили? Сдвиньте монету, чтобы засчитать: перевод отсюда не виден.",
      slide: "Сдвиньте после отправки",
      outside: "Здесь Telegram откроет свой кошелёк с уже вписанной суммой",
    },
  },

  expenses: {
    spent: (month) => `Траты за ${month}`,
    earned: (amount) => `Пришло ${amount}`,
    planned: "Запланировано",
    search: "Поиск",
    all: "Все",
    emptyMonth: "В этом месяце пусто",
    deleted: "Трата удалена",
    deleteAsk: "Удалить эту трату?",
    deleteIncomeAsk: "Удалить этот доход?",
    deleteNote: "Запись исчезнет из списка и из итога за месяц.",
    deleteRepeatAsk: "Удалить эту повторяющуюся трату?",
    deleteRepeatNote: "Она больше не будет добавляться. То, что уже добавлено, останется.",
    inDays: (n) => many(n, { one: "через # день", few: "через # дня", many: "через # дней", other: "через # дня" }),
  },

  expense: {
    split: "Разделить с друзьями",
    planned: (day) => `Запланировано на ${inside(day)}`,
    kind: "Категория",
    mine: { of: (category) => MINE[category] ?? category, expense: "Моя трата", income: "Мой доход" },
    plain: "Только ваша: больше её никто не видит.",
    plainIncome: "Пришло вам: больше этого никто не видит.",
    gone: "Этой траты больше нет",
    goneNote: "Её удалили — здесь или на другом устройстве.",
  },

  repeat: {
    title: "Повтор",
    never: "Не повторяется",
    day: "Каждый день",
    week: (day) => WEEKLY[day.toLowerCase()] ?? `Каждую неделю: ${day}`,
    month: (day) => `Каждый месяц ${day}-го`,
    year: (date) => `Каждый год ${date}`,
    short: { day: "Ежедневно", week: "Еженедельно", month: "Ежемесячно", year: "Ежегодно" },
    remind: "Бот напомнит вам в этот день",
  },

  plan: {
    ahead: "Добавится сам в этот день. Бот сообщит всем участникам.",
    next: (day) => `Этот — сейчас, следующий сам: ${inside(day)}`,
    planned: (day) => `Запланировано: добавится ${inside(day)}`,
    repeats: (day) => `Повторяется: первый добавится ${inside(day)}`,
    changed: (day) => `Сохранено: следующий добавится ${inside(day)}`,
    ended: "Больше добавляться не будет",
    deleteAsk: "Удалить этот запланированный сплит?",
    deleteNote: "Он больше не будет добавляться. Уже добавленные сплиты останутся.",
    split: "сплит",
    card: {
      repeats: (how) => `Повтор: ${inside(how)}`,
      title: "Добавляется сам",
      mine: "Вы настроили повтор этого сплита. Каждый добавляется в свой день, а бот сообщает всем участникам.",
      theirs: (who) => `Повтор этого сплита настроен, автор — ${who}. Каждый добавляется в свой день. Остановить повтор может любой участник.`,
      edit: "Изменить следующие",
      stop: "Остановить повтор",
      stopped: "Больше добавляться не будет",
    },
  },

  categories: CATEGORIES,

  category: {
    title: "Категории",
    settingsNote: "Добавить свои, переименовать, удалить",
    add: "Новая",
    new: "Новая категория",
    find: "Найти",
    findOne: "Найти категорию",
    edit: "Категория",
    name: "Название",
    picture: "Картинка",
    ownPicture: "Поиск или любой эмодзи",
    groups: {
      food: "Еда и напитки", travel: "Путешествия и места", activities: "Занятия", objects: "Предметы", nature: "Животные и природа",
      smileys: "Смайлы", people: "Люди", symbols: "Символы", flags: "Флаги",
    },
    taken: "Категория с таким названием уже есть",
    pictureTaken: "Эта картинка уже у другой категории. Выберите другую.",
    deleted: (title) => `Категория «${title}» удалена`,
    note: (general) => `Траты удалённой категории остаются и считаются как «${general}».`,
  },

  tip: {
    row: "Сказать спасибо",
    rowNote: "Звёздами Telegram, если Non Bank вам нравится",
    title: "Нравится Non Bank?",
    text: "Он бесплатный и без рекламы. Если он избавляет вас от споров о счетах, авторов можно поблагодарить звёздами Telegram.",
    send: (stars) => `Отправить ${many(stars, { one: "# звезду", few: "# звезды", many: "# звёзд", other: "# звезды" })}`,
    note: "Это безвозмездный донат.",
    thanks: "Спасибо!",
    came: (stars) => `${many(stars, { one: "# звезда помогает", few: "# звезды помогают", many: "# звёзд помогают", other: "# звезды помогают" })} Non Bank оставаться бесплатным для всех.`,
    failed: "Telegram не принял оплату. Ничего не отправлено.",
  },

  account: {
    name: "Ваше имя",
    nameHint: "Как в Telegram",
    nameNote: "Друзья видят его в сплитах и в сообщениях бота. Оставьте поле пустым, чтобы использовать имя из Telegram.",
    support: "Помощь и поддержка",
    supportNote: "Вопросы, идеи, что-то сломалось",
    delete: "Удалить аккаунт",
    deleteTitle: "Удалить всё?",
    deleteOwn: "Ваши траты, категории и настройки будут удалены из вашего облака Telegram.",
    deleteSplits: "Сплиты, которые видите только вы, будут удалены. В сплитах с другими людьми ваше имя останется, чтобы им было видно, кто сколько был должен, но оно больше не будет связано с вашим Telegram.",
    deleteFiles: "Файлы, которые бот вам отправил, останутся в чате с ним. Это нельзя отменить.",
    deleteYes: "Удалить",
    deleteHalf: "Сплиты удалены, но облако Telegram не ответило. Попробуйте ещё раз, чтобы удалить и свои траты.",
    gone: "Всё удалено",
    goneNote: "Спасибо, что попробовали Non Bank. Откройте приложение снова, когда захотите: оно начнёт с чистого листа.",
  },

  settings: {
    title: "Настройки",
    currency: "Основная валюта",
    currencies: "Валюта",
    currencyNote: "В ней показаны итоги",
    messages: "Сообщения от бота",
    messagesNote: "Новые сплиты, изменения, возвраты и напоминания",
    remind: "Напоминать о запланированных тратах",
    sounds: "Звуки",
    language: "Язык",
    languageAuto: "Как в Telegram",
    languageFailed: "Не удалось загрузить этот язык. Попробуйте, когда появится связь.",
    export: "Экспорт",
    exportNote: "Файл с вашими данными — в чат с ботом",
    exportHow: "Бот отправит файл в ваш чат с ним. По пути файл проходит через наш сервер, который его не хранит.",
    exportAll: "Всё",
    exportAllNote: "Один файл с тратами и сплитами. Импорт вернёт из него ваши траты.",
    exportTable: "Таблица",
    exportTableNote: "Траты, доходы и ваша доля в сплитах — для Excel, Numbers или Google Таблиц",
    exported: "Отправлено. Файл в вашем чате с ботом.",
    exportEmpty: "Пока нечего экспортировать",
    oneAtATime: "По одному файлу за раз. Попробуйте через несколько секунд.",
    copies: "Ежемесячная копия",
    copiesNote: "Каждые 30 дней бот присылает файл с вашими тратами",
    import: "Импорт",
    importNote: "Файл из экспорта, из приложения для iPhone или из другого сплит-сервиса",
    importing: "Импортируем",
    restore: "Восстановить эту копию?",
    restoreNote: (date, expenses, repeats) =>
      `${date ? `Сделана ${date}: ` : ""}${expensesOf(expenses)}${repeats > 0 ? ` и ${many(repeats, { one: "# повторяющаяся", few: "# повторяющиеся", many: "# повторяющихся", other: "# повторяющиеся" })}` : ""}.`,
    restoreHow: "То, что есть в файле, заменит такие же траты здесь; остальное останется как есть. Сплиты не затрагиваются: они хранятся на нашем сервере.",
    restoreOther: (name) => `Копия сделана в другом аккаунте Telegram${name ? `: ${name}` : ""}.`,
    restoreYes: "Восстановить",
    restored: (expenses) => many(expenses, { one: "# трата восстановлена", few: "# траты восстановлены", many: "# трат восстановлено", other: "# траты восстановлены" }),
    imported: (count, expenses) => `Добавлено: ${splits(count)} и ${expensesOf(expenses)}`,
    adjusted: (titles) => `Суммы не сошлись: ${titles}. Проверьте их.`,
    whoAreYou: "Кто из них вы?",
    whoAreYouNote: (title) => `Друг уже импортировал «${title}»`,
    storage: "Облако Telegram",
    storageNote: (percent) => `Ваши траты занимают ${percent}`,
    searchCurrency: "Поиск валюты",
    kinds: { label: "Вид денег", money: "Валюты", coins: "Крипто", found: (kind, n) => `${kind} · ${n}` },
    ratesNote: "Курсы приблизительные",
    ratesBy: "ccvia.app",
    oneIs: (one, other) => `${one} ≈ ${other}`,
    noRate: (codes) => `Нет рыночного курса для ${codes}`,
  },

  invite: {
    from: (who) => `${who} делит это с вами`,
    which: "Кто из них вы?",
    you: (who) => `Вы здесь — ${who}`,
    yourShare: (sum) => `Ваша доля — ${sum}`,
    notMe: "Это не я",
    notYours: "Значит, этот сплит не ваш",
    notYoursNote: (who) => `Ссылка была для «${who}». Сплит убран из вашего списка.`,
    itsMe: (who) => `Я — ${who}`,
    expired: "Эта ссылка больше не работает",
    expiredNote: "Попросите друга прислать новую.",
    taken: "Это имя уже занял кто-то другой",
    all: "Все имена в этом сплите уже заняты",
  },

  outside: {
    title: "Non Bank живёт в Telegram",
    note: "Откройте его там через бота: Telegram сообщает приложению, кто вы.",
    site: "О Non Bank",
  },

  errors: {
    offline: "Нет связи. Попробуйте чуть позже.",
    internal: "Что-то пошло не так на нашей стороне. Попробуйте ещё раз.",
    unauthorized: "Сессия Telegram закончилась. Закройте приложение и откройте снова.",
    cantWrite: "Бот пока не может вам писать. Разрешите ему и попробуйте ещё раз.",
    full: "Облако Telegram заполнено, поэтому это осталось только на этом устройстве. Удалите часть своих трат, и место освободится.",
  },
};

// The parts that come after the app's start.

const FAMILY: Readonly<Record<Family, string>> = { ton: "TON", btc: "Bitcoin", ltc: "Litecoin", tron: "TRON", evm: "Ethereum", sol: "Solana" };
const EVM = networksOf("evm");

const wallets: PartWords["wallets"] = {
  title: "Кошельки",
  add: "Добавить адрес",
  manage: "Управлять",
  all: (n) => `Все ${n}`,

  emptyTitle: "Следите за кошельком",
  emptyNote: "Вставьте публичный адрес. Здесь появится его баланс, а переводы попадут в ваши траты.",
  onlyLooks: "Только просмотр: по адресу ничего нельзя перевести. Балансы и переводы берутся из открытых индексов каждой сети.",
  total: (n) => many(n, { one: "в # кошельке, по рыночному курсу", other: "в # кошельках, по рыночному курсу" }),
  atRate: "по рыночному курсу",
  atTodaysRate: (sum) => `${sum} по сегодняшнему курсу`,

  address: "Адрес",
  addressHint: "Вставьте адрес",
  name: "Название",
  unknown: "Это не похоже на адрес сети, которую мы уже умеем читать.",
  watched: "Этот адрес вы уже добавили.",
  open: "Открыть",
  samples: "Попробуйте",
  family: FAMILY,
  about: {
    ton: "Gram и знакомые нам токены: USDT, NOT, MAJOR.",
    btc: "Только этот адрес. Приложение-кошелёк может брать новый для каждого платежа.",
    ltc: "Только этот адрес. Приложение-кошелёк может брать новый для каждого платежа.",
    tron: "TRX и USDT.",
    evm: `${EVM.slice(0, 2).map(({ name }) => name).join(", ")} и ещё ${EVM.length - 2}: монеты этих сетей, USDT, USDC и некоторые другие.`,
    sol: "SOL и знакомые нам токены: USDC, USDT, JUP, BONK и другие.",
  },
  unnamed: (family) => `Кошелёк ${FAMILY[family]}`,

  looking: "Ищем…",
  unreachable: "Индекс сети не отвечает",
  unreachableNote: "Он может быть занят, или нет связи. Ничего не потеряно: спросим ещё раз.",
  stale: "Сейчас обновить не удалось. Это то, что было видно в последний раз.",
  holds: "Активы",
  transfers: "Переводы",
  noTransfers: "Переводов пока нет.",
  latestOnly: "Здесь последние переводы. Более ранние пока не загружаются.",
  silent: (names) => `${names}: последние переводы сейчас загрузить не удалось.`,
  silentOne: "Последние переводы сейчас загрузить не удалось.",
  holdsOnly: (names) => `${names}: пока читается только баланс, без переводов.`,
  refreshed: (ago) => `Обновлено ${ago}`,
  justNow: "только что",
  minutesAgo: (n) => `${n} мин назад`,
  hoursAgo: (n) => `${n} ч назад`,
  refresh: "Обновить",
  rename: "Переименовать",
  renameHint: "Как вы его называете",
  stop: "Перестать следить",
  stopped: "Больше не отслеживается",
  stopAsk: "Перестать следить за этим адресом?",
  stopNote: "Его переводы уйдут из ваших трат. С самим кошельком ничего не случится, и его можно добавить снова.",
  copyAddress: "Скопировать адрес",
  addressCopied: "адрес",

  to: (who) => `Кому: ${who}`,
  from: (who) => `От: ${who}`,
  transfer: "Перевод",
  between: "Между своими кошельками",
  swapped: "Обмен",
  notCounted: "Не учитывается",
  pending: "Ещё не подтверждён",
  yours: "ваш",
  whoTitle: "Кто это?",
  whoAsk: (address) => `Чей адрес ${address}?`,
  whoNote: "Скажите один раз: это запомнится для всех переводов с этим адресом.",
  whoName: "Магазин, человек, биржа",
  whoCall: "Так и назвать",
  whoForget: "Забыть, кто это",
  whoNotMine: "Это не мой адрес",
  whoMine: "Это мой адрес",
  whoMineNote: "Переводы между своими адресами — не траты.",
  several: (n) => many(n, { one: "и ещё # адрес", few: "и ещё # адреса", many: "и ещё # адресов", other: "и ещё # адреса" }),
  counts: { expense: "Считать тратой", income: "Считать доходом" },
  countsNote: { own: "Между своими адресами — не учитывается.", swap: "Одна монета на другую — не учитывается." },
  countsAll: { in: "Так же для всех переводов с этого адреса.", out: "Так же для всех переводов на этот адрес." },
  countsAlike: (n) => many(n, { one: "Так же ещё для # перевода", other: "Так же ещё для # переводов" }),
  category: "Категория",
  titleAndNote: "Название и заметка",
  titleHint: "Что это было?",
  noteHint: "Заметка для себя",
  details: "Детали",
  network: "Сеть",
  fee: "Комиссия сети",
  feeTheirs: "платит отправитель",
  comment: "Комментарий",
  hash: "Транзакция",
  hashCopied: "хеш транзакции",
  received: "Кто получил",
  changeHint: "Если один из них — адрес вашего же кошелька для сдачи, нажмите на него и отметьте это: тогда учтётся только то, что ушло из кошелька.",
  sent: "Кто отправил",
  gone: "Этого перевода здесь больше нет",
  goneNote: "Его кошелёк больше не отслеживается, или сеть его отбросила.",
  walletGone: "Этот кошелёк больше не отслеживается",
  walletGoneNote: "Его убрали — на этом устройстве или на другом.",
};

const more: PartWords["more"] = {
  wallets: "Криптокошельки",
  walletsNote: "Балансы и переводы по адресу",
  pay: "Apple Pay",
  payNote: "Покупки в магазинах записываются сами",
  receiptDate: "Брать дату с чека",
  receiptDateNote: "Если в чеке распознана дата, она станет датой траты",
  access: "ИИ и API",
  accessNote: "Спросить ChatGPT о своих тратах",
  share: "Поделиться приложением",
  shareNote: "Приглашение для друзей",
};

const people: PartWords["people"] = {
  checked: (name, day) => `${name}: актуально на ${inside(day)}`,
  copy: "Скопировать",

  noteAdd: "Добавить заметку",
  noteOnly: "Видите только вы",
  noteTitle: (name) => `Заметка: ${name}`,
  noteHint: "Карта или счёт, номер телефона — всё, что стоит запомнить",

  mine: "Ваши реквизиты",
  mineHint: "Телефон, карта, счёт, валюта — что вам удобно",
  mineSeen: "Это видят рядом с вашим именем все, с кем вы делите траты.",
  mineNone: "Не добавлены",
  remove: "Убрать",
  saved: "Сохранено. Теперь друзья это видят.",
  removed: "Убрано",

  tip: "Куда вам платить?",
  tipAdd: "Добавить",
  tipLater: "Не сейчас",
  ask: (name) => `${name} это видит. Всё ещё актуально?`,
  yes: "Да",
  change: "Изменить",

  group: "Группа",
  groupNew: "Новая группа",
  groupShort: "Группа",
  groupName: "Квартира, поездка, офис…",
  groupNobody: "Отметьте, кто в ней",
  groupNeedsName: "Дайте ей название",
  groupSave: (n) => (n === 0 ? "Сохранить" : `Сохранить · ${friendsOf(n)}`),
  groupEdit: (name) => `Изменить: ${name}`,
  groupsOf: (name) => `Группы, где есть ${name}`,
  groupDeleteAsk: (name) => `Удалить группу «${name}»?`,
  groupDeleteNote: "Исчезнет только группа. Друзья и всё, что вы делили, останутся.",
  groupDeleted: (name) => `Группа «${name}» удалена`,
  groupLeave: "Выйти из группы",
  groupLeaveAsk: (name) => `Выйти из группы «${name}»?`,
  groupLeaveNote: "У остальных группа останется. Ваши общие сплиты и долги тоже никуда не денутся.",
  groupLeaveYes: "Выйти",
  groupLeftIt: (name) => `Вы вышли из группы «${name}»`,
  groupPeople: "Участники",
  groupRest: (n) => `Ещё ${n}`,
  groupLeft: "не в группе",
  groupSpent: { about: "За всё время, без учёта расчётов", net: "Без учёта расчётов", all: "Потратили вместе", mine: "Вы потратили" },
  period: "Период",
  periodAll: "Всё время",
  periodDates: "Выбрать даты",
  periodFirst: "Нажмите на первый день",
  periodLast: "Теперь на последний",
  periodShow: "Показать",
  periodNone: "В эти дни общих трат не было",
  groupNone: "Общих трат пока нет",
  groupNoneNote: "Всё, что вы добавите здесь, посчитается в группе и войдёт в общий итог на главной.",
  groupBring: (n) => (n === 1 ? "Добавить прошлый сплит" : `Добавить прошлые сплиты: ${n}`),
  groupBringSome: (n) => (n === 1 ? "Добавить прошлый сплит" : "Добавить прошлые сплиты"),
  groupBringTitle: (name) => `Добавить в «${name}»`,
  groupBringNote: "В них участвовали только люди из этой группы. Сами сплиты не изменятся, но будут учитываться и в группе.",
  groupBringYes: (n) => `Добавить ${splits(n)}`,
  groupBrought: (n) => `Теперь в группе: ${splits(n)}`,
  groupInvite: "Пригласить",
  groupAlone: "Пока эту группу видите только вы. Отправьте её в ваш чат: кто нажмёт на кнопку, тот уже в группе.",
  groupInviteText: (name) => `Группа «${name}» в Non Bank: общие траты и кто кому должен.`,
  joinFrom: (who) => `${who} зовёт вас в группу`,
  joinAre: (who) => `Вы — ${who}?`,
  joinOther: "Меня нет в списке",
  joined: (friends) => (friends === 0 ? "Вы в группе" : `Вы в группе · ${many(friends, { one: "# новый друг", few: "# новых друга", many: "# новых друзей", other: "# новых друга" })}`),
  joinFull: "В этой группе больше нет мест",
  joinFullNote: "В одну группу помещается 50 человек. Попросите создать ещё одну.",
  joinMany: "У вас уже 50 групп",
  joinManyNote: "Выйдите из той, что больше не нужна, и откройте ссылку ещё раз.",
  groupGone: "Этой группы больше нет",
  groupGoneNote: "Её удалили, или вас в ней больше нет. Всё, что вы делили, осталось в вашем списке.",
  noteShort: "Заметка",
};

const paybacksOf = (n: number) => many(n, { one: "# возврат", few: "# возврата", many: "# возвратов", other: "# возврата" });
const incomesOf = (n: number) => many(n, { one: "# доход", few: "# дохода", many: "# доходов", other: "# дохода" });
const entriesOf = (n: number) => many(n, { one: "# запись", few: "# записи", many: "# записей", other: "# записи" });

const exchange: PartWords["exchange"] = {
  ai: "Что угодно, с вашим ИИ",
  aiNote: "Заметки, фото, выписки, чаты",
  asks: {
    title: "С вашим ИИ",
    give: "Дайте своему ИИ этот промпт",
    giveNote: "В нём сказано, какую таблицу понимает приложение.",
    share: "Поделиться промптом",
    copy: "Скопировать промпт",
    copied: "промпт",
    add: "Добавьте всё, что есть",
    addNote: "Заметки, фото, выписки, чаты: что угодно.",
    bring: "Верните сюда его ответ",
    bringNote: "Вы увидите всё до того, как оно добавится.",
    paste: "Вставить",
    file: "Выбрать файл",
    pasteTitle: "Вставьте ответ",
    pasteHint: "Таблица или весь ответ целиком",
    check: "Прочитать",
    same: "Это сам промпт. Вставьте то, что ответил ваш ИИ.",
    none: "Таблицы для этого приложения здесь нет. Попросите ИИ начать её со строки из промпта.",
  },
  request: `Я переношу свои траты в Non Bank: это приложение, где следят за деньгами и делят расходы с друзьями. Сделай для него одну таблицу из всего, что я тебе дам: из заметок, таблиц, переписок, фото, банковских выписок, выгрузок из других приложений.

Дай мне таблицу файлом nonbank.csv в кодировке UTF-8. Если ты не умеешь делать файлы, выведи её одним блоком кода, а длинную несколькими, и каждый пусть начинается с первой строки, которая указана ниже.

Сделай всё без моего участия и не проси ничего подтверждать. Если что-то неясно, бери самое вероятное, а после таблицы коротко скажи, какие были допущения. Спрашивай только там, где ошибка изменит, кто кому должен или сколько. Тогда спроси обо всём сразу, простыми словами и без названий столбцов.

Первая строка всегда такая, буква в букву:
{head}

Каждая строка после неё — одна трата:
- nonbank-1: одно из трёх слов: expense, income или payback. expense — трата. income — деньги, которые пришли мне: зарплата, возврат за покупку. payback — деньги, которые отдали в счёт долга.
- date: в виде 2026-05-31. Дата без года — последняя такая дата, которая уже была; сегодня {today}.
- title: коротко, как это назвал бы человек: Продукты, Такси домой.
- category: одна из этих, буква в букву, или ничего, если ни одна не подходит: {categories}.
- amount: вся сумма, с точкой и без пробелов: 1234.50. Никогда не меньше нуля.
- currency: три буквы валюты, например EUR. Если валюта не названа, это {currency}.
- paid_by: кто платил: me, если это я, иначе имя. Если платили несколько человек: me=50.00; Мила=34.00
- for: за кого платили. Ничего, если только за меня. Поровну: me; Мила; Дан. Не поровну: me=20.00; Мила=64.00, и вместе это вся сумма.
- note: что ещё стоит сохранить. Обычно ничего.
В payback столбец paid_by — это кто отдал деньги, а for — кто их получил.

Например:
{head}
expense,2026-05-01,Кофе,{food},3.40,EUR,me,,
expense,2026-05-02,Ужин,{food},84.00,EUR,me,me; Мила; Дан,
expense,2026-05-03,Такси,{transport},25.00,EUR,Дан,me=10.00; Дан=15.00,в аэропорт
income,2026-05-05,Зарплата,{salary},2400.00,EUR,,,
payback,2026-05-10,,,28.00,EUR,Мила,me,

И ещё:
- У каждой траты своя строка. Ничего не пропускай и ничего не складывай вместе. Итоги и остатки — не траты.
- Имя одного и того же человека пиши везде одинаково.
- Ячейку, в которой есть запятая, бери в двойные кавычки.

Вот что у меня есть:
`,

  sources: [
    ["Non Bank", "Копия из экспорта или из приложения для iPhone"],
    ["Splitwise", "«Export as spreadsheet» в группе"],
    ["Settle Up", "CSV-файл, который он присылает на почту"],
    ["Spliit", "Экспорт группы в JSON"],
    ["IHateMoney", "bills.csv или bills.json проекта"],
    ["Cospend", "Экспорт проекта"],
  ],
  samples: "Попробуйте:",

  unknown: "Само приложение этот файл не прочитает. Ваш ИИ сделает из него такой, который прочитает.",
  spliitTable: "В таблице Spliit не сказано, кто платил. Экспортируйте группу там как JSON и выберите этот файл.",
  nothing: "В этом файле нечего импортировать",
  columns: "В таблице нет столбца с датами или столбца с суммами. Попросите ИИ сделать все столбцы из промпта.",

  from: (service) => `Из ${service}`,
  made: "Проверьте перед добавлением",
  holds: (expenses, incomes, paybacks, count) =>
    `${joined("и", [[expenses, expensesOf(expenses)], [incomes, incomesOf(incomes)], [paybacks, paybacksOf(paybacks)]]) || "Ничего"}${count > 0 ? `, участников: ${count}` : ""}`,
  spent: (sums) => `потрачено ${sums}`,
  skipped: (n) => many(n, {
    one: "# строку не удалось прочитать, она пропущена.",
    few: "# строки не удалось прочитать, они пропущены.",
    many: "# строк не удалось прочитать, они пропущены.",
    other: "# строки не удалось прочитать, они пропущены.",
  }),
  theirs: (n) => many(n, {
    one: "# строка — чужая личная трата, она пропущена.",
    few: "# строки — чужие личные траты, они пропущены.",
    many: "# строк — чужие личные траты, они пропущены.",
    other: "# строки — чужие личные траты, они пропущены.",
  }),
  unsure: (n) => `${many(n, { one: "В # трате", other: "В # тратах" })} платили несколько человек, а в файле не сказано, кто сколько внёс: считаем, что поровну.`,
  wrong: (n) => many(n, { one: "# строка не читается", few: "# строки не читаются", many: "# строк не читаются", other: "# строки не читаются" }),
  row: (n) => `Строка ${n}`,
  why: {
    kind: (said) => `«${said}» — это не трата, не доход и не возврат долга`,
    day: (said) => (said ? `непонятно, какой это день: ${said}` : "нет даты"),
    amount: (said) => (said ? `непонятна сумма: ${said}` : "нет суммы"),
    currency: (said) => `нет такой валюты: ${said}`,
    payer: "не сказано, кто платил",
    payee: "не сказано, кто получил деньги",
    payback: "отдали несколько человек и получили тоже несколько",
    paid: (comes, total) => `внесли вместе ${comes}, а не ${total}`,
    shares: (comes, total) => `доли вместе дают ${comes}, а не ${total}`,
  },
  wrongMore: (n) => `и ещё ${many(n, { one: "# строка", few: "# строки", many: "# строк", other: "# строки" })}`,
  wrongHow: "Пока они не добавляются. Пусть ваш ИИ их исправит, а вы выберете новую таблицу: дважды ничего не добавится.",
  wrongCopy: "Скопировать для ИИ",
  wrongCopied: "список для ИИ",
  mend: "Эти строки таблицы не читаются. Исправь их и дай мне всю таблицу ещё раз, в том же виде:",
  me: "Кто из них вы?",
  others: "Остальные",
  self: "Это я",
  fresh: "Новый друг",
  known: "Ваш друг",
  whoIs: (name) => `Кто это: ${name}?`,
  currency: "Валюта",
  currencyNote: "В файле она не указана",
  rows: "Что добавить",
  all: "Выбрать все",
  none: "Снять все",
  hereSame: "Уже есть",
  here: (title) => `Уже есть: ${title}`,
  add: (n, kind) => (n === 0 ? "Добавлять нечего"
    : `Добавить ${kind === "splits" ? splits(n) : kind === "expenses" ? many(n, { one: "# трату", few: "# траты", many: "# трат", other: "# траты" }) : entriesOf(n)}`),
  adding: (part) => `Добавляем… ${part}`,
  again: "Если выбрать тот же файл ещё раз, добавится только новое.",
  allHere: "Всё из этого файла уже здесь.",
  added: (added, kind, known, unseen) => {
    const said = added === 0 ? (unseen === 0 ? "Всё из этого файла уже здесь" : "Добавлять нечего")
      : `Добавлено: ${kind === "splits" ? splits(added) : kind === "expenses" ? expensesOf(added) : entriesOf(added)}${known > 0 ? `. Уже были здесь: ${known}` : ""}`;
    return unseen === 0 ? (added > 0 && known > 0 ? `${said}.` : said)
      : `${said}. Ещё ${many(unseen, { one: "# ваш сплит", few: "# ваших сплита", many: "# ваших сплитов", other: "# ваших сплита" })} — у друга, который импортировал этот файл первым: попросите приглашение.`;
  },
  handed: (from, to) => `Перевод: ${from} → ${to}`,

  other: "Для другого приложения",
  otherNote: "Ваши сплиты файлом, который принимают другие сплит-сервисы",
  otherHow: "Откройте импорт в другом приложении и выберите там этот файл.",
  whose: "Чьи сплиты",
  everyone: "Все",
  count: (n) => (n === 0 ? "Здесь пока нет сплитов" : splits(n)),
  table: "Таблица Splitwise",
  tableNote: "Для Tricount, Splitser, Settle Up и Cospend",
  bills: "Счета IHateMoney",
  billsNote: "Для IHateMoney",
};

const pay: PartWords["pay"] = {
  title: "Apple Pay",
  head: "Покупки записываются сами",
  note: "Оплатите покупку на кассе с iPhone, и магазин с суммой сразу появятся в списке. Останется выбрать, с кем поделить.",
  only: ["Работает, только когда телефон прикладывают к терминалу", "Покупки через Apple Pay в интернете и в приложениях не записываются: о них iPhone не сообщает."],
  once: "Настроить нужно один раз, на iPhone, в приложении «Команды» от Apple.",
  which: "Версия iOS",
  versions: { earlier: "iOS 17–26", latest: "iOS 27" },

  steps: {
    copy: ["Скопируйте свой адрес", "Он только ваш: кто его знает, может добавлять траты в ваш список."],
    automation: ["Создайте автоматизацию", "Откройте «Команды», затем *Автоматизация*, *Новая автоматизация* и *Wallet*. В iOS 17 и 18 это *Транзакция*."],
    cards: ["Отметьте свои карты", "И запуск сразу, без подтверждения. Затем выберите новую команду, на некоторых iPhone после кнопки *Далее*."],
    shortcut: ["Создайте команду", "Откройте «Команды», затем *+*, *Автоматизация* и *Wallet*. Там выбрана любая карта, так и оставьте."],
    fetch: ["Добавьте *Получить содержимое URL*", "Найдите это действие по названию и вставьте адрес туда, где написано *URL*."],
    open: ["Раскройте его стрелкой", "*Показать больше*, в конце строки. Метод *POST*, тело запроса *JSON*."],
    names: ["Добавьте два текстовых поля", "Внизу, под телом запроса, коснитесь *Добавить новое поле*, выберите *Текст* и назовите поле *shop*. Так же добавьте второе: *sum*."],
    fields: ["Вставьте в поля переменные", "Вместо переменной iPhone при каждой оплате подставит магазин или сумму."],
    payment: ["Вставьте в поля переменные", "Вместо переменной iPhone при каждой оплате подставит магазин или сумму."],
    locked: ["Разрешите запуск на заблокированном экране", "Коснитесь *ⓘ* внизу, затем *Конфиденциальность* и включите *Запуск при заблокированном экране*."],
    run: ["Нажмите *▶* один раз", "iPhone спросит разрешение: *Разрешать всегда*. Затем *Готово* или галочка вверху. А здесь будет видно, что всё дошло."],
    launch: ["Нажмите *▶* один раз", "iPhone спросит разрешение: *Разрешить*. Затем *Готово* или галочка вверху. А здесь будет видно, что всё дошло."],
    ready: ["Добавьте готовую команду", "На открывшейся странице коснитесь *Получить быструю команду*, потом *Добавить*."],
    switch: ["Включите её автоматизацию", "Нажмите на добавленную команду и удерживайте, затем выберите *Изменить*. Коснитесь стрелки в её верхнем блоке и сдвиньте переключатель *Включено*. Если iPhone спросит разрешение, разрешите."],
    join: ["Нажмите в ней *▶* один раз", "iPhone спросит разрешения, обычно дважды: каждый раз выбирайте *Разрешить*. Откроется Telegram, и iPhone подключится."],
  },
  taps: {
    fields: [
      "Коснитесь пустого места справа от *shop*.",
      "В строке над клавиатурой выберите *Входные данные команды*.",
      "Эти слова появятся в поле. Коснитесь их там.",
      "Выберите *Продавец* и закройте список.",
      "То же самое с полем *sum*, только выберите *Сумма*.",
    ],
    payment: [
      "Коснитесь пустого места справа от *shop*.",
      "В начале строки над клавиатурой коснитесь *Выбрать переменную*.",
      "Откроется вся команда. Под самым верхним блоком коснитесь *Транзакция*.",
      "*Транзакция* появится в поле. Коснитесь её там.",
      "Выберите *Продавец* и опустите список вниз.",
      "То же самое с полем *sum*, только выберите *Сумма*.",
    ],
  },
  like: "Должно получиться так:",
  add: "Добавить в «Команды»",
  byHand: "Настроить вручную",
  given: "Взять готовую команду для iOS 27",
  copy: "Скопировать адрес",
  address: "адрес",
  action: { get: "Получить содержимое", method: "Метод", body: "Тело запроса", shop: "Продавец", sum: "Сумма" },
  there: {
    get: "Получить быструю команду", add: "Добавить",
    off: "Автоматизация выключена", before: "При поднесении", card: "Любая карта", after: "к считывателю", on: "Включено", notify: "Уведомление",
    edit: "Изменить",
    allow: "Разрешить", always: "Разрешать всегда",
    privacy: "Конфиденциальность", locked: "Запуск при заблокированном экране",
    automation: "Автоматизация", start: "Новая автоматизация", wallet: "Wallet", now: "", next: "Далее", make: "",
    fetch: "Получить содержимое URL",
    field: "Добавить новое поле", text: "Текст", variable: "Выбрать переменную", input: "Входные данные команды", payment: "Транзакция",
  },

  waiting: "Ждём ваш iPhone",
  waitingNote: "Как только он отзовётся, это будет видно здесь.",
  works: "iPhone на связи!",
  worksNote: "Теперь оплатите им что-нибудь на кассе.",
  bare: "Что-то пришло, но без магазина и суммы",
  bareNote: "Сравните действие с картинкой. Если всё так же, проверьте настоящей оплатой на кассе.",

  joinAsk: "Подключить этот iPhone?",
  joinNote: "То, что вы оплатите им на кассе, будет само появляться в вашем списке. Подключайте, только если вы сами сейчас нажали ▶ в команде Non Bank.",
  joinYes: "Подключить",
  other: "Этот iPhone подключён к другому аккаунту",
  otherNote: "Выключите Apple Pay там и снова нажмите ▶.",

  on: "Всё работает",
  last: "Последнее",
  tell: "Сообщение от бота",
  tellNote: "После каждой покупки",
  again: "Как настроить",
  againNote: "Другой iPhone или новая карта",
  off: "Выключить",
  offTitle: "Выключить Apple Pay?",
  offNote: "Новые покупки приходить не будут. Те, что уже в списке, останутся. Автоматизацию в «Командах» тоже удалите.",
  offYes: "Выключить",
  start: "Настроить",

  limits: [
    "Ничего не приходит? В настройках iPhone откройте *Приложения*, *Wallet*: сотовые данные должны быть включены.",
    "Магазин и сумма проходят через наш сервер и стираются там, как только попали в приложение.",
  ],

  many: (n) => many(n, { one: "# новая покупка", few: "# новые покупки", many: "# новых покупок", other: "# новой покупки" }),
  split: "Разделить",

  twice: "Это одна покупка?",
  twiceNote: "Одна пришла с iPhone, другую вы добавили сами. Если это одна, останется ваша.",
  keepOne: "Да, одна",
  keepBoth: "Нет, их две",

  gone: "Этой покупки здесь больше нет",
  goneNote: "Её удалили уже после сообщения бота.",
};

const unfinished: PartWords["unfinished"] = {
  title: "Не закончено",
  label: (what) => `Не закончено: ${what}`,
  heads: {
    own: "Вы не закончили эту трату",
    income: "Вы не закончили этот доход",
    split: "Вы не закончили этот сплит",
    change: "Вы не закончили эту правку",
    payback: "Вы не закончили этот возврат",
  },
  note: "Приложение закрылось раньше, чем вы сохранили. Всё, что вы указали, на месте.",
  go: "Продолжить",
  drop: "Удалить черновик",
  dropped: "Черновик удалён",
  moved: "За это время сплит изменили. Вот какой он сейчас.",
};

const access: PartWords["access"] = {
  title: "ИИ и API",
  halves: { label: "Для чего", ai: "ИИ", api: "API" },

  head: "Спросите ИИ о\u00a0своих тратах",
  note: "Отправьте промпт в чат с ChatGPT, Claude или другим ИИ. Он откроет вашу личную ссылку и прочитает траты. Изменить ничего не сможет.",
  share: "Поделиться промптом",
  copy: "Скопировать промпт",
  text: "промпт",

  connect: "Подключить один раз (MCP)",
  claude: {
    name: "Claude",
    note: "Дальше в любом чате, без промпта",
    title: "Подключить Claude",
    steps: [
      ["Откройте Claude", "Имя и URL уже вписаны."],
      ["Нажмите *Continue*, потом *Add*", "Если спросит про вход, выберите *No sign-in*. Если в конце есть *Connect*, нажмите и его."],
      ["Включите Non Bank в чате", "В поле сообщения нажмите *+*, откройте *Connectors* или *Plugins* и включите *Non Bank*. Теперь спрашивайте о тратах."],
    ],
    open: "Открыть Claude",
    copy: ["Скопировать URL", "чтобы добавить коннектор вручную"],
    waits: ["Ждём Claude", "Когда он подключится, здесь появится галочка."],
    came: ["Claude на связи!", "Включите Non Bank в чате и спрашивайте."],
    lost: "Claude пишет, что у него нет инструментов? Проверьте шаг 3 или начните новый чат.",
  },
  others: { name: "ChatGPT и другие", note: "URL для подключения" },
  linked: (when) => `На связи: ${when}`,
  chatgpt: "ChatGPT подключается только на сайте и не на всех тарифах: *Plugins* → *+* → *Add custom MCP server*.",

  scene: {
    kind: (category, month) => `${category} за ${month}?`,
    today: "Сколько сегодня?",
    owe: "Кто мне должен?",
    nobody: "Никто",
  },

  request: (at) => `Помоги мне разобраться с моими тратами. Я веду их в приложении Non Bank, и их можно прочитать по ссылкам ниже. Только прочитать: изменить там ничего нельзя. Если Non Bank у тебя уже подключён (MCP), читай через него.

Коротко обо всём: ${at.all}
Траты за этот месяц: ${at.month}
Траты за прошлый месяц: ${at.last}
Траты за этот год: ${at.year}
Кто кому должен: ${at.debts}

Открой сейчас первую ссылку, остальные открывай, когда понадобятся. Открывай их точно так, как они здесь написаны, не меняя ни буквы. Минус значит потрачено, плюс значит получено.

Если ссылка не открывается или открывать ссылки тебе нечем, так и скажи и ничего не придумывай. Тогда подскажи, как разрешить тебе поиск в интернете или как подключить к тебе этот MCP-сервер, вход ему не нужен: ${at.connector}

Начни с нескольких предложений об этом месяце: сколько я трачу, на что и что бросается в глаза. Потом жди моих вопросов.`,

  api: {
    head: "Ваши траты в\u00a0других приложениях",
    note: "Используйте эти ссылки в своих интеграциях: по ним приходят те же цифры, что в Non Bank. Нажмите, чтобы скопировать.",
    dots: "Точки — ваш личный ключ. Он скопируется целиком.",
    any: {
      name: "Для любого приложения",
      today: "Сумма за сегодня",
      says: (sum) => `«Потрачено сегодня: ${sum}»`,
      month: ["Траты за этот месяц", "Итоги по категориям и весь список"],
      debts: ["Кто кому должен", "По строке на каждого друга"],
      how: "Например, в «Командах» на iPhone вставьте ссылку в действие *Получить содержимое URL*. Ответ можно показать на экране или прочитать вслух.",
    },
    sheets: {
      name: "Google Таблицы",
      formula: ["Формула для пустой таблицы", "Вставьте в ячейку: появятся все траты и будут сами обновляться"],
    },
    raw: { name: "CSV и JSON", table: "Все траты", data: "Траты за этот месяц" },
    narrow: {
      name: "Период и фильтры",
      period: ["Период", "За какие дни нужны траты. Вместо *last-month* можно поставить:"],
      category: ["Фильтр по категории", "Только траты одной категории. Её название пишется как в приложении."],
      search: ["Поиск", "Только траты с этим словом: в названии, в заметке, в имени друга или в названии группы."],
      word: "кофе",
      how: (both) => `Фильтры дописывают в самый конец ссылки на траты или их сумму. Оба сразу: *${both}*`,
    },
  },
  link: "ссылка",
  url: "URL",
  formula: "формула",

  access: "Ваша личная ссылка",
  about: "Она внутри всего, что вы здесь копируете. С ней любой прочитает ваши траты, но не изменит.",
  closed: "Её пока нет: она появится, когда вы что-нибудь здесь скопируете. С ней любой прочитает ваши траты, но не изменит.",
  seen: "Посмотреть, что по ней видно",
  seenTitle: "Что видно по вашей ссылке",
  seenNote: "Это читает ваш ИИ. Если он не открывает ссылки, скопируйте текст и вставьте его в чат.",
  whole: "Скопировать всё",
  all: "весь текст",
  sending: "Отправляем туда ваши траты…",
  unsent: "Последних трат там пока нет",
  unopened: "Пока никто не открывал",
  opened: (when) => `Последний раз открывали: ${when}`,
  heard: "Ваши траты только что прочитали",

  anew: "Новая ссылка",
  anewNote: "Если старая попала не к тем",
  anewTitle: "Сделать новую ссылку?",
  anewText: "Старая сразу перестанет работать. Вашему ИИ и другим приложениям понадобится новая.",
  anewYes: "Сделать новую",
  made: "Теперь у вас новая ссылка",
  off: "Удалить ссылку",
  offTitle: "Удалить ссылку?",
  offText: "По ней больше ничего не прочитать, а копия трат сотрётся с нашего сервера. Сами траты останутся у вас.",
  offYes: "Удалить",
  mind: [
    "То, что прочитал ИИ, видит и его компания.",
    "Пока ссылка есть, на нашем сервере лежит копия трат под замком. Ключ к ней есть только в самой ссылке.",
  ],
};

export const language: Language = { words: ru, parts: { wallets, more, people, exchange, pay, unfinished, access }, kinds: KINDS };
