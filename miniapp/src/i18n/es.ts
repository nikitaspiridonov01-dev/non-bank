// Español. The same shape as en.ts, which the compiler holds it to.
//
// The user is "tú", in a Spanish that is at home in Spain and in Latin
// America alike: no "vosotros", so the user and a friend together are never
// a "you" ("los repartos en común"). Nobody knows whether either is a he or
// a she, so nothing agrees with them: a verb says it ("Mila ya no
// participa") or the thing does ("todo saldado"). A payback is undone with
// "anular", because to "cancelar" a debt is, in much of America, to pay it.

import { type Family, networksOf } from "@nonbank/core/chains";
import type { Strings } from "./en.ts";
import type { Language } from "./index.ts";
import { KINDS } from "./kinds.es.ts";
import type { PartWords } from "./parts.ts";
import { joined, plurals } from "./plurals.ts";

const many = plurals("es");

/** The user where a name could stand: what `nameOf` gives for them (`you` below). */
const YOU = "Tú";
/** The user as the one something is done for (`toYou` below). */
const TO_YOU = "ti";
const isYou = (who: string) => who === YOU || who === TO_YOU;

const TODAY = "Hoy";
const YESTERDAY = "Ayer";
const TOMORROW = "Mañana";

/** A text in the middle of a sentence: "Cada mes" → "cada mes". */
const inside = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const NEAR = [TODAY, YESTERDAY, TOMORROW].map(inside);
/** A day in the middle of a sentence: "Mañana" → "mañana", "dom, 20 dic" → "el dom, 20 dic". */
const on = (day: string) => (NEAR.includes(inside(day)) ? inside(day) : `el ${inside(day)}`);

const splitsOf = (n: number) => many(n, { one: "# reparto", other: "# repartos" });
const expensesOf = (n: number) => many(n, { one: "# gasto", other: "# gastos" });
const itemsOf = (n: number) => many(n, { one: "# producto", other: "# productos" });
const friendsOf = (n: number) => many(n, { one: "# amigo", other: "# amigos" });
const peopleOf = (n: number) => many(n, { one: "# persona", other: "# personas" });

const CATEGORIES = {
  groceries: "Supermercado", food: "Comida", transport: "Transporte", rent: "Alquiler", utilities: "Luz y agua", subscription: "Suscripciones",
  entertainment: "Diversión", hotel: "Alojamiento", fashion: "Ropa", healthcare: "Salud", electronics: "Tecnología", maintenance: "Reparaciones",
  education: "Educación", family: "Familia", pet: "Mascotas", gift: "Regalos", salary: "Sueldo", investments: "Inversiones", general: "Otros",
};

/**
 * "My groceries": what an expense is called until it has a name. "Mi" or
 * "mis" depends on the word after it, so the app's own categories have
 * their phrases here; one without a phrase, and any the user made, goes by
 * its name alone.
 */
const MINE: Readonly<Record<string, string>> = {
  [CATEGORIES.groceries]: "Mis compras", [CATEGORIES.food]: "Mi comida", [CATEGORIES.transport]: "Mi transporte", [CATEGORIES.rent]: "Mi alquiler",
  [CATEGORIES.subscription]: "Mis suscripciones", [CATEGORIES.entertainment]: "Mi diversión",
  [CATEGORIES.hotel]: "Mi alojamiento", [CATEGORIES.fashion]: "Mi ropa", [CATEGORIES.healthcare]: "Mi salud", [CATEGORIES.electronics]: "Mi tecnología",
  [CATEGORIES.maintenance]: "Mis reparaciones", [CATEGORIES.education]: "Mis estudios", [CATEGORIES.family]: "Mi familia", [CATEGORIES.pet]: "Mis mascotas",
  [CATEGORIES.gift]: "Mis regalos", [CATEGORIES.salary]: "Mi sueldo", [CATEGORIES.investments]: "Mis inversiones",
};

