// What the bot says in Spanish: the same keys as the English in words.ts,
// where the rules every language is written by are.
//
// A past tense has no gender in Spanish («Mila cambió»), so a name can be
// the subject of most of it; what would agree with a person is said another
// way («ya no está entre tus amigos»). The reader is «tú». A payback is
// undone with «anular»: to «cancelar» a debt is, in much of America, to pay it.

import { plurals } from "./plurals.ts";
import type { Words } from "./words.ts";

const many = plurals("es");
const estrellas = (n: number) => many(n, { one: "# Estrella", other: "# Estrellas" });

export const es: Words = {
  locale: "es",
  someone: "Alguien",
  split: "sin nombre",
  plannedExpense: "un gasto programado",
  quote: (title) => `«${title}»`,

  open: "Abrir",
  openApp: "Abrir Non Bank",
  settleUp: "Saldar cuentas",
  splitIt: "Repartir",
  notThem: "No es esa persona",
  wrong: "Es un error",

  added: (emoji, who, title, total) => `${emoji} ${who} te añadió al reparto ${title}: ${total} en total.`,
  repeated: (who, title, total) => `🔁 Vuelve el reparto ${title}, de ${who}: ${total} en total.`,
  repeatedOwn: (title, total) => `🔁 El reparto ${title} se añadió otra vez: ${total} en total.`,
  plannedOwn: (emoji, title, total) => `${emoji} Ya está el reparto ${title} que programaste: ${total} en total.`,
  edited: (who, title, news) => `✏️ ${who} cambió el reparto ${title}${news}.`,
  news: {
    total: (before, after) => `: ${before} → ${after}`,
    title: (was) => `, antes ${was}`,
    shares: ": ahora las partes son otras",
    payer: ": pagó otra persona",
  },
  deleted: (who, title) => `🗑 ${who} eliminó el reparto ${title}.`,
  restored: (who, title) => `↩️ ${who} recuperó el reparto ${title}.`,
  removed: (who, title) => `${who} te sacó del reparto ${title}.`,
  youOwe: (sum) => `Debes ${sum}.`,
  youGetBack: (sum) => `Te deben ${sum}.`,

  paidYouBack: (who, amount) => `💸 ${who} te pagó ${amount}.`,
  markedPaid: (who, amount) => `✅ ${who} anotó tu pago de ${amount}.`,
  payback: {
    cancelled: (who, amount) => `↩️ ${who} anuló el pago de ${amount}. La deuda vuelve a ser la de antes.`,
    restored: (who, amount) => `↩️ ${who} recuperó el pago de ${amount}. Vuelve a contar.`,
    turned: (who, amount, got) => `✏️ ${who} cambió el sentido de un pago: ahora son ${amount} ${got ? "que te pagaron" : "que pagaste tú"}.`,
    total: (who, got, before, amount) => `✏️ ${who} cambió el importe ${got ? "del pago que recibiste" : "de tu pago"}: ${before} → ${amount}.`,
    day: (who, amount, got) => `✏️ ${who} cambió la fecha ${got ? `del pago de ${amount} que recibiste` : `de tu pago de ${amount}`}.`,
    something: (who, amount, got) => `✏️ ${who} cambió algo ${got ? `del pago de ${amount} que recibiste` : `de tu pago de ${amount}`}.`,
  },
  webPaid: (name, amount, to, title) =>
    `💸 ${name} marcó en la página web que ${to === null ? `te pagó ${amount}` : `le pagó ${amount} a ${to}`} por ${title === null ? "los repartos en común" : `el reparto ${title}`}.`,

  reminder: (emoji, what) => `${emoji} Hoy toca: ${what}.`,
  joined: (who, name) => `👋 ${who} se unió${name === null ? "" : ` como ${name}`} y ya ve los repartos en común.`,
  nudge: (who, sum) => `👋 ${who} te recuerda que debes ${sum}.`,
  imported: (who, count) => `📥 ${who} trajo su historial de otra app, con ${many(count, {
    one: "# reparto en el que participas. Ya está",
    other: "# repartos en los que participas. Ya están",
  })} en tu lista.`,
  planStopped: (emoji, title, who) => `${emoji} El reparto ${title} ya no se añadirá automáticamente: ${who} lo detuvo.`,
  planLeft: (emoji, title, name) => `${emoji} El reparto ${title} ya no se añadirá automáticamente: ${name} eliminó su cuenta.`,
  planUnfriended: (emoji, title) => `${emoji} El reparto ${title} ya no se añadirá automáticamente: alguien que participa ya no está entre tus amigos.`,

  start: (name) =>
    `¡Hola, ${name}! Non Bank reparte cuentas entre amigos: a partes iguales, por importe ` +
    "o producto por producto, con la foto del recibo. Siempre sabe quién le debe a quién, en cualquier moneda.\n\n" +
    "¿Tienes un recibo? Envíame una foto aquí mismo y te lo leo.",
  help:
    "Abre la app, toca + y añade un reparto. Desde ahí, envíalo a tus amigos: abren el enlace, eligen su nombre " +
    "y ven su parte. Te escribo aquí cuando alguien te añade a un reparto, lo cambia o te paga.\n\n" +
    "Si envías a este chat la foto de un recibo, la app se abre con las líneas ya leídas: un toque y dices qué es de quién.",
  receipt: "🧾 ¿Un recibo? Yo lo leo y tú dices qué es de quién.",
  done: "Listo",
  undone: "Anulado. La deuda vuelve a ser la de antes.",
  unlinked: "Esa persona ya no ve tus repartos.",
  tooLate: "Esto ya no es posible.",

  tip: {
    title: "Apoya a Non Bank",
    description: "Un gracias a quienes hacen Non Bank. No desbloquea nada: la app sigue siendo gratis para todos.",
    label: "Gracias",
    outdated: "Este formulario de pago ya no es válido. Abre Non Bank e inténtalo otra vez.",
    thanks: (n) => `⭐ ¡Gracias! Recibimos ${estrellas(n)}: eso ayuda a que Non Bank siga siendo gratis para todos.\n\n¿Fue un error? /paysupport`,
    support: (days, link) =>
      "Las Estrellas enviadas a Non Bank son un agradecimiento: no desbloquean nada y puedes recuperarlas. Envía /refund y te devolveré " +
      `tu último pago, si es de los últimos ${days} días.\n\nPara cualquier otra cosa sobre un pago: ${link}`,
    nothing: (days) => `No hay nada que devolver: no enviaste Estrellas en los últimos ${days} días.`,
    already: "Un momento: ya las estoy devolviendo.",
    failed: (link) => `Ahora no pude devolverlas. Inténtalo más tarde o escríbenos: ${link}`,
    returned: (n) => `Listo: te devolví ${estrellas(n)}.`,
  },

  files: {
    export: "📦 Tus datos de Non Bank, como pediste.",
    copy: "📦 Una copia de tus gastos personales: llega una cada mes. Guarda el archivo. Ajustes → Importar lo recupera todo.",
    other: "📤 Tus repartos, en un archivo para otra app. Abre allí la importación y elige este archivo.",
  },
};
