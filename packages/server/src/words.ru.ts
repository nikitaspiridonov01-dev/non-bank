// What the bot says in Russian: the same keys as the English in words.ts,
// where the rules every language is written by are.
//
// A name can't be declined and nobody knows whether a friend is a he or a
// she, so a sentence is turned until the name stands apart («Mila: сплит
// изменён») or the verb has no gender («возвращает», not «вернул»). The
// reader is «вы», with a small letter.

import { plurals } from "./plurals.ts";
import { type Words, both } from "./words.ts";

const manyRu = plurals("ru");
const zvezd = (n: number) => manyRu(n, { one: "# звезда", few: "# звезды", many: "# звёзд", other: "# звезды" });

export const ru: Words = {
  locale: "ru",
  someone: "Кто-то",
  split: "Сплит",
  plannedExpense: "запланированная трата",
  group: "Группа",
  quote: (title) => `«${title}»`,

  open: "Открыть",
  openApp: "Открыть Non Bank",
  settleUp: "Рассчитаться",
  splitIt: "Разделить",
  notThem: "Это не тот человек",
  wrong: "Это ошибка",
  join: "Присоединиться к группе",
  joinApp: "Присоединиться к Non Bank",

  added: (emoji, who, title, total) => `${emoji} ${who}: вы в сплите ${title}, всего ${total}.`,
  repeated: (who, title, total) => `🔁 ${who}: снова сплит ${title}, всего ${total}.`,
  repeatedOwn: (title, total) => `🔁 Сплит ${title} снова добавлен, всего ${total}.`,
  plannedOwn: (emoji, title, total) => `${emoji} Сплит ${title} добавлен по плану, всего ${total}.`,
  edited: (who, title, news) => `✏️ ${who}: сплит ${title} изменён${news}.`,
  news: {
    total: (before, after) => `: ${before} → ${after}`,
    title: (was) => `, раньше — ${was}`,
    shares: ": доли теперь другие",
    payer: ": платил кто-то другой",
  },
  deleted: (who, title) => `🗑 ${who}: сплит ${title} удалён.`,
  restored: (who, title) => `↩️ ${who}: сплит ${title} восстановлен.`,
  removed: (who, title) => `${who}: вы больше не участвуете в сплите ${title}.`,
  youOwe: (sum) => `Вы должны ${sum}.`,
  youGetBack: (sum) => `Вам вернут ${sum}.`,

  paidYouBack: (who, amount) => `💸 ${who} возвращает вам ${amount}.`,
  markedPaid: (who, amount) => `✅ ${who}: ваш возврат ${amount} отмечен.`,
  payback: {
    cancelled: (who, amount) => `↩️ ${who}: возврат ${amount} отменён. Долг снова такой, как был.`,
    restored: (who, amount) => `↩️ ${who}: возврат ${amount} восстановлен и снова засчитан.`,
    turned: (who, amount, got) => `✏️ ${who}: возврат развёрнут. Теперь ${amount} — это возврат ${got ? "вам" : "от вас"}.`,
    total: (who, got, before, amount) => `✏️ ${who}: сумма возврата ${got ? "вам" : "от вас"} изменена: ${before} → ${amount}.`,
    day: (who, amount, got) => `✏️ ${who}: у возврата ${amount} ${got ? "вам" : "от вас"} изменён день.`,
    something: (who, amount, got) => `✏️ ${who}: у возврата ${amount} ${got ? "вам" : "от вас"} изменены детали.`,
  },
  settled: {
    closed: (who, sums) => `🤝 ${who} закрывает все долги между вами: ${sums}.`,
    toYou: (sum) => `Вам за всё вместе: ${sum}.`,
    byYou: (sum) => `От вас за всё вместе: ${sum}.`,
    cancelled: (who, sums) => `↩️ ${who}: возврат ${sums} отменён. Долги снова такие, как были.`,
  },
  webPaid: (name, amount, to, title) =>
    `💸 ${name}: ${amount} отмечено как возврат${to === null ? "" : ` (получатель — ${to})`}${title === null ? " на веб-странице всех ваших общих сплитов" : ` на веб-странице сплита ${title}`}.`,

  reminder: (emoji, what) => `${emoji} Сегодня по плану: ${what}.`,
  joined: (who, name) => `👋 ${who} теперь в Non Bank${name === null ? "" : `: это «${name}» из ваших сплитов`}. Общие сплиты теперь видны вам обоим.`,
  groupJoined: (who, group, name) => `👋 ${who} теперь в группе ${group}.${name === null ? "" : ` В вашем списке это «${name}».`}`,
  nudge: (who, sum) => `👋 ${who} напоминает: вы должны ${sum}.`,
  imported: (who, count) => `📥 ${who} переносит сюда свою историю из другого приложения: ${manyRu(count, {
    one: "# сплит с вашим участием теперь в вашем списке",
    few: "# сплита с вашим участием теперь в вашем списке",
    many: "# сплитов с вашим участием теперь в вашем списке",
    other: "# сплита с вашим участием теперь в вашем списке",
  })}.`,
  planStopped: (emoji, title, who) => `${emoji} ${who}: повтор сплита ${title} остановлен.`,
  planLeft: (emoji, title, name) => `${emoji} Сплит ${title} больше не будет добавляться сам: ${name} больше не в Non Bank.`,
  planUnfriended: (emoji, title) => `${emoji} Сплит ${title} больше не будет добавляться сам: кого-то из участников больше нет среди ваших друзей.`,

  purchase: {
    told: (shop, sum) => `💳 ${both(shop, sum)}\n${sum === null ? "Уже среди ваших трат, но телефон не сообщил сумму." : "Уже среди ваших трат. Платили и за друзей? Разделите."}`,
    type: "Ввести сумму",
    drop: "Не сохранять",
    dropped: "Этой траты не будет. Если она уже в приложении, то исчезнет, когда вы его откроете.",
  },

  start: (name) =>
    `Привет, ${name}! Non Bank делит счета с друзьями: поровну, по суммам ` +
    "или по позициям с фото чека. Он помнит, кто кому должен, в любой валюте.\n\n" +
    "Есть чек? Отправьте его фото прямо сюда, и я его прочитаю.",
  help: (bot) =>
    "Откройте приложение, нажмите + и добавьте сплит. Отправьте его друзьям прямо оттуда: они откроют ссылку, выберут своё имя " +
    "и увидят свою долю. Я пишу сюда, когда кто-то добавляет вас в сплит, меняет его или возвращает вам долг.\n\n" +
    "Фото чека, отправленное в этот чат, открывает приложение с уже прочитанными строками: одно нажатие — и вы отмечаете, кто что брал.\n\n" +
    "Если на кассе приложить iPhone к терминалу, покупка может записаться сама: в приложении откройте Настройки → Apple Pay.\n\n" +
    `Чтобы позвать друзей в группу, наберите @${bot} в любом чате и выберите её: кто нажмёт на кнопку, тот уже в группе.`,
  receipt: "🧾 Чек? Я прочитаю, что в нём, а вы отметите, кто что брал.",
  done: "Готово",
  undone: "Отменено. Долг снова такой, как был.",
  undoneAll: "Отменено. Все долги снова такие, как были.",
  unlinked: "Этот человек больше не видит ваши сплиты.",
  tooLate: "Это уже невозможно.",

  tip: {
    title: "Поддержать Non Bank",
    description: "Безвозмездный донат людям, которые делают Non Bank. Приложение остаётся бесплатным для всех.",
    label: "Спасибо",
    outdated: "Эта форма оплаты устарела. Откройте Non Bank и попробуйте ещё раз.",
    thanks: (n) => `⭐ Спасибо! Получено: ${zvezd(n)}. Это помогает Non Bank оставаться бесплатным для всех.`,
    support: (link) => `Звёзды для Non Bank — это безвозмездный донат. Если с оплатой что-то пошло не так, напишите нам: ${link}`,
  },

  files: {
    export: "📦 Ваши данные Non Bank, как вы просили.",
    copy: "📦 Копия ваших трат: такая приходит каждый месяц. Сохраните файл. Настройки → Импорт вернёт из него всё обратно.",
    other: "📤 Ваши сплиты в виде, который читает другое приложение. Откройте в нём импорт и выберите этот файл.",
  },

  card: {
    dates: "ru",
    even: "Вы в расчёте",
    kinds: {
      groceries: "Продукты", food: "Еда", transport: "Транспорт", rent: "Аренда", utilities: "Коммуналка", subscription: "Подписки",
      entertainment: "Развлечения", hotel: "Отели", fashion: "Одежда", healthcare: "Здоровье", electronics: "Техника", maintenance: "Ремонт",
      education: "Учёба", family: "Семья", pet: "Питомцы", gift: "Подарки", salary: "Зарплата", investments: "Инвестиции",
    },
  },
  share: {
    split: (title) => `Сплит «${title}» в Non Bank. Откройте, чтобы увидеть свою долю.`,
    debts: "Всё, что мы делили в Non Bank, и кто кому сколько должен.",
    group: (name) => `Группа «${name}» в Non Bank: общие траты и кто кому должен.`,
    app: "Давайте делить счета в Non Bank: он помнит, кто кому должен, в любой валюте.",
  },
  inline: {
    people: (n) => (n === 1 ? "Пока только вы" : manyRu(n, { one: "# человек", few: "# человека", many: "# человек", other: "# человека" })),
    app: "Пригласить в Non Bank",
    noGroup: "В само приложение, без группы",
    noGroups: "Групп у вас пока нет. Это приглашение в само приложение.",
  },
};