const es: Strings = {
  locale: "es",
  weekdays: "narrow",
  appName: "Non Bank",
  you: YOU,
  toYou: TO_YOU,
  someone: "Alguien",
  done: "Listo",
  cancel: "Cancelar",
  save: "Guardar",
  undo: "Deshacer",
  close: "Cerrar",
  back: "Atrás",
  next: "Siguiente",
  add: "Añadir",
  edit: "Editar",
  remove: "Quitar",
  delete: "Eliminar",
  erase: "Borrar",
  calc: {
    operators: { "+": "Más", "-": "Menos", "*": "Por", "/": "Dividido entre" },
    asPercent: (sum) => `¿${sum}?`,
    equals: "Igual a",
  },
  tryAgain: "Reintentar",
  later: {
    title: "Sin conexión",
    note: "No se pudo cargar esta pantalla. Inténtalo de nuevo, o cierra la app y vuelve a abrirla.",
  },
  today: TODAY,
  yesterday: YESTERDAY,
  tomorrow: TOMORROW,
  nothingFound: "Sin resultados",
  copied: (what) => `Copiado: ${what}`,
  repeats: "Se repite",
  byPhone: "Pagado con Apple Pay",
  howMuch: "¿Cuánto?",
  unsent: {
    mark: "Sin enviar",
    refusedMark: "No se pudo enviar",
    waiting: "Guardado en este teléfono. Se enviará al servidor en cuanto haya conexión.",
    refused: "El servidor no pudo guardarlo. Cámbialo y guárdalo otra vez, o elimínalo.",
    failing: "El servidor no respondió en varios intentos. Esto se queda en este teléfono hasta que responda.",
    tryNow: "Enviar ahora",
    sent: "Enviado",
  },
  notCounted: (codes) => `${codes} sin contar: no hay cotización`,
  time: {
    units: { days: "Días", weeks: "Semanas", months: "Meses" },
    count: {
      days: (n) => many(n, { one: "# día", other: "# días" }),
      weeks: (n) => many(n, { one: "# semana", other: "# semanas" }),
      months: (n) => many(n, { one: "# mes", other: "# meses" }),
    },
  },
  people: peopleOf,

  create: { title: "Añadir" },

  home: {
    getBack: "Te deben",
    owe: "Debes",
    square: "Todo saldado",
    hello: (name) => `¡Hola, ${name}!`,
    nothingYet: "Aún sin deudas",
    squareNote: "Nadie le debe nada a nadie. Disfrútalo.",
    friends: "Amigos",
    allFriends: "Todos los amigos",
    groups: "Grupos",
    restOfFriends: (debts, settled) =>
      [debts > 0 ? many(debts, { one: "# deuda más", other: "# deudas más" }) : "", settled > 0 ? `${settled} sin deudas` : ""].filter(Boolean).join(" · "),
    findFriend: "Buscar amigos",
    owesYou: "te debe",
    youOwe: "debes",
    owedToYou: "te deben",
    more: (n) => `${friendsOf(n)} más`,
    settled: "todo saldado",
    offline: "Sin conexión. Esto es lo último que guardó este dispositivo.",
    offlineKept: (n) => many(n, {
      one: "Sin conexión. # reparto está guardado en este teléfono y se enviará después.",
      other: "Sin conexión. # repartos están guardados en este teléfono y se enviarán después.",
    }),
    sending: (n) => many(n, { one: "Se está enviando # reparto al servidor.", other: "Se están enviando # repartos al servidor." }),
    refused: (n) => many(n, { one: "No se pudo enviar # reparto. Ábrelo para ver qué hacer.", other: "No se pudieron enviar # repartos. Ábrelos para ver qué hacer." }),
    notLoaded: "No se cargaron tus repartos",
    pet: "Acariciar a tu gato",
    began: "Aquí empezó todo",
  },

  welcome: {
    question: "¿Quién debe qué?",
    friend: "Amigo",
    tag: "Pruébalo",
    story: (amount) => `Un amigo te debía ${amount} de la pizza y acaba de pagarte.`,
    slide: "Desliza para saldar",
    hide: "Ocultar el ejemplo",
    done: "¡Saldado!",
    doneNote: "Así de fácil. Las deudas de verdad se saldan igual.",
    start: "Empieza por",
    scan: ["Escanear un recibo", "Fotografíalo y marca qué es de quién"],
    split: ["Repartir una cuenta", "Por igual, por importe o porcentaje"],
    own: ["Anotar mis gastos", "Es privado: se queda en tu Telegram"],
    tip: "También puedes enviar la foto de un recibo al chat con el bot: se abrirá aquí, lista para repartir.",
  },

  split: {
    paid: (who) => (isYou(who) ? "Pagaste tú" : `Pagó ${who}`),
    paidWord: "pagado",
    // Said between two names, and either may be the user's: no verb goes with both.
    to: "deuda con",
    gone: "Este reparto ya no existe",
    goneNote: "Alguien lo eliminó o te sacó de él.",
    deleteAsk: "¿Eliminar este reparto?",
    showAll: "Ver todo",
    severalPaid: (n) => many(n, { one: "Pagó # persona", other: "Pagaron #" }),
    youLent: "te deben",
    youBorrowed: "debes",
    lent: (sum) => `te deben ${sum}`,
    owe: (sum) => `debes ${sum}`,
    even: "sin deuda",
    notYours: "sin ti",
    paidBack: (from, to) => (isYou(from) ? `Le pagaste a ${to}` : isYou(to) ? `${from} te pagó` : `${from} le pagó a ${to}`),
    paidFor: (from, to) => `${isYou(from) ? "Pagaste" : `${from} pagó`} por ${isYou(to) ? TO_YOU : to}`,
    // Between two cats, and the first may be the user's: a gerund goes with "Tú" and with a name.
    paidForWord: "pagando por",
    payback: "Pago de deuda",
    shares: "Quién debe qué",
    stand: {
      lent: (sum) => `Te deben ${sum}`,
      borrowed: (sum) => `Debes ${sum}`,
      even: "Aquí no debes nada",
      none: "No participas en este reparto",
    },
    mode: {
      equal: (n) => (n === 2 ? "A medias" : `A partes iguales entre ${n}`),
      amounts: (n) => `Por importe entre ${n}`,
      items: (n) => `Por productos entre ${n}`,
      percent: (n) => `Por porcentaje entre ${n}`,
      parts: (n) => `Por partes entre ${n}`,
      time: (n) => `Por tiempo entre ${n}`,
      one: (who) => `Todo es para ${isYou(who) ? TO_YOU : who}`,
      mine: "Todo es tuyo",
    },
    partOf: (percent) => `${percent} de la cuenta`,
    partsOf: (parts, all) => many(parts, { one: `# parte de ${all}`, other: `# partes de ${all}` }),
    timeOf: (count, whole) => `${count} de ${whole}`,
    // "Los 31 días", "las 4 semanas": the word after the number decides the one before it.
    allTime: (count) => (/^1\s/.test(count) ? count : `${count.includes("semana") ? "las" : "los"} ${count}`),
    share: "Parte",
    part: {
      owes: (whom, sum) => `Le debe ${sum} a ${whom}`,
      owesYou: (sum) => `Te debe ${sum}`,
      youOwe: (whom, sum) => `Le debes ${sum} a ${whom}`,
      theyOweYou: (who, sum) => `${who} te debe ${sum}`,
      theyOwe: (who, whom, sum) => `${who} le debe ${sum} a ${whom}`,
      back: (sum) => `Le deben ${sum}`,
      youBack: (sum) => `Te deben ${sum}`,
      even: "Aquí no debe nada",
      paid: (sum) => `pagado: ${sum}`,
    },
    receipt: "Recibo",
    wholeReceipt: (n) => many(n, { one: "Recibo completo, # línea", other: "Recibo completo, # líneas" }),
    among: (n) => `${n} grupos`,
    moreLines: (n) => many(n, { one: "# línea más", other: "# líneas más" }),
    history: "Historial",
    service: { fee: "Servicio", tip: "Propina", discount: "Descuento", markup: "Recargo" },
    line: {
      sharedBy: (people) => `entre ${people}`,
      part: (mine, whole) => `${mine} de ${many(whole, { one: "# parte", other: "# partes" })}`,
      way: {
        equal: (people) => `A partes iguales entre ${people}`,
        parts: "Por partes",
        percent: "Por porcentaje",
        items: "En proporción a los productos de cada uno",
      },
      open: (line) => `Cómo se repartió «${line}»`,
      byItems: "En proporción a los productos",
      equally: (who) => `${who}, por igual`,
      everyone: "Todos, por igual",
      only: (who) => `Solo ${isYou(who) ? inside(YOU) : who}`,
      nobody: "Aún nadie",
    },
    send: "Enviar a amigos",
    sendText: (title) => `Reparto «${title}» en Non Bank. Ábrelo para ver tu parte.`,
    waiting: (names) => `Aún sin acceso: ${names}`,
    sendIn: "Enviar por Telegram",
    webLink: "¿Sin Telegram?",
    linkCopied: "Enlace copiado. Se abre en cualquier navegador.",
    deleted: "Reparto eliminado",
    deleteFor: "Desaparecerá para todos los participantes.",
    cancelPayback: "Esto no pasó",
    cancelAsk: "¿Anular este pago?",
    cancelNote: "La deuda volverá a ser la de antes, también para la otra persona.",
    cancelYes: "Anular",
    cancelNo: "Dejarlo así",
    created: (who) => (isYou(who) ? "Lo añadiste" : `${who} lo añadió`),
    changed: (who) => (isYou(who) ? "Lo cambiaste" : `${who} lo cambió`),
    removed: (who) => (isYou(who) ? "Lo eliminaste" : `${who} lo eliminó`),
    restored: (who) => (isYou(who) ? "Lo recuperaste" : `${who} lo recuperó`),
    change: {
      title: (before, after) => `Nombre: ${before} → ${after}`,
      total: (before, after) => `Total: ${before} → ${after}`,
      amount: (before, after) => `Importe: ${before} → ${after}`,
      currency: (before, after) => `Moneda: ${before} → ${after}`,
      payer: (before, after) => `Quién pagó: ${before} → ${after}`,
      date: (before, after) => `Fecha: ${before} → ${after}`,
      owed: (who, before, after) => `${who}: ${before} → ${after}`,
      paid: (who, before, after) => `${isYou(who) ? "Pagaste" : `${who} pagó`}: ${before} → ${after}`,
      joined: (who) => (isYou(who) ? "Ahora participas" : `${who} ahora participa`),
      left: (who) => (isYou(who) ? "Ya no participas" : `${who} ya no participa`),
      lines: "Qué es de quién",
      weights: {
        percent: "Reparto: ahora por porcentaje", parts: "Reparto: ahora por partes", time: "Reparto: ahora por tiempo", amounts: "Reparto: ahora por importe",
      },
      web: "En la página web, sin Telegram",
      other: "Detalles",
    },
    conflict: "Alguien acaba de cambiar este reparto. Revísalo e inténtalo de nuevo.",
  },

  compose: {
    new: "Nuevo reparto",
    expense: "Gasto",
    income: "Ingreso",
    titleHint: "¿Qué fue?",
    titleEdit: "Nombre y nota",
    noteHint: "Una nota, si hace falta",
    before: "Nombres ya usados",
    who: "Quién participa",
    scan: "Escanear un recibo",
    addOwn: "Añadir como gasto personal",
    addIncome: "Añadir como ingreso",
    split: (amount) => `Repartir ${amount}`,
    fromReceipt: "El importe sale del recibo",
    editItems: (n) => `${itemsOf(n)}, toca para editar`,
    category: "¿De qué tipo es?",
    guessing: "Eligiendo categoría…",
    guessed: "según el nombre",
    keys: "Volver a los números",
    paidFor: (who, whom) => `${isYou(who) ? "Pagaste" : `${who} pagó`} por ${isYou(whom) ? TO_YOU : whom}`,
    slides: {
      in: { name: "Ingreso", line: "Dinero que entró" },
      own: { name: "Gasto personal", line: "Anota tu gasto o desliza para repartirlo" },
      equal: { name: "Partes iguales", line: "Elige quién participa" },
      items: { name: "Por productos", line: "Elige qué es de quién" },
      amounts: { name: "Partes desiguales", line: "Elige quién participa" },
      for: { name: "Pagar por alguien", line: "Elige quién pagó y por quién" },
    },
    again: { equal: "Confirma quién participa", items: "Confirma qué es de quién", amounts: "Confirma la parte de cada uno", for: "Confirma quién pagó y por quién" },
    itemsScan: "Escanea un recibo para asignarlos",
    ways: {
      equal: (paid, people) => `${paid} · partes iguales · ${peopleOf(people)}`,
      amounts: (paid, people) => `${paid} · por importe · ${peopleOf(people)}`,
      percent: (paid, people) => `${paid} · por porcentaje · ${peopleOf(people)}`,
      parts: (paid, people) => `${paid} · por partes · ${peopleOf(people)}`,
      time: (paid, people) => `${paid} · por tiempo · ${peopleOf(people)}`,
      items: (paid, people) => `${paid} · por productos · ${peopleOf(people)}`,
    },
    saveAs: {
      in: "Guardar como ingreso", own: "Guardar como gasto personal", equal: "Guardar a partes iguales", items: "Guardar por productos",
      amounts: "Guardar a partes desiguales", for: "Guardar pago por alguien",
    },
    problems: {
      people: "Elige quién participa",
      unassigned: (n) => `${itemsOf(n)} sin asignar`,
      owedUnset: "Indica la parte de cada uno",
      owed: (total) => `Las partes no suman ${total}`,
      paid: (total) => `Lo pagado no suma ${total}`,
    },
    leave: "¿Salir sin guardar?",
    leaveNote: "Se perderá lo que escribiste.",
    leaveYes: "Salir",
    leaveNo: "Seguir editando",
    mine: "¿Dejarlo como gasto personal?",
    mineNote: "El reparto desaparecerá para los demás.",
    mineYes: "Hacerlo personal",
  },

  flow: {
    recent: "Recientes",
    step: (n, of) => `Paso ${n} de ${of}`,
    next: "Continuar",
    confirm: "Confirmar",
    people: {
      title: "Con quién repartir",
      note: {
        equal: "Según cuántas personas sean, calculamos cuánto debe cada una.",
        items: "Después dices qué es de quién.",
        amounts: "Después dices cuánto le toca a cada uno.",
      },
      add: "Añadir a alguien",
      newName: "¿Cómo se llama?",
      all: "Marcar a todos",
      none: "Desmarcar a todos",
      notHere: "aún no está aquí",
      hint: "Para esto no hace falta tener Telegram: con tu enlace, cada persona elige su nombre y ve su parte.",
      ruled: "Este grupo añade por sí solo los repartos así. Se cambia en la página del grupo.",
      selected: peopleOf,
    },
    shares: { title: "¿Cuánto le toca a cada uno?" },
    units: { label: "Repartir por", amounts: "Importe", percent: "Porcentaje", parts: "Partes", time: "Tiempo" },
    time: {
      whole: "Duración total",
      in: "Se cuenta en",
      same: "Todo el tiempo, o pon menos",
      back: "Poner todo el tiempo",
      one: {
        days: (amount, exact) => `1 día ${exact ? "=" : "≈"} ${amount} por persona`,
        weeks: (amount, exact) => `1 semana ${exact ? "=" : "≈"} ${amount} por persona`,
        months: (amount, exact) => `1 mes ${exact ? "=" : "≈"} ${amount} por persona`,
      },
      none: "Escribe cuánto duró",
    },
    parts: {
      count: (n) => many(n, { one: "# parte", other: "# partes" }),
      one: (amount, exact) => `1 parte ${exact ? "=" : "≈"} ${amount}`,
      none: "Dale una parte a alguien",
      more: "Una parte más",
      fewer: "Una parte menos",
    },
    paid: { title: "¿Cuánto pagó cada uno?", label: "Lo que pagaron", evenly: "Por igual" },
    amounts: {
      upTo: (total) => `Escribe hasta ${total}`,
      left: (amount) => `Faltan ${amount}`,
      over: (amount) => `Sobran ${amount}`,
      even: "Cuadra",
      reset: "Restablecer",
      exceeds: "Supera el gasto",
      exceedsNote: (over, from, to) => `Son ${over} más de lo gastado. ¿Cambiar el total de ${from} a ${to}?`,
      exceedsYes: (total) => `Cambiar a ${total}`,
      exceedsNo: "Volver y corregir",
    },
    items: {
      which: (who) => `¿Qué le toca a ${who}?`,
      whichYou: "¿Qué te toca a ti?",
      note: "Marca todo lo suyo, también lo compartido.",
      noteYou: "Marca todo lo tuyo, también lo compartido.",
      count: (n, of) => `${n} de ${of} marcados`,
      all: "Marcar todo",
      none: "Desmarcar todo",
      skip: "Omitir a esta persona",
      orphans: (n) => many(n, { one: "# producto sigue sin asignar", other: "# productos siguen sin asignar" }),
      share: (line) => `Cómo se reparte «${line}»`,
      byParts: "por partes",
      byPercent: "por porcentaje",
    },
    line: {
      note: "Quién lo comparte y cómo.",
      label: "Se reparte",
      items: "Productos",
      even: "Igual",
      itemsNote: "Se reparte entre todos en proporción a sus productos.",
      nobody: "Marca quién lo comparte",
      done: "Listo",
    },
    review: {
      title: "Revisa el reparto",
      note: "Toca un nombre para ver qué incluye su parte.",
      items: itemsOf,
      receipt: "Recibo completo",
      receiptNote: (n) => many(n, { one: "# línea y de quién es", other: "# líneas y de quién es cada una" }),
    },
    payer: {
      title: "Quién pagó",
      note: "Elige quién adelantó el dinero.",
      more: "Otra persona o varias",
    },
    payers: {
      title: "Quiénes pagaron",
      note: "Marca a todos los que pagaron. Deben menos: ya cubrieron una parte.",
    },
    for: {
      payer: "Quién paga",
      payerNote: "Elige quién lo paga.",
      other: "Para quién es",
      otherNote: "Esa persona deberá el total.",
    },
  },

  receipt: {
    title: "Recibo",
    bought: "Fecha del recibo",
    items: itemsOf,
    total: "Total",
    add: "Añadir línea",
    extra: "Propina o recargo",
    type: "Escribir los productos",
    remove: "Quitar el recibo",
    removed: "Se quitó el recibo",
    charges: "Se reparte entre todos en proporción",
    mismatch: (lines, total) => `Las líneas suman ${lines}, pero el recibo dice ${total}. Revisa los precios.`,
    friends: "¿Repartir con amigos?",
    line: {
      // Five kinds stand in one row, too narrow for "Producto".
      name: "Nombre", item: "Ítem", new: "Nueva línea",
      kind: "Qué es esta línea",
      markupHint: "Recargo: tarjeta, banco…",
      unit: "Valor en",
      of: (part, whole) => `${part} de ${whole}`,
    },
  },

  scan: {
    title: "Escanear un recibo",
    camera: "Tomar una foto",
    gallery: "Elegir de la galería",
    sample: "Probar con un ejemplo",
    reading: "Leyendo el recibo",
    readingNotes: ["Suele tardar unos diez segundos", "Un recibo largo tarda un poco más", "Seguimos leyendo: puede tardar hasta un minuto"],
    found: (n) => many(n, { one: "# línea encontrada", other: "# líneas encontradas" }),
    failed: "No se pudo leer el recibo",
    failedNote: "Prueba otra vez con más luz y el recibo entero en la foto, o escribe las líneas.",
    offline: "Sin conexión",
    offlineNote: "No se pudo enviar la foto. Prueba otra vez cuando haya conexión, o escribe las líneas.",
    limit: "No quedan escaneos por hoy",
    limitNote: (when) => `Habrá más ${on(when)}. Mientras tanto, puedes escribir las líneas.`,
    limitSoon: "mañana",
    busy: "El lector no responde",
    busyNote: "No es por tu foto. Prueba otra vez en un minuto, o escribe las líneas.",
    empty: "No hay líneas en esta foto",
    emptyNote: "¿Es un recibo? Prueba otra vez con el recibo entero en la foto, o escribe las líneas.",
    fetching: "Trayendo tu foto del chat",
    gone: "Esa foto ya no está",
    goneNote: "El botón que lleva debajo funciona un día. Envía la foto otra vez al bot o toma una aquí.",
    note: "Hasta tres fotos de un mismo recibo",
  },

  friend: {
    owesYou: (who) => `${who} te debe`,
    youOwe: (who) => `Le debes a ${who}`,
    and: "y",
    settled: "Todo saldado",
    settle: "Saldar",
    remind: "Recordar",
    reminded: (who) => `${who} recibirá un mensaje del bot`,
    remindedAlready: "Ya se lo recordaste hace poco. Espera un par de días.",
    invite: "Invitar",
    inviteNote: (who) => `${who} aún no está en Non Bank. Envía un enlace para que vea los repartos en común.`,
    webLink: "¿Sin Telegram? Todo en el navegador",
    linkText: "Todo lo que hemos repartido en Non Bank y cómo van las cuentas.",
    together: "Repartos en común",
    rename: "Cambiar nombre",
    removed: (who) => `Quitaste a ${who}`,
    inUse: "Participa en un reparto o en un grupo compartido. Primero quita a esa persona de ahí.",
    nothing: "Aún nada en común",
    new: "Añadir a alguien",
    newNote: "Basta con un nombre. Su gato será gris hasta que esa persona abra un enlace tuyo en Telegram.",
    noName: "?",
    pay: (who) => `Cómo pagarle a ${who}`,
    note: "Tu nota",
    payCopied: "datos de pago",
    noteCopied: "nota",
  },

  settle: {
    title: "Saldar cuentas",
    iPay: "Pago yo",
    theyPay: (who) => `Paga ${who}`,
    slidePay: (who) => `Desliza para pagar a ${who}`,
    slideGot: (who) => `Desliza cuando ${who} pague`,
    paid: (who) => `Le pagaste a ${who}`,
    got: (who) => `${who} te pagó`,
    note: "Se anota al momento. La otra persona recibirá un mensaje y podrá anular el pago.",
    all: {
      chip: (n) => (n === 2 ? "Ambas deudas" : `Las ${n} deudas`),
      closes: (n) => `Salda por completo ${n === 2 ? "ambas" : `las ${n}`} deudas`,
      rate: "Sumadas al cambio de mercado",
      between: () => "Compensadas entre sí al cambio de mercado",
      even: "Desliza para quedar en paz",
      done: (who) => `Todo saldado con ${who}`,
    },
    after: {
      then: "Con esto",
      square: "todo saldado",
      squareIn: (currency) => `todo saldado en ${currency}`,
      theyStill: (who) => `${who} aún te deberá`,
      they: (who) => `${who} te deberá`,
      iStill: (who) => `Aún le deberás a ${who}`,
      i: (who) => `Le deberás a ${who}`,
    },
    change: "Editar pago",
    iPaid: "Pagué yo",
    theyPaid: (who) => `Pagó ${who}`,
    changeNote: "La otra persona recibirá un mensaje sobre el cambio.",
    changed: "Pago editado",
    counts: (sum) => `Cuenta como ${sum}`,
    rate: (one, other) => `Cambio de mercado: ${one} ≈ ${other}`,
    wallet: {
      pay: "Billetera de Telegram",
      atRate: (sum) => `${sum} al cambio actual`,
      sent: "¿Ya lo enviaste? Desliza la moneda para anotarlo: desde aquí no se ve la transferencia.",
      slide: "Desliza una vez enviado",
      outside: "Telegram abre aquí su billetera, con el importe ya puesto",
    },
  },

  expenses: {
    spent: (month) => `Gastado en ${inside(month)}`,
    earned: (amount) => `Ingresos: ${amount}`,
    planned: "Próximos",
    search: "Buscar",
    all: "Todo",
    emptyMonth: "Nada ese mes",
    deleted: "Gasto eliminado",
    deleteAsk: "¿Eliminar este gasto?",
    deleteIncomeAsk: "¿Eliminar este ingreso?",
    deleteNote: "Desaparecerá de tu lista y del total del mes.",
    deleteRepeatAsk: "¿Eliminar este gasto que se repite?",
    deleteRepeatNote: "Ya no se añadirá más. Lo que ya se añadió se queda.",
    inDays: (n) => many(n, { one: "en # día", other: "en # días" }),
  },

  expense: {
    split: "Repartir con amigos",
    planned: (day) => `Programado para ${on(day)}`,
    kind: "Categoría",
    mine: { of: (category) => MINE[category] ?? category, expense: "Mi gasto", income: "Mi ingreso" },
    plain: "Solo tuyo: nadie más lo ve.",
    plainIncome: "Un ingreso tuyo: nadie más lo ve.",
    gone: "Este gasto ya no existe",
    goneNote: "Se eliminó aquí o en otro dispositivo.",
  },

  repeat: {
    title: "Repetir",
    never: "No se repite",
    day: "Cada día",
    week: (day) => `Cada ${inside(day)}`,
    month: (day) => `El día ${day} de cada mes`,
    year: (date) => `Cada año, el ${date}`,
    short: { day: "Cada día", week: "Cada semana", month: "Cada mes", year: "Cada año" },
    remind: "El bot te lo recordará ese día",
  },

  plan: {
    ahead: "Ese día se añadirá solo. El bot avisará a todos los participantes.",
    next: (day) => `Este, ahora. El siguiente se añadirá ${on(day)}`,
    planned: (day) => `Programado: se añadirá ${on(day)}`,
    repeats: (day) => `Se repite: el primero se añadirá ${on(day)}`,
    changed: (day) => `Guardado: el siguiente se añadirá ${on(day)}`,
    ended: "Ya no se añadirá más",
    deleteAsk: "¿Eliminar este reparto programado?",
    deleteNote: "Ya no se añadirá más. Los repartos ya añadidos se quedan.",
    split: "reparto",
    card: {
      repeats: (how) => `Se repite ${inside(how)}`,
      title: "Se añade solo",
      mine: "Programaste este reparto para que se repita. Cada uno se añade en su día y el bot avisa a todos los participantes.",
      theirs: (who) => `${who} programó este reparto para que se repita. Cada uno se añade en su día. Cualquier participante puede detenerlo.`,
      edit: "Editar los siguientes",
      stop: "Dejar de repetir",
      stopped: "No se volverá a añadir",
    },
  },

  categories: CATEGORIES,

  category: {
    title: "Categorías",
    settingsNote: "Añadir, cambiar o quitar",
    add: "Nueva",
    new: "Nueva categoría",
    find: "Buscar",
    findOne: "Buscar una categoría",
    edit: "Categoría",
    name: "Nombre",
    picture: "Imagen",
    ownPicture: "Busca o escribe un emoji",
    groups: {
      food: "Comida y bebida", travel: "Viajes y lugares", activities: "Actividades", objects: "Objetos", nature: "Animales y naturaleza",
      smileys: "Caritas", people: "Personas", symbols: "Símbolos", flags: "Banderas",
    },
    taken: "Ya hay una categoría con este nombre",
    pictureTaken: "Otra categoría ya tiene esta imagen. Elige una distinta.",
    deleted: (title) => `Se quitó «${title}»`,
    note: (general) => `Si quitas una categoría, sus gastos se quedan y cuentan como «${general}».`,
  },

  tip: {
    row: "Dar las gracias",
    rowNote: "Con Estrellas de Telegram, si te gusta Non Bank",
    title: "¿Te gusta Non Bank?",
    text: "Es gratis y no tiene anuncios. Si te ahorra discusiones por las cuentas, con Estrellas de Telegram puedes dar las gracias a quienes lo hacen.",
    send: (stars) => `Enviar ${many(stars, { one: "# Estrella", other: "# Estrellas" })}`,
    note: "Es una donación, sin nada a cambio.",
    thanks: "¡Gracias!",
    came: (stars) => `${many(stars, { one: "# Estrella ayuda", other: "# Estrellas ayudan" })} a que Non Bank siga siendo gratis para todos.`,
    failed: "Telegram no aceptó el pago. No se envió nada.",
  },

  account: {
    name: "Tu nombre",
    nameHint: "Como en Telegram",
    nameNote: "Tus amigos lo ven en los repartos y en los mensajes del bot. Déjalo vacío para usar tu nombre de Telegram.",
    support: "Ayuda y soporte",
    supportNote: "Preguntas, ideas, algo que falla",
    delete: "Eliminar cuenta",
    deleteTitle: "¿Eliminar todo?",
    deleteOwn: "Tus gastos personales, categorías y ajustes se borrarán de tu nube de Telegram.",
    deleteSplits: "Los repartos que solo ves tú se eliminarán. En los repartos con otras personas quedará tu nombre, para que sigan viendo quién debía qué, pero ya no estará vinculado a tu Telegram.",
    deleteFiles: "Los archivos que te envió el bot se quedan en tu chat con él. Esto no se puede deshacer.",
    deleteYes: "Eliminar",
    deleteHalf: "Tus repartos se eliminaron, pero tu nube de Telegram no respondió. Inténtalo otra vez para eliminar también tus gastos personales.",
    gone: "Todo eliminado",
    goneNote: "Gracias por probar Non Bank. Vuelve a abrir la app cuando quieras: empezará desde cero.",
  },

  settings: {
    title: "Ajustes",
    currency: "Moneda principal",
    currencies: "Moneda",
    currencyNote: "Para los totales",
    messages: "Mensajes del bot",
    messagesNote: "Repartos nuevos, cambios, pagos y recordatorios",
    remind: "Recordarme gastos programados",
    sounds: "Sonidos",
    language: "Idioma",
    languageAuto: "Como en Telegram",
    languageFailed: "No se pudo cargar este idioma. Prueba otra vez cuando haya conexión.",
    export: "Exportar",
    exportNote: "Un archivo con tus datos, en tu chat con el bot",
    exportHow: "El bot envía el archivo a tu chat con él. Por el camino pasa por nuestro servidor, que no lo guarda.",
    exportAll: "Todo",
    exportAllNote: "Un archivo con tus gastos y repartos. Con Importar podrás recuperar tus gastos personales.",
    exportTable: "Tabla",
    exportTableNote: "Gastos, ingresos y tu parte de los repartos, para Excel, Numbers o Google Sheets",
    exported: "Enviado. El archivo está en tu chat con el bot.",
    exportEmpty: "Aún no hay nada que exportar",
    oneAtATime: "Un archivo a la vez. Prueba otra vez en unos segundos.",
    copies: "Copia mensual",
    copiesNote: "Cada 30 días el bot te envía un archivo con tus gastos personales",
    import: "Importar",
    importNote: "Un archivo de Exportar, de la app para iPhone o de otra app",
    importing: "Importando",
    restore: "¿Restaurar esta copia?",
    restoreNote: (date, expenses, repeats) =>
      `${date ? `Hecha ${on(date)}: ` : ""}${expensesOf(expenses)}${repeats > 0 ? ` y ${many(repeats, { one: "# que se repite", other: "# que se repiten" })}` : ""}.`,
    restoreHow: "Lo que hay en el archivo reemplaza aquí esos mismos gastos; lo demás se queda como está. Los repartos no se tocan: están en nuestro servidor.",
    restoreOther: (name) => `La copia se hizo en otra cuenta de Telegram${name ? `: ${name}` : ""}.`,
    restoreYes: "Restaurar",
    restored: (expenses) => many(expenses, { one: "# gasto restaurado", other: "# gastos restaurados" }),
    imported: (splits, expenses) => `Importado: ${splitsOf(splits)} y ${expensesOf(expenses)}`,
    adjusted: (titles) => `Los importes no cuadraban en: ${titles}. Revísalos.`,
    whoAreYou: "¿Quién eres?",
    whoAreYouNote: (title) => `Alguien de tus amigos ya importó «${title}»`,
    storage: "Nube de Telegram",
    storageNote: (percent) => `Tus gastos ocupan el ${percent}`,
    searchCurrency: "Buscar moneda",
    kinds: { label: "Tipo de moneda", money: "Monedas", coins: "Cripto", found: (kind, n) => `${kind} · ${n}` },
    ratesNote: "Tipos de cambio aproximados",
    ratesBy: "ccvia.app",
    oneIs: (one, other) => `${one} ≈ ${other}`,
    noRate: (codes) => `Sin cotización para ${codes}`,
  },

  invite: {
    from: (who) => `${who} repartió esto contigo`,
    which: "¿Quién eres?",
    you: (who) => `Aquí eres ${who}`,
    yourShare: (sum) => `Tu parte: ${sum}`,
    notMe: "No soy yo",
    notYours: "Entonces este reparto no es tuyo",
    notYoursNote: (who) => `El enlace era para ${who}. El reparto ya no está en tu lista.`,
    itsMe: (who) => `Soy ${who}`,
    expired: "Este enlace ya no funciona",
    expiredNote: "Pide que te envíen uno nuevo.",
    taken: "Otra persona ya eligió este nombre",
    all: "Todos los nombres de este reparto ya están elegidos",
  },

  outside: {
    title: "Non Bank vive en Telegram",
    note: "Ábrelo allí desde el bot: Telegram le dice a la app quién eres.",
    site: "Sobre Non Bank",
  },

  errors: {
    offline: "Sin conexión. Inténtalo de nuevo en un momento.",
    internal: "Algo falló por nuestra parte. Inténtalo de nuevo.",
    unauthorized: "La sesión de Telegram terminó. Cierra la app y vuelve a abrirla.",
    cantWrite: "El bot aún no puede escribirte. Dale permiso e inténtalo de nuevo.",
    full: "Tu nube de Telegram está llena, así que esto se queda solo en este dispositivo. Borra algunos gastos propios para hacer sitio.",
  },
};

