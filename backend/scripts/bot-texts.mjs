// What Telegram shows of the bot before anyone has written to it: its page,
// the empty chat, the list of its commands. Telegram gives everyone the
// texts of their own language, and the ones under "" to whoever's language
// has none here. The languages are those the bot writes in
// (packages/server/src/words.ts), and so are the rules of each: names,
// whether the reader is "tú" or "vous", what a split is called.
//
// `about` is in the empty chat, up to 512 characters; `short` on the bot's
// page, up to 120.

// Telegram's terms want a bot that is paid in Stars to answer /paysupport.
const commands = (start, help, stickers, paysupport) => [
  { command: "start", description: start },
  { command: "help", description: help },
  { command: "stickers", description: stickers },
  { command: "paysupport", description: paysupport },
];

export const TEXTS = {
  "": {
    about: [
      "Split bills with friends: equally, by amounts, or item by item from a photo of the receipt.",
      "Non Bank remembers who owes whom, in any currency, and converts at the market rate.",
      "",
      "Got a receipt? Send a photo of it right here, and it opens in the app with its lines read.",
      "",
      "Your own expenses stay in your Telegram cloud: only you see them.",
    ].join("\n"),
    short: "Split bills with friends and see who owes whom, in any currency.",
    commands: commands("Open Non Bank", "How it works", "Stickers with your own cat", "Questions about a payment"),
  },
  de: {
    about: [
      "Teile Rechnungen mit Freunden: gleichmäßig, nach Beträgen oder Posten für Posten per Foto vom Beleg.",
      "Non Bank merkt sich, wer wem was schuldet, in jeder Währung, und rechnet zum Marktkurs um.",
      "",
      "Hast du einen Beleg? Schick einfach hier ein Foto davon, und er öffnet sich in der App, fertig gelesen.",
      "",
      "Deine eigenen Ausgaben bleiben in deiner Telegram-Cloud: Nur du siehst sie.",
    ].join("\n"),
    short: "Teile Rechnungen mit Freunden und sieh, wer wem was schuldet, in jeder Währung.",
    commands: commands("Non Bank öffnen", "So funktioniert’s", "Sticker mit deiner Katze", "Fragen zu einer Zahlung"),
  },
  es: {
    about: [
      "Reparte cuentas con amigos: a partes iguales, por importe o producto por producto, con la foto del recibo.",
      "Non Bank siempre sabe quién le debe a quién, en cualquier moneda, y convierte al cambio de mercado.",
      "",
      "¿Tienes un recibo? Envía una foto aquí mismo y se abrirá en la app con las líneas ya leídas.",
      "",
      "Tus gastos personales se quedan en tu nube de Telegram: solo los ves tú.",
    ].join("\n"),
    short: "Reparte cuentas con amigos y mira quién le debe a quién, en cualquier moneda.",
    commands: commands("Abrir Non Bank", "Cómo funciona", "Stickers con tu gato", "Dudas sobre un pago"),
  },
  fr: {
    about: [
      "Partagez les dépenses entre amis\u00a0: à parts égales, par montants, ou article par article à partir d’une photo du ticket.",
      "Non Bank retient qui doit combien à qui, dans toutes les devises, et convertit au cours du marché.",
      "",
      "Un ticket sous la main\u00a0? Envoyez sa photo ici même\u00a0: il s’ouvre dans l’appli, déjà lu.",
      "",
      "Vos dépenses perso restent dans votre cloud Telegram\u00a0: personne d’autre ne les voit.",
    ].join("\n"),
    short: "Partagez les dépenses entre amis et voyez qui doit combien à qui, dans toutes les devises.",
    commands: commands("Ouvrir Non Bank", "Comment ça marche", "Des stickers avec votre chat", "Une question sur un paiement"),
  },
  ru: {
    about: [
      "Делите счета с друзьями: поровну, по суммам или по позициям с фото чека.",
      "Non Bank помнит, кто кому должен, в любой валюте, и пересчитывает по рыночному курсу.",
      "",
      "Есть чек? Отправьте его фото прямо сюда, и он откроется в приложении уже прочитанным.",
      "",
      "Ваши личные траты остаются в вашем облаке Telegram: их видите только вы.",
    ].join("\n"),
    short: "Делите счета с друзьями и смотрите, кто кому должен, в любой валюте.",
    commands: commands("Открыть Non Bank", "Как это работает", "Стикеры с вашим котиком", "Вопрос об оплате"),
  },
};
