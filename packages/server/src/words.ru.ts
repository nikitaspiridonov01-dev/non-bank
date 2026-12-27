// What the bot says in Russian: the same keys as the English in words.ts,
// where the rules every language is written by are.
//
// A name can't be declined and nobody knows whether a friend is a he or a
// she, so a sentence is turned until the name stands apart («Mila: сплит
// изменён») or the verb has no gender («возвращает», not «вернул»). The
// reader is «вы», with a small letter.

import { plurals } from "./plurals.ts";
import type { Words } from "./words.ts";

const manyRu = plurals("ru");
const zvezd = (n: number) => manyRu(n, { one: "# звезда", few: "# звезды", many: "# звёзд", other: "# звезды" });

export const ru: Words = {
  locale: "ru",
  someone: "Кто-то",
  split: "Сплит",
  plannedExpense: "запланированная трата",
  quote: (title) => `«${title}»`,

  open: "Открыть",
  openApp: "Открыть Non Bank",
  settleUp: "Рассчитаться",
  splitIt: "Разделить",
  notThem: "Это не тот человек",
  wrong: "Это ошибка",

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
  webPaid: (name, amount, to, title) =>
    `💸 ${name}: ${amount} отмечено как возврат${to === null ? "" : ` (получатель — ${to})`}${title === null ? " на веб-странице всех ваших общих сплитов" : ` на веб-странице сплита ${title}`}.`,

  reminder: (emoji, what) => `${emoji} Сегодня по плану: ${what}.`,
  joined: (who, name) => `👋 ${who} теперь в Non Bank: это ${name === null ? "ваш друг" : `«${name}»`} из ваших сплитов. Общие сплиты теперь видны вам обоим.`,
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

  start: (name) =>
    `Привет, ${name}! Non Bank делит счета с друзьями: поровну, по суммам ` +
    "или по позициям с фото чека. Он помнит, кто кому должен, в любой валюте.\n\n" +
    "Есть чек? Отправьте его фото прямо сюда, и я его прочитаю.",
  help:
    "Откройте приложение, нажмите + и добавьте сплит. Отправьте его друзьям прямо оттуда: они откроют ссылку, выберут своё имя " +
    "и увидят свою долю. Я пишу сюда, когда кто-то добавляет вас в сплит, меняет его или возвращает вам долг.\n\n" +
    "Фото чека, отправленное в этот чат, открывает приложение с уже прочитанными строками: одно нажатие — и вы отмечаете, кто что брал.",
  receipt: "🧾 Чек? Я прочитаю, что в нём, а вы отметите, кто что брал.",
  done: "Готово",
  undone: "Отменено. Долг снова такой, как был.",
  unlinked: "Этот человек больше не видит ваши сплиты.",
  tooLate: "Это уже невозможно.",

  tip: {
    title: "Поддержать Non Bank",
    description: "Спасибо людям, которые делают Non Bank. Это ничего не открывает: приложение остаётся бесплатным для всех.",
    label: "Спасибо",
    outdated: "Эта форма оплаты устарела. Откройте Non Bank и попробуйте ещё раз.",
    thanks: (n) => `⭐ Спасибо! Получено: ${zvezd(n)}. Это помогает Non Bank оставаться бесплатным для всех.\n\nОтправили по ошибке? /paysupport`,
    support: (days, link) =>
      "Звёзды для Non Bank — это спасибо: они ничего не открывают, и их можно получить назад. Отправьте /refund, и я верну " +
      `последнюю оплату, если с тех пор прошло не больше ${manyRu(days, { one: "# дня", other: "# дней" })}.\n\nВсё остальное об оплате: ${link}`,
    nothing: (days) =>
      `Возвращать нечего: за ${manyRu(days, { one: "последний # день", few: "последние # дня", many: "последние # дней", other: "последние # дня" })} звёзд от вас не было.`,
    already: "Секунду: я их уже возвращаю.",
    failed: (link) => `Сейчас вернуть не получилось. Попробуйте чуть позже или напишите нам: ${link}`,
    returned: (n) => `Готово: ${manyRu(n, { one: "# звезда возвращается", few: "# звезды возвращаются", many: "# звёзд возвращаются", other: "# звезды возвращаются" })} к вам.`,
  },

  files: {
    export: "📦 Ваши данные Non Bank, как вы просили.",
    copy: "📦 Копия ваших трат: такая приходит каждый месяц. Сохраните файл. Настройки → Импорт вернёт из него всё обратно.",
    other: "📤 Ваши сплиты в виде, который читает другое приложение. Откройте в нём импорт и выберите этот файл.",
  },
};