// The parts that come after the app's start.

const FAMILY: Readonly<Record<Family, string>> = { ton: "TON", btc: "Bitcoin", ltc: "Litecoin", tron: "TRON", evm: "Ethereum", sol: "Solana" };
const EVM = networksOf("evm");

const wallets: PartWords["wallets"] = {
  title: "Billeteras",
  add: "Añadir una dirección",
  manage: "Gestionar",
  all: (n) => `Ver las ${n}`,

  emptyTitle: "Sigue una billetera",
  emptyNote: "Pega una dirección pública. Su saldo aparecerá aquí y sus transferencias se sumarán a tus gastos.",
  onlyLooks: "Solo lectura: con una dirección no se puede mover nada. Los saldos y las transferencias vienen de los índices públicos de cada red.",
  total: (n) => many(n, { one: "en # billetera, al cambio de mercado", other: "en # billeteras, al cambio de mercado" }),
  atRate: "al cambio de mercado",
  atTodaysRate: (sum) => `${sum} al cambio de hoy`,

  address: "Dirección",
  addressHint: "Pega una dirección",
  name: "Nombre",
  unknown: "No parece una dirección de una red que ya sepamos leer.",
  watched: "Ya sigues esta dirección.",
  open: "Abrir",
  samples: "Prueba con una",
  family: FAMILY,
  about: {
    ton: "Gram y los tokens que conocemos: USDT, NOT, MAJOR.",
    btc: "Solo esta dirección. Una app de billetera puede usar otra nueva en cada pago.",
    ltc: "Solo esta dirección. Una app de billetera puede usar otra nueva en cada pago.",
    tron: "TRX y USDT.",
    evm: `${EVM.slice(0, 2).map(({ name }) => name).join(", ")} y ${EVM.length - 2} más: sus monedas, USDT, USDC y algunas otras.`,
    sol: "SOL y los tokens que conocemos: USDC, USDT, JUP, BONK y otros.",
  },
  unnamed: (family) => `Billetera ${FAMILY[family]}`,

  looking: "Buscando…",
  unreachable: "El índice de la red no responde",
  unreachableNote: "Quizá esté ocupado o no haya conexión. No se pierde nada: lo intentaremos otra vez.",
  stale: "Ahora no se pudo actualizar. Esto es lo último que se vio.",
  holds: "Activos",
  transfers: "Transferencias",
  noTransfers: "Aún no hay transferencias.",
  latestOnly: "Aquí están las últimas transferencias. Las anteriores aún no se cargan.",
  silent: (names) => `${names}: ahora no se pudieron cargar las últimas transferencias.`,
  silentOne: "Ahora no se pudieron cargar las últimas transferencias.",
  holdsOnly: (names) => `${names}: por ahora solo se lee el saldo, no las transferencias.`,
  refreshed: (ago) => `Actualizado ${ago}`,
  justNow: "ahora mismo",
  minutesAgo: (n) => `hace ${n} min`,
  hoursAgo: (n) => `hace ${n} h`,
  refresh: "Actualizar",
  rename: "Cambiar nombre",
  renameHint: "Cómo la llamas",
  stop: "Dejar de seguir",
  stopped: "Ya no la sigues",
  stopAsk: "¿Dejar de seguir esta dirección?",
  stopNote: "Sus transferencias saldrán de tus gastos. A la billetera no le pasa nada y puedes añadirla otra vez.",
  copyAddress: "Copiar la dirección",
  addressCopied: "dirección",

  to: (who) => `A ${who}`,
  from: (who) => `De ${who}`,
  transfer: "Transferencia",
  between: "Entre tus billeteras",
  swapped: "Intercambio",
  notCounted: "No cuenta",
  pending: "Sin confirmar",
  yours: "tuya",
  whoTitle: "¿Quién es?",
  whoAsk: (address) => `¿De quién es ${address}?`,
  whoNote: "Dilo una vez y valdrá para todas las transferencias con esta dirección.",
  whoName: "Tienda, persona, exchange",
  whoCall: "Llamarlo así",
  whoForget: "Olvidar quién es",
  whoNotMine: "No es una dirección mía",
  whoMine: "Es una dirección mía",
  whoMineNote: "Las transferencias entre tus direcciones no son gastos.",
  several: (n) => many(n, { one: "y # dirección más", other: "y # direcciones más" }),
  counts: { expense: "Contar como gasto", income: "Contar como ingreso" },
  countsNote: { own: "Es entre tus direcciones, así que no cuenta.", swap: "Es una moneda por otra, así que no cuenta." },
  countsAll: { in: "Igual para todas las transferencias desde esta dirección.", out: "Igual para todas las transferencias a esta dirección." },
  countsAlike: (n) => many(n, { one: "Igual para # transferencia más", other: "Igual para # transferencias más" }),
  category: "Categoría",
  titleAndNote: "Nombre y nota",
  titleHint: "¿Qué fue?",
  noteHint: "Una nota para ti",
  details: "Detalles",
  network: "Red",
  fee: "Comisión de red",
  feeTheirs: "la paga quien envía",
  comment: "Comentario",
  hash: "Transacción",
  hashCopied: "hash de la transacción",
  received: "Quién recibió",
  changeHint: "Si una es la dirección de cambio de tu propia billetera, tócala y dilo: así solo contará lo que salió de ella.",
  sent: "Quién envió",
  gone: "Esta transferencia ya no está aquí",
  goneNote: "Ya no sigues su billetera, o la red la descartó.",
  walletGone: "Ya no sigues esta billetera",
  walletGoneNote: "Se quitó en este dispositivo o en otro.",
};

const more: PartWords["more"] = {
  wallets: "Billeteras cripto",
  walletsNote: "Saldos y transferencias por dirección",
  pay: "Apple Pay",
  payNote: "Las compras en tiendas se añaden solas",
  receiptDate: "Usar la fecha del recibo",
  receiptDateNote: "Si el recibo tiene fecha, será la fecha del gasto",
  access: "IA y API",
  accessNote: "Preguntar a ChatGPT por tus gastos",
  share: "Compartir Non Bank",
  shareNote: "Una invitación para tus amigos",
};

const people: PartWords["people"] = {
  checked: (name, day) => `${name} lo confirmó ${on(day)}`,
  copy: "Copiar",

  noteAdd: "Añadir una nota",
  noteOnly: "Solo la ves tú",
  noteTitle: (name) => `Nota sobre ${name}`,
  noteHint: "Su tarjeta o cuenta, un teléfono, cualquier cosa que recordar",

  mine: "Cómo pagarte",
  mineHint: "Un teléfono, una tarjeta, una cuenta, la moneda: lo que prefieras",
  mineSeen: "Quienes reparten gastos contigo lo ven junto a tu nombre.",
  mineNone: "Sin añadir",
  remove: "Quitar",
  saved: "Guardado. Tus amigos ya lo ven.",
  removed: "Datos quitados",

  tip: "¿Cómo pueden pagarte?",
  tipAdd: "Añadir",
  tipLater: "Ahora no",
  ask: (name) => `${name} ve esto. ¿Sigue siendo correcto?`,
  yes: "Sí",
  change: "Cambiar",

  group: "Grupo",
  groupNew: "Nuevo grupo",
  groupShort: "Grupo",
  groupName: "Casa, viaje, oficina…",
  groupNobody: "Marca quién está",
  groupNeedsName: "Ponle un nombre",
  groupSave: (n) => (n === 0 ? "Guardar" : `Guardar · ${friendsOf(n)}`),
  groupEdit: (name) => `Editar ${name}`,
  groupsOf: (name) => `Grupos con ${name}`,
  groupDeleteAsk: (name) => `¿Eliminar «${name}»?`,
  groupDeleteNote: "Solo desaparece el grupo. Los amigos y todo lo compartido se quedan.",
  groupDeleted: (name) => `Grupo «${name}» eliminado`,
  groupLeave: "Salir del grupo",
  groupLeaveAsk: (name) => `¿Salir de «${name}»?`,
  groupLeaveNote: "Los demás conservan el grupo. Lo que habéis compartido sigue en tu lista, y las deudas también.",
  groupLeaveYes: "Salir",
  groupLeftIt: (name) => `Has salido de «${name}»`,
  groupPeople: "Participantes",
  groupRest: (n) => `${n} más`,
  groupLeft: "no está en el grupo",
  groupSpent: { about: "Desde el inicio, sin contar los pagos de deudas", net: "Sin contar los pagos de deudas", all: "Gastado en común", mine: "Has gastado" },
  period: "Periodo",
  periodAll: "Desde el inicio",
  periodDates: "Elegir fechas",
  periodFirst: "¿Desde qué día?",
  periodLast: "¿Hasta qué día?",
  periodShow: "Mostrar",
  periodNone: "Esos días no hubo gastos en común",
  groupNone: "Aquí aún no hay repartos",
  groupNoneNote: "Lo que añadas aquí cuenta en el grupo y también en tu total general.",
  groupBring: (n) => (n === 1 ? "Añadir un reparto anterior" : `Añadir ${n} repartos anteriores`),
  groupBringSome: (n) => (n === 1 ? "Añadir un reparto anterior" : "Añadir repartos anteriores"),
  groupBringTitle: (name) => `Añadir a «${name}»`,
  groupBringNote: "En estos solo participó gente del grupo. No cambia nada en ellos: a partir de ahora cuentan también en el grupo.",
  groupBringYes: (n) => `Añadir ${splitsOf(n)}`,
  groupBrought: (n) => many(n, { one: "# reparto añadido al grupo", other: "# repartos añadidos al grupo" }),
  groupTaken: (n) => many(n, { one: "# reparto quitado del grupo", other: "# repartos quitados del grupo" }),
  ruleKey: { marked: "Añadido automático: desactivado", exact: "Añadido automático: todo el grupo", inside: "Añadido automático: cualquier participante", pair: (who) => `Añadido automático: repartos con ${who}` },
  ruleTitle: "Añadir repartos automáticamente",
  rules: {
    marked: { name: "Desactivado", note: "Tú eliges el grupo al crear un reparto." },
    exact: { name: "Repartos de todo el grupo", note: "Un reparto se añade automáticamente si participan todos los del grupo y nadie más." },
    inside: { name: "Repartos de cualquier participante", note: "Un reparto se añade automáticamente si en él solo hay participantes del grupo, aunque no estén todos." },
  },
  rulePair: { name: (who) => `Repartos con ${who}`, note: (who) => `Un reparto se añade automáticamente si es solo entre tú y ${who}.` },
  ruleNote: "El ajuste solo vale para ti: para los demás el grupo no cambia. Al cambiarlo, los repartos entran en el grupo o salen de él por sí solos.",
  ruleSave: (coming, going) => (coming > 0 ? `Guardar y añadir ${splitsOf(coming)}` : going > 0 ? `Guardar y quitar ${splitsOf(going)}` : "Guardar"),
  amongTitle: "El reparto encaja en varios grupos",
  amongNote: "Elige dónde contarlo o cambia el añadido automático en los ajustes de los grupos.",
  among: { whole: "Todo el grupo", part: (n, of) => `${n} de ${of} participantes`, hand: "Elegido por ti" },
  amongDone: (name) => `Ahora cuenta en «${name}»`,
  ruleSaved: "Guardado",
  groupInvite: "Invitar",
  groupAlone: "Por ahora solo tú ves este grupo. Envíalo a un chat: quien toque el botón ya está dentro.",
  groupInviteText: (name) => `Grupo «${name}» en Non Bank: los gastos en común y quién le debe a quién.`,
  joinFrom: (who) => `${who} te invita`,
  joinAre: (who) => `¿Eres ${who}?`,
  joinOther: "No estoy en la lista",
  joined: (friends) => (friends === 0 ? "Ya estás en el grupo" : `Ya estás dentro · ${many(friends, { one: "# amigo nuevo", other: "# amigos nuevos" })}`),
  joinFull: "Este grupo está lleno",
  joinFullNote: "En un grupo caben 50 personas. Pide que creen otro.",
  joinMany: "Ya estás en 50 grupos",
  joinManyNote: "Sal de uno que ya no necesites y abre el enlace otra vez.",
  groupGone: "Este grupo ya no existe",
  groupGoneNote: "Se eliminó o ya no estás en él. Todo lo compartido sigue en tu lista.",
  noteShort: "Nota",
};

const paybacksOf = (n: number) => many(n, { one: "# pago", other: "# pagos" });
const incomesOf = (n: number) => many(n, { one: "# ingreso", other: "# ingresos" });
const entriesOf = (n: number) => many(n, { one: "# movimiento", other: "# movimientos" });

const exchange: PartWords["exchange"] = {
  ai: "Lo que sea, con tu IA",
  aiNote: "Notas, fotos, extractos, chats",
  asks: {
    title: "Con tu IA",
    give: "Dale a tu IA este prompt",
    giveNote: "Explica qué tabla sabe leer la app.",
    share: "Compartir el prompt",
    copy: "Copiar el prompt",
    copied: "el prompt",
    add: "Añade lo que tengas",
    addNote: "Notas, fotos, extractos, chats: lo que sea.",
    bring: "Trae aquí su respuesta",
    bringNote: "Lo verás todo antes de añadirlo.",
    paste: "Pegar",
    file: "Elegir un archivo",
    pasteTitle: "Pega la respuesta",
    pasteHint: "La tabla o la respuesta entera",
    check: "Leer",
    same: "Eso es el propio prompt. Pega lo que ha respondido tu IA.",
    none: "Ahí no hay ninguna tabla para esta app. Pide a tu IA que la empiece con la línea del prompt.",
  },
  request: `Estoy pasando mis gastos a Non Bank, una app para llevar las cuentas y repartir gastos con amigos. Con todo lo que te dé, haz una sola tabla para ella: notas, hojas de cálculo, chats, fotos, extractos del banco, exportaciones de otras apps.

Dame la tabla en un archivo llamado nonbank.csv, en UTF-8. Si no puedes crear archivos, escríbela en un bloque de código, o en varios si es larga, y que cada uno empiece con la primera línea que viene más abajo.

Hazlo todo por tu cuenta, sin pedirme que confirme nada. Donde algo no esté claro, toma lo más probable y dime en pocas palabras, después de la tabla, qué has supuesto. Pregunta solo donde equivocarse cambiaría quién debe a quién, o cuánto. En ese caso pregúntalo todo de una vez, con palabras sencillas y sin los nombres de las columnas.

La primera línea es siempre esta, letra por letra:
{head}

Cada línea después de ella es un gasto:
- nonbank-1: una de tres palabras: expense, income o payback. expense es un gasto. income es dinero que me llegó a mí: un sueldo, un reembolso. payback es dinero entregado para saldar una deuda.
- date: como 2026-05-31. Una fecha sin año es la última que ya ha pasado; hoy es {today}.
- title: corto, como lo llamaría yo: Compra, Taxi a casa.
- category: una de estas, letra por letra, o nada si ninguna encaja: {categories}.
- amount: el importe completo, con punto y sin espacios: 1234.50. Nunca por debajo de cero.
- currency: sus tres letras, como EUR. Donde no se nombre ninguna, es {currency}.
- paid_by: quién pagó: me si fui yo, o el nombre de la persona. Si pagaron varios: me=50.00; Mila=34.00
- for: para quién fue. Nada, si fue solo para mí. A partes iguales: me; Mila; Dan. De otra manera: me=20.00; Mila=64.00, que juntos dan el importe completo.
- note: qué más conviene guardar. Por lo general, nada.
En un payback, paid_by es quien dio el dinero y for es quien lo recibió.

Por ejemplo:
{head}
expense,2026-05-01,Café,{food},3.40,EUR,me,,
expense,2026-05-02,Cena,{food},84.00,EUR,me,me; Mila; Dan,
expense,2026-05-03,Taxi,{transport},25.00,EUR,Dan,me=10.00; Dan=15.00,al aeropuerto
income,2026-05-05,Sueldo,{salary},2400.00,EUR,,,
payback,2026-05-10,,,28.00,EUR,Mila,me,

Y además:
- Cada gasto tiene su propia línea. No dejes ninguno fuera ni sumes unos con otros. Los totales y los saldos no son gastos.
- A una misma persona la escribes igual en todas partes.
- Una celda con una coma dentro va entre comillas dobles.

Esto es lo que tengo:
`,

  sources: [
    ["Non Bank", "Una copia de Exportar o de la app para iPhone"],
    ["Splitwise", "«Export as spreadsheet» de un grupo"],
    ["Settle Up", "El archivo CSV que envía por correo"],
    ["Spliit", "Exportación de un grupo en JSON"],
    ["IHateMoney", "bills.csv o bills.json de un proyecto"],
    ["Cospend", "Exportación de un proyecto"],
  ],
  samples: "Prueba con uno:",

  unknown: "La app no puede leer este archivo por sí sola. Tu IA puede convertirlo en uno que sí lea.",
  spliitTable: "La tabla de Spliit no dice quién pagó. Exporta allí el grupo como JSON y elige ese archivo.",
  nothing: "Nada que importar en este archivo",
  columns: "A la tabla le falta la columna de las fechas o la de los importes. Pide a tu IA todas las columnas del prompt.",

  from: (service) => `De ${service}`,
  made: "Revisa antes de añadir",
  holds: (expenses, incomes, paybacks, count) =>
    `${joined("y", [[expenses, expensesOf(expenses)], [incomes, incomesOf(incomes)], [paybacks, paybacksOf(paybacks)]]) || "Nada"}${count > 0 ? ` entre ${peopleOf(count)}` : ""}`,
  spent: (sums) => `${sums} gastados`,
  skipped: (n) => many(n, { one: "No se pudo leer # fila y se omitirá.", other: "No se pudieron leer # filas y se omitirán." }),
  unsure: (n) => `${many(n, { one: "# gasto lo pagaron", other: "# gastos los pagaron" })} varias personas y el archivo no dice cuánto puso cada una: se suponen partes iguales.`,
  theirs: (n) => many(n, { one: "# fila es un gasto propio de otra persona y se omitirá.", other: "# filas son gastos propios de otras personas y se omitirán." }),
  wrong: (n) => many(n, { one: "No se puede leer # fila", other: "No se pueden leer # filas" }),
  row: (n) => `Fila ${n}`,
  why: {
    kind: (said) => `«${said}» no es ni un gasto, ni un ingreso, ni un pago`,
    day: (said) => (said ? `la fecha no está clara: ${said}` : "sin fecha"),
    amount: (said) => (said ? `el importe no está claro: ${said}` : "sin importe"),
    currency: (said) => `no existe esa moneda: ${said}`,
    payer: "no dice quién pagó",
    payee: "no dice quién recibió el dinero",
    payback: "lo dieron varios y lo recibieron varios",
    paid: (comes, total) => `lo pagado suma ${comes}, no ${total}`,
    shares: (comes, total) => `las partes suman ${comes}, no ${total}`,
  },
  wrongMore: (n) => `y ${many(n, { one: "# fila más", other: "# filas más" })}`,
  wrongHow: "De momento se quedan fuera. Que tu IA las corrija y trae la nueva tabla: nada se añade dos veces.",
  wrongCopy: "Copiar para tu IA",
  wrongCopied: "la lista para tu IA",
  mend: "Estas filas de la tabla no se pueden leer. Corrígelas y dame otra vez la tabla entera, con la misma forma:",
  me: "¿Quién eres?",
  others: "El resto",
  self: "Soy yo",
  fresh: "Persona nueva",
  known: "Ya en tu lista",
  whoIs: (name) => `¿Quién es ${name}?`,
  currency: "Moneda",
  currencyNote: "El archivo no la indica",
  rows: "Qué añadir",
  all: "Marcar todo",
  none: "Desmarcar todo",
  hereSame: "Ya lo tienes",
  here: (title) => `Ya lo tienes: ${title}`,
  add: (n, kind) => (n === 0 ? "Nada que añadir" : `Añadir ${kind === "splits" ? splitsOf(n) : kind === "expenses" ? expensesOf(n) : entriesOf(n)}`),
  adding: (part) => `Añadiendo… ${part}`,
  again: "Si vuelves a importar el mismo archivo, solo se añade lo nuevo.",
  allHere: "Todo lo de este archivo ya está aquí.",
  added: (added, kind, known, unseen) => {
    const said = added === 0 ? (unseen === 0 ? "Todo lo de este archivo ya está aquí" : "No hay nada nuevo que añadir")
      : `Añadido: ${kind === "splits" ? splitsOf(added) : kind === "expenses" ? expensesOf(added) : entriesOf(added)}${known > 0 ? `. ${many(known, { one: "# ya estaba aquí", other: "# ya estaban aquí" })}` : ""}`;
    return unseen === 0 ? (added > 0 && known > 0 ? `${said}.` : said)
      : `${said}. ${many(unseen, { one: "# de los tuyos lo tiene", other: "# de los tuyos los tiene" })} alguien que importó antes este archivo: pídele una invitación.`;
  },
  handed: (from, to) => `${from} le pagó a ${to}`,

  other: "Para otra app",
  otherNote: "Tus repartos en un archivo que leen otras apps de gastos",
  otherHow: "Abre la importación en la otra app y elige allí el archivo.",
  whose: "Qué repartos",
  everyone: "Todos",
  count: (n) => (n === 0 ? "Aún no hay repartos" : splitsOf(n)),
  table: "Tabla de Splitwise",
  tableNote: "Para Tricount, Splitser, Settle Up y Cospend",
  bills: "Gastos de IHateMoney",
  billsNote: "Para IHateMoney",
};

const pay: PartWords["pay"] = {
  title: "Apple Pay",
  head: "Las compras se añaden solas",
  note: "Paga en una tienda con tu iPhone, y la tienda y el importe ya están en tu lista. Solo queda elegir con quién repartirlo.",
  only: ["Solo funciona cuando acercas el iPhone al lector", "Lo que pagas con Apple Pay en internet o dentro de una app no llega: de eso el iPhone no avisa."],
  once: "Se configura una sola vez, en tu iPhone, en la app Atajos de Apple.",
  which: "Versión de iOS",
  versions: { earlier: "iOS 17–26", latest: "iOS 27" },

  steps: {
    copy: ["Copia tu dirección", "Es solo tuya: quien la tenga puede añadir gastos a tu lista."],
    automation: ["Crea una automatización", "Abre Atajos, luego *Automatización*, *Nueva automatización* y *Cartera* (o *Wallet*). En iOS 17 y 18 se llama *Transacción*."],
    cards: ["Marca tus tarjetas", "Y *Ejecutar inmediatamente*, para que nunca pregunte. Luego *Crear atajo*, en algunos iPhone después de *Siguiente*."],
    shortcut: ["Crea un atajo", "Abre Atajos, luego *+*, *Automatización* y *Cartera* (o *Wallet*). *Cualquier tarjeta* está bien así."],
    fetch: ["Añade *Obtener contenido de URL*", "Busca la acción por su nombre y pega la dirección donde pone *URL*."],
    open: ["Ábrela con la flecha", "*Mostrar más*, al final de la línea. El método es *POST* y el cuerpo de la solicitud, *JSON*."],
    names: ["Añade dos campos de texto", "Abajo, bajo el cuerpo de la solicitud, toca el más verde, elige *Texto* y llama al campo *shop*. Añade el segundo igual: *sum*."],
    fields: ["Pon una variable en cada uno", "En cada pago, el iPhone pone en su lugar la tienda o el importe."],
    payment: ["Pon una variable en cada uno", "En cada pago, el iPhone pone en su lugar la tienda o el importe."],
    locked: ["Permite que funcione con el iPhone bloqueado", "Toca *ⓘ* abajo, luego *Privacidad*, y activa allí el interruptor de la pantalla bloqueada."],
    run: ["Pulsa *▶* una vez", "El iPhone pedirá permiso: *Permitir siempre*. Luego *OK* o la marca de arriba. Aquí verás que ha llegado."],
    launch: ["Pulsa *▶* una vez", "El iPhone pedirá permiso: *Permitir*. Luego *OK* o la marca de arriba. Aquí verás que ha llegado."],
    ready: ["Añade el atajo ya hecho", "En la página que se abre, toca *Obtener atajo* y luego *Añadir atajo*."],
    switch: ["Activa su automatización", "Mantén pulsado el atajo que has añadido y elige *Editar*. Luego toca la flecha de su primer bloque y activa el interruptor. Si el iPhone pide permiso, dáselo."],
    join: ["Pulsa *▶* en él una vez", "El iPhone pedirá permiso, normalmente dos veces: elige *Permitir* cada vez. Se abrirá Telegram y tu iPhone quedará conectado."],
  },
  taps: {
    fields: [
      "Toca el hueco vacío a la derecha de *shop*.",
      "En la fila sobre el teclado, toca *Entrada del atajo*.",
      "Esas palabras ya están en el campo. Tócalas ahí.",
      "Elige *Comercio* y cierra la lista.",
      "Lo mismo con *sum*, pero elige *Importe*.",
    ],
    payment: [
      "Toca el hueco vacío a la derecha de *shop*.",
      "Al principio de la fila sobre el teclado, toca *Seleccionar variable*.",
      "Se abre el atajo entero. Justo debajo de su primer bloque, toca *Transacción*.",
      "*Transacción* ya está en el campo. Tócala ahí.",
      "Elige *Comercio* y baja la lista.",
      "Lo mismo con *sum*, pero elige *Importe*.",
    ],
  },
  like: "Tiene que quedar así:",
  add: "Añadir a Atajos",
  byHand: "Configurar manualmente",
  given: "Usar el atajo ya hecho para iOS 27",
  copy: "Copiar la dirección",
  address: "la dirección",
  action: { get: "Obtener contenido de", method: "Método", body: "Cuerpo de la solicitud", shop: "Comercio", sum: "Importe" },
  there: {
    get: "Obtener atajo", add: "Añadir atajo",
    off: "", before: "", card: "Cualquier tarjeta", after: "", on: "", notify: "",
    edit: "Editar",
    allow: "Permitir", always: "Permitir siempre",
    privacy: "Privacidad", locked: "",
    automation: "Automatización", start: "Nueva automatización", wallet: "Cartera", now: "Ejecutar inmediatamente", next: "Siguiente", make: "Crear atajo",
    fetch: "Obtener contenido de URL",
    field: "", text: "Texto", variable: "Seleccionar variable", input: "Entrada del atajo", payment: "Transacción",
  },

  waiting: "Esperando a tu iPhone",
  waitingNote: "En cuanto dé señales, se verá aquí.",
  works: "¡Tu iPhone ha dado señales!",
  worksNote: "Ahora paga algo con él en una tienda.",
  bare: "Ha llegado algo, pero sin tienda ni importe",
  bareNote: "Compara la acción con la imagen. Si es igual, prueba con un pago de verdad en una tienda.",

  joinAsk: "¿Conectar este iPhone?",
  joinNote: "Lo que pagues con él en una tienda se añadirá solo a tu lista. Acepta solo si acabas de pulsar ▶ en el atajo Non Bank.",
  joinYes: "Conectar",
  other: "Este iPhone está conectado a otra cuenta",
  otherNote: "Desactiva Apple Pay allí y pulsa ▶ otra vez.",

  on: "Funciona",
  last: "Lo último",
  tell: "Mensaje del bot",
  tellNote: "Después de cada compra",
  again: "Cómo se configura",
  againNote: "Igual en otro iPhone",
  off: "Desactivar",
  offTitle: "¿Desactivar Apple Pay?",
  offNote: "Ya no llegarán compras nuevas. Las de tu lista se quedan. Borra también la automatización en Atajos.",
  offYes: "Desactivar",
  start: "Configurar",

  card: "¿Tarjeta nueva en *Cartera*? Márcala también en la automatización: Atajos, *Automatización*.",
  limits: [
    "¿No llega nada? En los ajustes del iPhone, en *Apps*, *Cartera* (o *Wallet*), los datos móviles tienen que estar activados.",
    "La tienda y el importe pasan por nuestro servidor y se borran de allí en cuanto la app los tiene.",
  ],

  many: (n) => many(n, { one: "# compra nueva", other: "# compras nuevas" }),
  split: "Repartir",

  twice: "¿Es la misma compra?",
  twiceNote: "Una ha llegado de tu iPhone, la otra la has añadido tú. Si es la misma, se queda la tuya.",
  keepOne: "Sí, la misma",
  keepBoth: "No, son dos",

  gone: "Esta compra ya no está aquí",
  goneNote: "Se borró después del mensaje del bot.",
};

const unfinished: PartWords["unfinished"] = {
  title: "Sin terminar",
  label: (what) => `Sin terminar: ${what}`,
  heads: {
    own: "No terminaste este gasto",
    income: "No terminaste este ingreso",
    split: "No terminaste este reparto",
    change: "No terminaste este cambio",
    payback: "No terminaste este pago",
  },
  note: "La app se cerró antes de guardar. Todo lo que pusiste sigue aquí.",
  go: "Continuar",
  drop: "Eliminar el borrador",
  dropped: "Borrador eliminado",
  moved: "Este reparto ha cambiado mientras tanto. Así está ahora.",
};

const access: PartWords["access"] = {
  title: "IA y API",
  halves: { label: "Para qué", ai: "IA", api: "API" },

  head: "Pregúntale a una IA por tus gastos",
  note: "Envía el prompt a ChatGPT, Claude u otra IA. Abrirá tu enlace privado y leerá los gastos. No podrá cambiar nada.",
  share: "Compartir el prompt",
  copy: "Copiar el prompt",
  text: "el prompt",

  connect: "Conectar una sola vez (MCP)",
  claude: {
    name: "Claude",
    note: "Luego en cualquier chat, sin el prompt",
    title: "Conectar Claude",
    steps: [
      ["Abre Claude", "El nombre y la URL ya están puestos allí."],
      ["Pulsa *Continue* y luego *Add*", "Si pregunta por el inicio de sesión, elige *No sign-in*. Si al final aparece *Connect*, púlsalo también."],
      ["Activa Non Bank en un chat", "En el campo del mensaje toca *+*, abre *Connectors* o *Plugins* y activa *Non Bank*. Ya puedes preguntar por tus gastos."],
    ],
    open: "Abrir Claude",
    copy: ["Copiar la URL", "para añadir el conector a mano"],
    waits: ["Esperando a Claude", "En cuanto se conecte, aquí saldrá una marca."],
    came: ["¡Claude se ha conectado!", "Activa Non Bank en un chat y pregunta."],
    lost: "¿Claude dice que no tiene herramientas para esto? Revisa el paso 3 o empieza un chat nuevo.",
  },
  others: { name: "ChatGPT y otras", note: "La URL para conectarlas" },
  linked: (when) => `Conexión: ${when}`,
  chatgpt: "ChatGPT solo se conecta en su web y no con todos los planes: *Plugins* → *+* → *Add custom MCP server*.",

  scene: {
    kind: (category, month) => `¿${category} en ${month}?`,
    today: "¿Cuánto hoy?",
    owe: "¿Quién me debe?",
    nobody: "Nadie",
  },

  request: (at) => `Ayúdame a entender mis gastos. Los llevo en una app que se llama Non Bank y se pueden leer en los enlaces de abajo. Solo leer: allí no se puede cambiar nada. Si ya tienes Non Bank conectado (MCP), léelos por ahí.

Todo en breve: ${at.all}
Gastos de este mes: ${at.month}
Gastos del mes pasado: ${at.last}
Gastos de este año: ${at.year}
Quién debe a quién: ${at.debts}

Abre ahora el primer enlace, y los demás cuando los necesites. Ábrelos exactamente como están escritos aquí, sin cambiar ni una letra. Menos es dinero gastado, más es dinero recibido.

Si un enlace no se abre, o no tienes con qué abrir enlaces, dilo y no te inventes nada. Explícame entonces cómo dejarte buscar en la web o cómo conectarte este servidor MCP, que no necesita iniciar sesión: ${at.connector}

Empieza con unas frases sobre este mes: cuánto estoy gastando, en qué y qué llama la atención. Luego espera mis preguntas.`,

  api: {
    head: "Tus gastos en otras apps",
    note: "Usa estos enlaces en tus integraciones: devuelven las mismas cifras que Non Bank. Toca para copiar.",
    dots: "Los puntos son tu clave privada. Se copia entera.",
    any: {
      name: "Para cualquier app",
      today: "Total de hoy",
      says: (sum) => `«Gastado hoy: ${sum}»`,
      month: ["Gastos de este mes", "Totales por categoría y la lista"],
      debts: ["Quién debe a quién", "Una línea por persona"],
      how: "Por ejemplo, en *Atajos* del iPhone, pega el enlace en la acción *Obtener contenido de URL*. La respuesta se puede mostrar o leer en voz alta.",
    },
    sheets: {
      name: "Google Sheets",
      formula: ["Fórmula para una hoja vacía", "Pégala en una celda: aparecerán todos tus gastos, siempre al día"],
    },
    raw: { name: "CSV y JSON", table: "Todos los gastos", data: "Gastos de este mes" },
    narrow: {
      name: "Periodo y filtros",
      period: ["Periodo", "Qué días quieres. En lugar de *last-month* puedes poner:"],
      category: ["Filtro por categoría", "Solo los gastos de una categoría. Escribe su nombre como en la app."],
      search: ["Búsqueda", "Solo los gastos con esa palabra en el título, la nota, el nombre de un amigo o el del grupo."],
      word: "cafe",
      how: (both) => `Los filtros van al final del todo, en un enlace de gastos o de su suma. Los dos juntos: *${both}*`,
    },
  },
  link: "el enlace",
  url: "la URL",
  formula: "la fórmula",

  access: "Tu enlace privado",
  about: "Está dentro de todo lo que copias aquí. Quien lo tenga puede leer tus gastos, nada más.",
  closed: "Todavía no existe: se crea cuando copias algo aquí. Quien lo tenga podrá leer tus gastos, nada más.",
  seen: "Ver lo que muestra",
  seenTitle: "Lo que muestra tu enlace",
  seenNote: "Esto es lo que lee tu IA. Si no abre enlaces, copia el texto y pégalo en el chat.",
  whole: "Copiar todo",
  all: "todo el texto",
  sending: "Tus gastos van de camino…",
  unsent: "Los últimos gastos aún no están ahí",
  unopened: "Nadie lo ha abierto todavía",
  opened: (when) => `Abierto por última vez: ${when}`,
  heard: "Acaban de leer tus gastos",

  anew: "Enlace nuevo",
  anewNote: "Si el anterior cayó en malas manos",
  anewTitle: "¿Crear un enlace nuevo?",
  anewText: "El anterior deja de funcionar enseguida. Tu IA y las demás apps necesitarán el nuevo.",
  anewYes: "Crear uno nuevo",
  made: "Ya tienes un enlace nuevo",
  off: "Eliminar el enlace",
  offTitle: "¿Eliminar el enlace?",
  offText: "Con él ya no se podrá leer nada, y la copia de tus gastos se borra de nuestro servidor. Tus gastos se quedan contigo.",
  offYes: "Eliminar",
  mind: [
    "La empresa de una IA ve lo que la IA ha leído.",
    "Mientras exista el enlace, en nuestro servidor hay una copia de tus gastos bajo llave. La única llave está en el propio enlace.",
  ],
};

export const language: Language = { words: es, parts: { wallets, more, people, exchange, pay, unfinished, access }, kinds: KINDS };
