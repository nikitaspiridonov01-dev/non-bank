// Français. The same shape as en.ts, which the compiler holds it to.
//
// The user is "vous". Nobody knows whether a friend, or the user, is a he
// or a she, and French shows it in participles: after "être", and after
// "avoir" when the one it was done to comes first ("Mila vous a
// remboursé(e)"). Such a thing is said in the present here, with a noun, or
// with another verb. A name never follows "de" or "que", which would be cut
// before a vowel: it is the subject, or it stands after "à", "pour",
// "avec" or a colon.
//
// A no-break space stands before ? ! : ; and % and inside « », and is
// written \u00a0, so that it can be seen. French counts 0 and 1 as `one`;
// its `many` is for round millions, which nothing here comes to.

import { type Family, networksOf } from "@nonbank/core/chains";
import type { Strings } from "./en.ts";
import type { Language } from "./index.ts";
import { KINDS } from "./kinds.fr.ts";
import type { PartWords } from "./parts.ts";
import { joined, plurals } from "./plurals.ts";

const many = plurals("fr");

/** The user where a name could stand: what `nameOf` gives for them (`you` below). */
const YOU = "Vous";
/** The user in the middle of a sentence (`toYou` below). */
const TO_YOU = "vous";
const isYou = (who: string) => who === YOU || who === TO_YOU;

/** The start of what someone did: "Mila a", "Vous avez". */
const has = (who: string) => (isYou(who) ? "Vous avez" : `${who} a`);
/** A name after a preposition: the user has a small letter there. */
const after = (who: string) => (isYou(who) ? TO_YOU : who);
/** A day in the middle of a sentence: "Demain" → "demain". */
const inside = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const quoted = (text: string) => `«\u00a0${text}\u00a0»`;

const splitsOf = (n: number) => many(n, { one: "# partage", other: "# partages" });
const expensesOf = (n: number) => many(n, { one: "# dépense", other: "# dépenses" });
const itemsOf = (n: number) => many(n, { one: "# article", other: "# articles" });
const unownedOf = (n: number) => many(n, { one: "# article à attribuer", other: "# articles à attribuer" });
const friendsOf = (n: number) => many(n, { one: "# ami", other: "# amis" });
const peopleOf = (n: number) => many(n, { one: "# personne", other: "# personnes" });
const partsOf = (n: number) => many(n, { one: "# part", other: "# parts" });

const CATEGORIES = {
  groceries: "Courses", food: "Repas", transport: "Transports", rent: "Loyer", utilities: "Charges", subscription: "Abonnements",
  entertainment: "Loisirs", hotel: "Hébergement", fashion: "Vêtements", healthcare: "Santé", electronics: "High-tech", maintenance: "Réparations",
  education: "Études", family: "Famille", pet: "Animaux", gift: "Cadeaux", salary: "Salaire", investments: "Placements", general: "Autre",
};

/**
 * "My groceries": what an expense is called until it has a name. "My" has
 * to agree with the word after it, so each of the app's own categories has
 * its phrase here; a category the user made goes by its name alone.
 */
const MINE: Readonly<Record<string, string>> = {
  [CATEGORIES.groceries]: "Mes courses", [CATEGORIES.food]: "Mon repas", [CATEGORIES.transport]: "Mes transports", [CATEGORIES.rent]: "Mon loyer",
  [CATEGORIES.utilities]: "Mes charges", [CATEGORIES.subscription]: "Mes abonnements", [CATEGORIES.entertainment]: "Mes loisirs",
  [CATEGORIES.hotel]: "Mon hébergement", [CATEGORIES.fashion]: "Mes vêtements", [CATEGORIES.healthcare]: "Ma santé", [CATEGORIES.electronics]: "Mes achats high-tech",
  [CATEGORIES.maintenance]: "Mes réparations", [CATEGORIES.education]: "Mes études", [CATEGORIES.family]: "Ma famille", [CATEGORIES.pet]: "Mes animaux",
  [CATEGORIES.gift]: "Mes cadeaux", [CATEGORIES.salary]: "Mon salaire", [CATEGORIES.investments]: "Mes placements",
};

const fr: Strings = {
  locale: "fr",
  weekdays: "narrow",
  appName: "Non Bank",
  you: YOU,
  toYou: TO_YOU,
  someone: "Quelqu’un",
  done: "Terminé",
  cancel: "Annuler",
  save: "Enregistrer",
  undo: "Annuler",
  close: "Fermer",
  back: "Retour",
  next: "Suivant",
  add: "Ajouter",
  edit: "Modifier",
  remove: "Retirer",
  delete: "Supprimer",
  erase: "Effacer",
  calc: {
    operators: { "+": "Plus", "-": "Moins", "*": "Multiplié par", "/": "Divisé par" },
    asPercent: (sum) => `${sum}\u00a0?`,
    equals: "Égal",
  },
  tryAgain: "Réessayer",
  later: {
    title: "Pas de connexion",
    note: "Cet écran n’a pas pu se charger. Réessayez, ou fermez l’appli et rouvrez-la.",
  },
  today: "Aujourd’hui",
  yesterday: "Hier",
  tomorrow: "Demain",
  nothingFound: "Aucun résultat",
  copied: (what) => `Copié\u00a0: ${what}`,
  repeats: "Se répète",
  byPhone: "Payé avec Apple Pay",
  howMuch: "Combien\u00a0?",
  unsent: {
    mark: "Pas encore envoyé",
    refusedMark: "Envoi impossible",
    waiting: "Enregistré sur ce téléphone. L’envoi se fera tout seul dès que la connexion reviendra.",
    refused: "Le serveur n’a pas pu l’enregistrer. Modifiez-le et enregistrez-le à nouveau, ou supprimez-le.",
    failing: "Le serveur n’a pas répondu, malgré plusieurs essais. En attendant, tout reste sur ce téléphone.",
    tryNow: "Envoyer maintenant",
    sent: "Envoyé",
  },
  notCounted: (codes) => `${codes}\u00a0: hors total, faute de cours du marché`,
  time: {
    units: { days: "Jours", weeks: "Semaines", months: "Mois" },
    count: {
      days: (n) => many(n, { one: "# jour", other: "# jours" }),
      weeks: (n) => many(n, { one: "# semaine", other: "# semaines" }),
      months: (n) => many(n, { one: "# mois", other: "# mois" }),
    },
  },
  people: peopleOf,

  create: { title: "Ajouter" },

  home: {
    getBack: "On vous doit",
    owe: "Vous devez",
    square: "Tout est réglé",
    hello: (name) => `Bonjour ${name}\u00a0!`,
    nothingYet: "Aucune dette",
    squareNote: "Personne ne doit rien à personne. Profitez-en.",
    friends: "Amis",
    allFriends: "Tous vos amis",
    groups: "Groupes",
    restOfFriends: (debts, settled) =>
      [debts > 0 ? many(debts, { one: "# autre dette", other: "# autres dettes" }) : "", settled > 0 ? `${settled} sans dette` : ""].filter(Boolean).join(" · "),
    findFriend: "Chercher un ami",
    owesYou: "vous doit",
    youOwe: "vous devez",
    owedToYou: "on vous doit",
    more: (n) => many(n, { one: "# autre ami", other: "# autres amis" }),
    settled: "tout est réglé",
    offline: "Pas de connexion. Voici ce que cet appareil a en mémoire.",
    offlineKept: (n) => many(n, {
      one: "Pas de connexion. # partage est enregistré sur ce téléphone et partira plus tard.",
      other: "Pas de connexion. # partages sont enregistrés sur ce téléphone et partiront plus tard.",
    }),
    sending: (n) => many(n, { one: "# partage est en route vers le serveur.", other: "# partages sont en route vers le serveur." }),
    refused: (n) => many(n, {
      one: "# partage n’a pas pu être envoyé. Ouvrez-le pour voir quoi faire.",
      other: "# partages n’ont pas pu être envoyés. Ouvrez-les pour voir quoi faire.",
    }),
    notLoaded: "Impossible de charger vos partages",
    pet: "Caresser votre chat",
    began: "Tout a commencé ici",
  },

  welcome: {
    question: "Qui doit quoi à qui\u00a0?",
    friend: "Ami",
    tag: "Essayez",
    story: (amount) => `Un ami vous doit ${amount} pour une pizza et vient de vous rembourser.`,
    slide: "Glissez pour régler",
    hide: "Masquer l’exemple",
    done: "Réglé\u00a0!",
    doneNote: "C’est tout. Les vraies dettes se règlent de la même façon.",
    start: "Commencer par",
    scan: ["Scanner un ticket", "Une photo, puis vous dites qui a pris quoi"],
    split: ["Partager une dépense", "À parts égales, par montants ou en\u00a0%"],
    own: ["Suivre mes dépenses", "En privé\u00a0: tout reste dans votre Telegram"],
    tip: "Vous pouvez aussi envoyer la photo d’un ticket au bot, dans Telegram\u00a0: elle s’ouvre ici, il n’y a plus qu’à partager.",
  },

  split: {
    paid: (who) => `${has(who)} payé`,
    paidWord: "payé",
    to: "dette envers",
    gone: "Ce partage n’existe plus",
    goneNote: "Il a été supprimé, ou vous n’y participez plus.",
    deleteAsk: "Supprimer ce partage\u00a0?",
    showAll: "Tout afficher",
    severalPaid: (n) => many(n, { one: "# personne a payé", other: "# ont payé" }),
    youLent: "on vous doit",
    youBorrowed: "vous devez",
    lent: (sum) => `on vous doit ${sum}`,
    owe: (sum) => `vous devez ${sum}`,
    even: "rien à régler",
    notYours: "sans vous",
    paidBack: (from, to) => (isYou(from) ? `Vous remboursez ${to}` : isYou(to) ? `${from} vous rembourse` : `${from} rembourse ${to}`),
    paidFor: (from, to) => `${has(from)} payé pour ${after(to)}`,
    paidForWord: "payé pour",
    payback: "Remboursement",
    shares: "Qui doit quoi",
    stand: {
      lent: (sum) => `On vous doit ${sum}`,
      borrowed: (sum) => `Vous devez ${sum}`,
      even: "Vous ne devez rien ici",
      none: "Vous n’en faites pas partie",
    },
    mode: {
      equal: (n) => (n === 2 ? "Moitié-moitié" : `En ${n} parts égales`),
      amounts: (n) => `Par montants, entre ${n} personnes`,
      items: (n) => `Par article, entre ${n} personnes`,
      percent: (n) => `En pourcentages, entre ${n} personnes`,
      parts: (n) => `En parts, entre ${n} personnes`,
      time: (n) => `Selon la durée, entre ${n} personnes`,
      one: (who) => `Tout est pour ${after(who)}`,
      mine: "Tout est pour vous",
    },
    partOf: (percent) => `${percent} du total`,
    partsOf: (parts, all) => `${partsOf(parts)} sur ${all}`,
    timeOf: (count, whole) => `${count} sur ${whole}`,
    allTime: (count) => (/^1\s/.test(count) ? count : `les ${count}`),
    share: "Part",
    part: {
      owes: (whom, sum) => `Doit ${sum} à ${after(whom)}`,
      owesYou: (sum) => `Vous doit ${sum}`,
      youOwe: (whom, sum) => `Vous devez ${sum} à ${whom}`,
      theyOweYou: (who, sum) => `${who} vous doit ${sum}`,
      theyOwe: (who, whom, sum) => `${who} doit ${sum} à ${whom}`,
      back: (sum) => `On lui doit ${sum}`,
      youBack: (sum) => `On vous doit ${sum}`,
      even: "Ne doit rien ici",
      paid: (sum) => `payé\u00a0: ${sum}`,
    },
    receipt: "Ticket",
    wholeReceipt: (n) => many(n, { one: "Tout le ticket, # ligne", other: "Tout le ticket, # lignes" }),
    moreLines: (n) => many(n, { one: "# autre ligne", other: "# autres lignes" }),
    history: "Historique",
    service: { fee: "Service", tip: "Pourboire", discount: "Remise", markup: "Frais" },
    line: {
      sharedBy: (people) => `partagé à ${people}`,
      part: (mine, whole) => `${partsOf(mine)} sur ${whole}`,
      way: {
        equal: (people) => `À égalité entre ${people} personnes`,
        parts: "En parts",
        percent: "En pourcentages",
        items: "Au prorata des articles de chacun",
      },
      open: (line) => `Voir le partage\u00a0: ${line}`,
      byItems: "Au prorata des articles",
      equally: (who) => `${who}, à égalité`,
      everyone: "Tous, à égalité",
      only: (who) => `Seulement ${after(who)}`,
      nobody: "Encore personne",
    },
    send: "Envoyer à vos amis",
    sendText: (title) => `${quoted(title)} est partagé dans Non Bank. Le lien montre la part de chacun.`,
    waiting: (names) => `Pas encore visible pour ${names}`,
    sendIn: "Envoyer sur Telegram",
    webLink: "Sans Telegram\u00a0?",
    linkCopied: "Lien copié. Il s’ouvre dans n’importe quel navigateur.",
    deleted: "Partage supprimé",
    deleteFor: "Il disparaîtra pour tous les participants.",
    cancelPayback: "Ça n’a pas eu lieu",
    cancelAsk: "Annuler ce remboursement\u00a0?",
    cancelNote: "La dette redeviendra comme avant, pour vous deux.",
    cancelYes: "Oui, annuler",
    cancelNo: "Non, le garder",
    created: (who) => (isYou(who) ? "Vous l’avez ajouté" : `${who} l’a ajouté`),
    changed: (who) => (isYou(who) ? "Vous l’avez modifié" : `${who} l’a modifié`),
    removed: (who) => (isYou(who) ? "Vous l’avez supprimé" : `${who} l’a supprimé`),
    restored: (who) => (isYou(who) ? "Vous l’avez rétabli" : `${who} l’a rétabli`),
    change: {
      title: (before, after) => `Titre\u00a0: ${before} → ${after}`,
      total: (before, after) => `Total\u00a0: ${before} → ${after}`,
      amount: (before, after) => `Montant\u00a0: ${before} → ${after}`,
      currency: (before, after) => `Devise\u00a0: ${before} → ${after}`,
      payer: (before, after) => `Payé par\u00a0: ${before} → ${after}`,
      date: (before, after) => `Date\u00a0: ${before} → ${after}`,
      owed: (who, before, after) => `${who}\u00a0: ${before} → ${after}`,
      paid: (who, before, now) => `Payé par ${after(who)}\u00a0: ${before} → ${now}`,
      joined: (who) => (isYou(who) ? "Vous participez" : `${who} participe`),
      left: (who) => (isYou(who) ? "Vous ne participez plus" : `${who} ne participe plus`),
      lines: "Qui a pris quoi",
      weights: {
        percent: "Partage désormais en pourcentages", parts: "Partage désormais en parts",
        time: "Partage désormais selon la durée", amounts: "Partage désormais par montants",
      },
      web: "Depuis la page web, sans Telegram",
      other: "Détails",
    },
    conflict: "Quelqu’un vient de modifier ce partage. Jetez un œil et réessayez.",
  },

  compose: {
    new: "Nouveau partage",
    expense: "Dépense",
    income: "Revenu",
    titleHint: "C’était pour quoi\u00a0?",
    titleEdit: "Titre et note",
    noteHint: "Une note, si besoin",
    before: "Déjà utilisés",
    who: "Qui participe",
    groupOn: (name) => `Dans le groupe ${quoted(name)}. Touchez pour l’en retirer`,
    groupOff: (name) => `Hors du groupe ${quoted(name)}. Touchez pour l’y remettre`,
    scan: "Scanner un ticket",
    addOwn: "Ajouter à mes dépenses",
    addIncome: "Ajouter à mes revenus",
    split: (amount) => `Partager ${amount}`,
    fromReceipt: "Le montant vient du ticket",
    editItems: (n) => `${itemsOf(n)} · modifier`,
    category: "Quelle catégorie\u00a0?",
    guessing: "Choix de la catégorie…",
    guessed: "d’après le titre",
    keys: "Retour aux chiffres",
    paidFor: (who, whom) => `${has(who)} payé pour ${after(whom)}`,
    slides: {
      in: { name: "Revenu", line: "De l’argent reçu" },
      own: { name: "Dépense perso", line: "Notez la dépense ou glissez pour partager" },
      equal: { name: "À parts égales", line: "Choisissez qui participe" },
      items: { name: "Par article", line: "Choisissez qui a pris quoi" },
      amounts: { name: "À parts inégales", line: "Choisissez qui participe" },
      for: { name: "Payer pour un ami", line: "Choisissez qui a payé, et pour qui" },
    },
    again: { equal: "Confirmez qui participe", items: "Confirmez qui a pris quoi", amounts: "Confirmez la part de chacun", for: "Confirmez qui a payé, et pour qui" },
    itemsScan: "Scannez d’abord un ticket",
    ways: {
      equal: (paid, people) => `${paid} · parts égales · ${peopleOf(people)}`,
      amounts: (paid, people) => `${paid} · par montants · ${peopleOf(people)}`,
      percent: (paid, people) => `${paid} · en\u00a0% · ${peopleOf(people)}`,
      parts: (paid, people) => `${paid} · en parts · ${peopleOf(people)}`,
      time: (paid, people) => `${paid} · selon la durée · ${peopleOf(people)}`,
      items: (paid, people) => `${paid} · par article · ${peopleOf(people)}`,
    },
    saveAs: {
      in: "Enregistrer comme revenu", own: "Enregistrer comme dépense perso", equal: "Enregistrer à parts égales", items: "Enregistrer par article",
      amounts: "Enregistrer à parts inégales", for: "Enregistrer\u00a0: payé pour un ami",
    },
    problems: {
      people: "Choisissez qui participe",
      unassigned: unownedOf,
      owedUnset: "Indiquez la part de chacun",
      owed: (total) => `Les parts ne font pas ${total}`,
      paid: (total) => `Les paiements ne font pas ${total}`,
    },
    leave: "Quitter sans enregistrer\u00a0?",
    leaveNote: "Ce que vous avez saisi sera perdu.",
    leaveYes: "Quitter",
    leaveNo: "Continuer la saisie",
    mine: "En faire une dépense perso\u00a0?",
    mineNote: "Le partage disparaîtra pour les autres participants.",
    mineYes: "Garder pour moi",
  },

  flow: {
    recent: "Récemment ensemble",
    step: (n, of) => `Étape ${n} sur ${of}`,
    next: "Continuer",
    confirm: "Confirmer",
    people: {
      title: "Avec qui partager",
      note: {
        equal: "Le nombre de personnes détermine la part de chacun.",
        items: "Ensuite, vous direz qui a pris quoi.",
        amounts: "Ensuite, vous direz la part de chacun.",
      },
      add: "Nouvel ami",
      newName: "Son nom",
      all: "Tout cocher",
      none: "Tout décocher",
      notHere: "pas encore là",
      hint: "Vos amis n’ont pas besoin de Telegram\u00a0: ils ouvrent votre lien, choisissent leur nom et voient leur part.",
      selected: peopleOf,
    },
    shares: { title: "Quelle part pour chacun\u00a0?" },
    units: { label: "Répartir par", amounts: "Montants", percent: "%", parts: "Parts", time: "Durée" },
    time: {
      whole: "Toute la durée",
      in: "Compter en",
      same: "Tout du long, ou tapez moins.",
      back: "Remettre toute la durée",
      one: {
        days: (amount, exact) => `1 jour ${exact ? "=" : "≈"} ${amount} chacun`,
        weeks: (amount, exact) => `1 semaine ${exact ? "=" : "≈"} ${amount} chacun`,
        months: (amount, exact) => `1 mois ${exact ? "=" : "≈"} ${amount} chacun`,
      },
      none: "Indiquez la durée",
    },
    parts: {
      count: partsOf,
      one: (amount, exact) => `1 part ${exact ? "=" : "≈"} ${amount}`,
      none: "Donnez au moins une part",
      more: "Une part de plus",
      fewer: "Une part de moins",
    },
    paid: { title: "Qui a payé combien\u00a0?", label: "Montants payés", evenly: "À égalité" },
    amounts: {
      upTo: (total) => `Jusqu’à ${total}`,
      left: (amount) => `Reste ${amount}`,
      over: (amount) => `${amount} de trop`,
      even: "Le compte est bon",
      reset: "Tout effacer",
      exceeds: "Plus que la dépense",
      exceedsNote: (over, from, to) => `C’est ${over} de plus que la dépense. Passer le total de ${from} à ${to}\u00a0?`,
      exceedsYes: (total) => `Passer à ${total}`,
      exceedsNo: "Revenir et corriger",
    },
    items: {
      which: (who) => `Qu’a pris ${who}\u00a0?`,
      whichYou: "Qu’avez-vous pris\u00a0?",
      note: "Touchez tous ses articles, même partagés.",
      noteYou: "Touchez tous vos articles, même partagés.",
      count: (n, of) => `${itemsOf(n)} sur ${of}`,
      all: "Tout cocher",
      none: "Tout décocher",
      skip: "Passer cette personne",
      orphans: unownedOf,
      share: (line) => `Partage de la ligne\u00a0: ${line}`,
      byParts: "en parts",
      byPercent: "en\u00a0%",
    },
    line: {
      note: "Qui partage, et comment.",
      label: "Partage",
      items: "Par article",
      even: "À égalité",
      itemsNote: "Partagé entre tous, au prorata des articles de chacun.",
      nobody: "Cochez qui partage",
      done: "Terminé",
    },
    review: {
      title: "Vérifiez le partage",
      note: "Touchez une personne pour voir le détail de sa part.",
      items: itemsOf,
      receipt: "Tout le ticket",
      receiptNote: (n) => many(n, { one: "# ligne, et qui a pris quoi", other: "# lignes, et qui a pris quoi" }),
    },
    payer: {
      title: "Qui a payé",
      note: "Choisissez qui a avancé l’argent.",
      more: "Une autre personne, ou plusieurs",
    },
    payers: {
      title: "Qui a avancé l’argent",
      note: "Choisissez toutes les personnes qui ont payé. Elles doivent moins\u00a0: une partie est déjà couverte.",
    },
    for: {
      payer: "Qui paie",
      payerNote: "Choisissez qui paie.",
      other: "Pour qui",
      otherNote: "Cette personne devra rembourser la totalité.",
    },
  },

  receipt: {
    title: "Ticket",
    bought: "Date du ticket",
    items: itemsOf,
    total: "Total",
    add: "Ligne",
    extra: "Pourboire ou frais",
    type: "Saisir les articles",
    remove: "Retirer le ticket",
    removed: "Ticket retiré",
    charges: "Partagé entre tous, au prorata",
    mismatch: (lines, total) => `Les lignes font ${lines}, mais le ticket indique ${total}. Vérifiez les prix.`,
    friends: "Partager entre amis\u00a0?",
    line: {
      name: "Nom", item: "Article", new: "Nouvelle ligne",
      kind: "Type de ligne",
      markupHint: "Frais\u00a0: carte, taux de change",
      unit: "Saisi en",
      of: (part, whole) => `${part} ${part.includes("%") ? "de" : "sur"} ${whole}`,
    },
  },

  scan: {
    title: "Scanner un ticket",
    camera: "Prendre une photo",
    gallery: "Choisir dans la galerie",
    sample: "Essayer avec un exemple",
    reading: "Lecture du ticket",
    readingNotes: ["Environ dix secondes", "Un long ticket prend un peu plus de temps", "Encore un peu de patience\u00a0: une minute au plus"],
    found: (n) => many(n, { one: "# ligne trouvée", other: "# lignes trouvées" }),
    failed: "Impossible de lire ce ticket",
    failedNote: "Réessayez avec plus de lumière et le ticket entier dans le cadre, ou saisissez les lignes.",
    offline: "Pas de connexion",
    offlineNote: "La photo n’a pas pu être envoyée. Réessayez une fois en ligne, ou saisissez les lignes.",
    limit: "Aucun scan restant aujourd’hui",
    limitNote: (when) => `Il y en aura de nouveaux ${when}\u00a0; d’ici là, vous pouvez saisir les lignes.`,
    limitSoon: "demain",
    busy: "Le lecteur ne répond pas",
    busyNote: "Votre photo n’y est pour rien. Réessayez dans une minute, ou saisissez les lignes.",
    empty: "Aucune ligne sur cette photo",
    emptyNote: "Est-ce bien un ticket\u00a0? Réessayez en le cadrant en entier, ou saisissez les lignes.",
    fetching: "Récupération de votre photo",
    gone: "Cette photo n’est plus là",
    goneNote: "Le bouton sous la photo marche pendant un jour. Renvoyez-la au bot, ou prenez-en une ici.",
    note: "Jusqu’à trois photos d’un même ticket",
  },

  friend: {
    owesYou: (who) => `${who} vous doit`,
    youOwe: (who) => `Vous devez à ${who}`,
    and: "et",
    settled: "Vous êtes quittes",
    settle: "Régler",
    remind: "Relancer",
    reminded: (who) => `${who} recevra un message du bot`,
    remindedAlready: "Votre dernière relance est toute récente. Laissez passer un jour ou deux.",
    invite: "Inviter",
    inviteNote: (who) => `${who} n’est pas encore dans Non Bank. Envoyez un lien pour lui montrer ce que vous partagez.`,
    webLink: "Sans Telegram\u00a0? Tout dans un navigateur",
    linkText: "Tout ce qu’on a partagé dans Non Bank, et où on en est.",
    together: "Vos partages",
    rename: "Renommer",
    removed: (who) => `${who} n’est plus dans vos amis`,
    inUse: "Cette personne participe à un partage ou à un groupe commun. Retirez-la d’abord de ce partage ou de ce groupe.",
    nothing: "Encore rien de partagé",
    new: "Nouvel ami",
    newNote: "Un nom suffit. Son chat reste gris tant que votre lien n’a pas été ouvert dans Telegram.",
    noName: "?",
    pay: (who) => `Comment payer ${who}`,
    note: "Votre note",
    payCopied: "infos de paiement",
    noteCopied: "note",
  },

  settle: {
    title: "Régler",
    iPay: "Je paie",
    theyPay: (who) => `${who} paie`,
    slidePay: (who) => `Glissez pour payer ${who}`,
    slideGot: (who) => `Glissez quand ${who} aura payé`,
    paid: (who) => `Vous avez remboursé ${who}`,
    got: (who) => `C’est noté\u00a0: ${who} a payé`,
    note: "C’est compté tout de suite. L’autre personne reçoit un message et peut annuler.",
    all: {
      chip: (n) => `Les ${n === 2 ? "deux" : n} dettes`,
      closes: (n) => `Solde en entier les ${n === 2 ? "deux" : n} dettes`,
      rate: "Additionnées au cours du marché",
      between: () => "Compensées entre elles au cours du marché",
      even: "Glissez pour être quittes",
      done: (who) => `Vous et ${who} êtes quittes`,
    },
    after: {
      then: "Ensuite",
      square: "vous serez quittes",
      squareIn: (currency) => `vous serez quittes en ${currency}`,
      theyStill: (who) => `${who} vous devra encore`,
      they: (who) => `${who} vous devra`,
      iStill: (who) => `Vous devrez encore à ${who}`,
      i: (who) => `Vous devrez à ${who}`,
    },
    change: "Modifier le remboursement",
    iPaid: "J’ai payé",
    theyPaid: (who) => `${who} a payé`,
    changeNote: "L’autre personne recevra un message.",
    changed: "Remboursement modifié",
    counts: (sum) => `Compte pour ${sum}`,
    rate: (one, other) => `Cours du marché\u00a0: ${one} ≈ ${other}`,
    wallet: {
      pay: "Portefeuille Telegram",
      atRate: (sum) => `${sum} au cours du marché`,
      sent: "Envoyé\u00a0? Glissez la pièce pour que ce soit compté\u00a0: d’ici, on ne voit pas le transfert.",
      slide: "Glissez après l’envoi",
      outside: "Ici, Telegram ouvre son portefeuille, avec la somme déjà saisie",
    },
  },

  expenses: {
    spent: (month) => `Dépensé en ${month}`,
    earned: (amount) => `Revenus\u00a0: ${amount}`,
    planned: "À venir",
    search: "Rechercher",
    all: "Tout",
    emptyMonth: "Rien ce mois-là",
    deleted: "Dépense supprimée",
    deleteAsk: "Supprimer cette dépense\u00a0?",
    deleteIncomeAsk: "Supprimer ce revenu\u00a0?",
    deleteNote: "Votre liste et le total du mois seront mis à jour.",
    deleteRepeatAsk: "Supprimer cette dépense récurrente\u00a0?",
    deleteRepeatNote: "Plus rien ne sera ajouté. Ce qui l’a déjà été reste.",
    inDays: (n) => many(n, { one: "dans # jour", other: "dans # jours" }),
  },

  expense: {
    split: "Partager avec des amis",
    planned: (day) => `Prévu ${inside(day)}`,
    kind: "Catégorie",
    mine: { of: (category) => MINE[category] ?? category, expense: "Ma dépense", income: "Mon revenu" },
    plain: "Rien qu’à vous\u00a0: personne d’autre ne la voit.",
    plainIncome: "Rien qu’à vous\u00a0: personne d’autre ne le voit.",
    gone: "Cette dépense n’existe plus",
    goneNote: "Elle a été supprimée, ici ou sur un autre appareil.",
  },

  repeat: {
    title: "Répéter",
    never: "Ne se répète pas",
    day: "Chaque jour",
    week: (day) => `Chaque ${inside(day)}`,
    month: (day) => `Chaque mois, le ${day === 1 ? "1er" : day}`,
    year: (date) => `Chaque année, le ${date.replace(/^1(?=\s)/, "1er")}`,
    short: { day: "Chaque jour", week: "Chaque semaine", month: "Chaque mois", year: "Chaque année" },
    remind: "Le bot vous le rappellera ce jour-là",
  },

  plan: {
    ahead: "S’ajoutera tout seul ce jour-là. Le bot préviendra tous les participants.",
    next: (day) => `Celui-ci maintenant, le suivant s’ajoute ${inside(day)}`,
    planned: (day) => `C’est prévu\u00a0: il sera ajouté ${inside(day)}`,
    repeats: (day) => `Il se répète\u00a0: le premier sera ajouté ${inside(day)}`,
    changed: (day) => `Enregistré\u00a0: le prochain sera ajouté ${inside(day)}`,
    ended: "Il ne sera plus ajouté",
    deleteAsk: "Supprimer ce partage prévu\u00a0?",
    deleteNote: "Il ne sera plus ajouté. Les partages déjà ajoutés restent.",
    split: "partage",
    card: {
      repeats: (how) => `Se répète\u00a0: ${inside(how)}`,
      title: "Ajout automatique",
      mine: "Vous avez choisi de répéter ce partage. Le suivant s’ajoute le jour venu, et le bot prévient tous les participants.",
      theirs: (who) => `${who} a choisi de répéter ce partage. Le suivant s’ajoute le jour venu. Tous les participants peuvent arrêter la répétition.`,
      edit: "Modifier la suite",
      stop: "Arrêter la répétition",
      stopped: "Il ne sera plus ajouté",
    },
  },

  categories: CATEGORIES,

  category: {
    title: "Catégories",
    settingsNote: "Ajouter, renommer, supprimer",
    add: "Nouvelle",
    new: "Nouvelle catégorie",
    find: "Chercher",
    findOne: "Chercher une catégorie",
    edit: "Catégorie",
    name: "Nom",
    picture: "Image",
    ownPicture: "Cherchez, ou tapez un emoji",
    groups: {
      food: "Nourriture et boissons", travel: "Voyages et lieux", activities: "Activités", objects: "Objets", nature: "Animaux et nature",
      smileys: "Smileys", people: "Personnes", symbols: "Symboles", flags: "Drapeaux",
    },
    taken: "Une catégorie porte déjà ce nom",
    pictureTaken: "Une autre catégorie a déjà cette image. Choisissez-en une autre.",
    deleted: (title) => `Catégorie ${quoted(title)} supprimée`,
    note: (general) => `Les dépenses d’une catégorie supprimée restent, et comptent dans ${quoted(general)}.`,
  },

  tip: {
    row: "Dire merci",
    rowNote: "En Étoiles Telegram, si Non Bank vous plaît",
    title: "Non Bank vous plaît\u00a0?",
    text: "C’est gratuit et sans pub. Si l’appli vous évite de débattre à chaque addition, vous pouvez remercier l’équipe avec des Étoiles Telegram.",
    send: (stars) => many(stars, { one: "Envoyer # Étoile", other: "Envoyer # Étoiles" }),
    note: "C’est un don, sans contrepartie.",
    thanks: "Merci\u00a0!",
    came: (stars) => `${many(stars, { one: "# Étoile aide", other: "# Étoiles aident" })} Non Bank à rester gratuit pour tout le monde.`,
    failed: "Telegram n’a pas accepté le paiement. Rien n’a été envoyé.",
  },

  account: {
    name: "Votre nom",
    nameHint: "Comme sur Telegram",
    nameNote: "Vos amis le voient dans les partages et les messages du bot. Laissez vide pour garder votre nom Telegram.",
    support: "Aide et assistance",
    supportNote: "Une question, une idée, un bug",
    delete: "Supprimer le compte",
    deleteTitle: "Tout supprimer\u00a0?",
    deleteOwn: "Vos dépenses perso, vos catégories et vos paramètres seront supprimés de votre cloud Telegram.",
    deleteSplits: "Les partages que personne d’autre ne voit seront supprimés. Dans les autres, votre nom restera pour qu’on voie encore qui devait quoi, mais il ne sera plus lié à votre Telegram.",
    deleteFiles: "Les fichiers envoyés par le bot resteront dans votre discussion avec lui. La suppression est définitive.",
    deleteYes: "Supprimer",
    deleteHalf: "Vos partages sont supprimés, mais votre cloud Telegram n’a pas répondu. Réessayez pour supprimer aussi vos dépenses perso.",
    gone: "Tout est supprimé",
    goneNote: "Merci d’avoir essayé Non Bank. Rouvrez l’appli quand vous voulez\u00a0: elle repartira de zéro.",
  },

  settings: {
    title: "Paramètres",
    currency: "Devise principale",
    currencies: "Devise",
    currencyNote: "Celle de vos totaux",
    messages: "Messages du bot",
    messagesNote: "Partages, modifications, remboursements, rappels",
    remind: "Me rappeler les dépenses prévues",
    sounds: "Sons",
    language: "Langue",
    languageAuto: "Comme Telegram",
    languageFailed: "Cette langue n’a pas pu être chargée. Réessayez une fois en ligne.",
    export: "Exporter",
    exportNote: "Vos données dans un fichier, envoyé par le bot",
    exportHow: "Le bot envoie le fichier dans votre discussion avec lui. En chemin, le fichier passe par notre serveur, qui ne le garde pas.",
    exportAll: "Tout",
    exportAllNote: "Un seul fichier avec vos dépenses et vos partages. À l’import, vous retrouvez vos dépenses perso.",
    exportTable: "Tableau",
    exportTableNote: "Dépenses, revenus et votre part des partages, pour Excel, Numbers ou Google Sheets",
    exported: "Envoyé. Le fichier est dans votre discussion avec le bot.",
    exportEmpty: "Rien à exporter pour l’instant",
    oneAtATime: "Un fichier à la fois. Réessayez dans quelques secondes.",
    copies: "Copie mensuelle",
    copiesNote: "Tous les 30 jours, le bot vous envoie un fichier avec vos dépenses perso",
    import: "Importer",
    importNote: "Un fichier d’ici, de l’appli iPhone ou d’une autre appli de partage",
    importing: "Importation",
    restore: "Restaurer cette copie\u00a0?",
    restoreNote: (date, expenses, repeats) =>
      `${date ? `Copie du ${date}\u00a0: ` : ""}${expensesOf(expenses)}${repeats > 0 ? ` et ${many(repeats, { one: "# récurrente", other: "# récurrentes" })}` : ""}.`,
    restoreHow: "Ce qui est dans le fichier remplace les mêmes dépenses ici\u00a0; le reste ne change pas. Les partages ne sont pas touchés\u00a0: ils sont sur notre serveur.",
    restoreOther: (name) => `Cette copie vient d’un autre compte Telegram${name ? `\u00a0: ${name}` : ""}.`,
    restoreYes: "Restaurer",
    restored: (expenses) => many(expenses, { one: "# dépense restaurée", other: "# dépenses restaurées" }),
    imported: (splits, expenses) => `Ajouté\u00a0: ${splitsOf(splits)} et ${expensesOf(expenses)}`,
    adjusted: (titles) => `Les montants ne tombaient pas juste\u00a0: ${titles}. Jetez-y un œil.`,
    whoAreYou: "Qui êtes-vous\u00a0?",
    whoAreYouNote: (title) => `Un ami a déjà importé ${quoted(title)}`,
    storage: "Cloud Telegram",
    storageNote: (percent) => `Vos dépenses en occupent ${percent}`,
    searchCurrency: "Chercher une devise",
    kinds: { label: "Type de monnaie", money: "Devises", coins: "Cryptos", found: (kind, n) => `${kind} · ${n}` },
    ratesNote: "Cours approximatifs",
    ratesBy: "ccvia.app",
    oneIs: (one, other) => `${one} ≈ ${other}`,
    noRate: (codes) => `Pas de cours du marché pour ${codes}`,
  },

  invite: {
    from: (who) => `${who} partage ceci avec vous`,
    which: "Qui êtes-vous\u00a0?",
    you: (who) => `Ici, vous êtes ${who}`,
    yourShare: (sum) => `Votre part\u00a0: ${sum}`,
    notMe: "Ce n’est pas moi",
    notYours: "Ce partage n’est donc pas le vôtre",
    notYoursNote: (who) => `Le lien était pour ${who}. Le partage n’est plus dans votre liste.`,
    itsMe: (who) => `Je suis ${who}`,
    expired: "Ce lien ne fonctionne plus",
    expiredNote: "Demandez qu’on vous en envoie un nouveau.",
    taken: "Ce nom est déjà pris par quelqu’un d’autre",
    all: "Tous les noms de ce partage sont déjà pris",
  },

  outside: {
    title: "Non Bank vit dans Telegram",
    note: "Ouvrez l’appli là-bas, depuis le bot\u00a0: Telegram lui dit qui vous êtes.",
    site: "À propos de Non Bank",
  },

  errors: {
    offline: "Pas de connexion. Réessayez dans un instant.",
    internal: "Quelque chose a mal tourné de notre côté. Réessayez.",
    unauthorized: "La session Telegram est terminée. Fermez l’appli et rouvrez-la.",
    cantWrite: "Le bot ne peut pas encore vous écrire. Autorisez-le, puis réessayez.",
    full: "Votre cloud Telegram est plein\u00a0: ceci reste seulement sur cet appareil. Supprimez quelques dépenses personnelles pour faire de la place.",
  },
};

// The parts that come after the app's start.

const FAMILY: Readonly<Record<Family, string>> = { ton: "TON", btc: "Bitcoin", ltc: "Litecoin", tron: "TRON", evm: "Ethereum", sol: "Solana" };
const EVM = networksOf("evm");

const wallets: PartWords["wallets"] = {
  title: "Portefeuilles",
  add: "Ajouter une adresse",
  manage: "Gérer",
  all: (n) => `Voir les ${n}`,

  emptyTitle: "Suivre un portefeuille",
  emptyNote: "Collez une adresse publique. Son solde s’affiche ici, et ses transferts rejoignent vos dépenses.",
  onlyLooks: "Lecture seule\u00a0: une adresse ne permet aucun transfert. Les soldes et les transferts viennent des index publics de chaque réseau.",
  total: (n) => many(n, { one: "dans # portefeuille, au cours du marché", other: "dans # portefeuilles, au cours du marché" }),
  atRate: "au cours du marché",
  atTodaysRate: (sum) => `${sum} au cours du jour`,

  address: "Adresse",
  addressHint: "Collez une adresse",
  name: "Nom",
  unknown: "Cela ne ressemble pas à l’adresse d’un réseau que nous savons lire.",
  watched: "Vous suivez déjà cette adresse.",
  open: "Ouvrir",
  samples: "Pour essayer",
  family: FAMILY,
  about: {
    ton: "Gram et les jetons que nous connaissons\u00a0: USDT, NOT, MAJOR.",
    btc: "Cette adresse seulement. Une appli de portefeuille peut en changer à chaque paiement.",
    ltc: "Cette adresse seulement. Une appli de portefeuille peut en changer à chaque paiement.",
    tron: "TRX et USDT.",
    evm: `${EVM.slice(0, 2).map(({ name }) => name).join(", ")} et ${EVM.length - 2} autres\u00a0: leurs monnaies, USDT, USDC et quelques autres.`,
    sol: "SOL et les jetons que nous connaissons\u00a0: USDC, USDT, JUP, BONK et d’autres.",
  },
  unnamed: (family) => `Portefeuille ${FAMILY[family]}`,

  looking: "Recherche…",
  unreachable: "L’index du réseau ne répond pas",
  unreachableNote: "Il est peut-être surchargé, ou il n’y a pas de connexion. Rien n’est perdu\u00a0: nous réessayons.",
  stale: "Impossible d’actualiser pour l’instant. Voici les dernières données connues.",
  holds: "Avoirs",
  transfers: "Transferts",
  noTransfers: "Aucun transfert pour l’instant.",
  latestOnly: "Voici les derniers transferts. Les plus anciens ne sont pas encore récupérés.",
  silent: (names) => `${names}\u00a0: les derniers transferts n’ont pas pu être récupérés.`,
  silentOne: "Les derniers transferts n’ont pas pu être récupérés.",
  holdsOnly: (names) => `${names}\u00a0: seul le solde est lu pour l’instant, pas les transferts.`,
  refreshed: (ago) => `Mis à jour ${ago}`,
  justNow: "à l’instant",
  minutesAgo: (n) => `il y a ${n} min`,
  hoursAgo: (n) => `il y a ${n} h`,
  refresh: "Actualiser",
  rename: "Renommer",
  renameHint: "Le nom que vous lui donnez",
  stop: "Ne plus suivre",
  stopped: "Suivi arrêté",
  stopAsk: "Ne plus suivre cette adresse\u00a0?",
  stopNote: "Ses transferts quitteront vos dépenses. Le portefeuille lui-même n’est pas touché, et vous pourrez l’ajouter à nouveau.",
  copyAddress: "Copier l’adresse",
  addressCopied: "adresse",

  to: (who) => `À\u00a0: ${who}`,
  from: (who) => `De\u00a0: ${who}`,
  transfer: "Transfert",
  between: "Entre vos portefeuilles",
  swapped: "Échange",
  notCounted: "Non compté",
  pending: "Pas encore confirmé",
  yours: "à vous",
  whoTitle: "Qui est-ce\u00a0?",
  whoAsk: (address) => `À qui est ${address}\u00a0?`,
  whoNote: "Dites-le une fois\u00a0: ce sera retenu pour tous les transferts avec cette adresse.",
  whoName: "Boutique, personne, plateforme",
  whoCall: "L’appeler ainsi",
  whoForget: "Oublier qui c’est",
  whoNotMine: "Ce n’est pas mon adresse",
  whoMine: "C’est mon adresse",
  whoMineNote: "Les transferts entre vos adresses ne sont pas des dépenses.",
  several: (n) => many(n, { one: "et # autre adresse", other: "et # autres adresses" }),
  counts: { expense: "Compter comme dépense", income: "Compter comme revenu" },
  countsNote: { own: "Entre vos propres adresses, donc non compté.", swap: "Une crypto contre une autre, donc non compté." },
  countsAll: { in: "Pareil pour tous les transferts venant de cette adresse.", out: "Pareil pour tous les transferts vers cette adresse." },
  countsAlike: (n) => many(n, { one: "Pareil pour # autre transfert", other: "Pareil pour # autres transferts" }),
  category: "Catégorie",
  titleAndNote: "Titre et note",
  titleHint: "C’était pour quoi\u00a0?",
  noteHint: "Une note pour vous",
  details: "Détails",
  network: "Réseau",
  fee: "Frais de réseau",
  feeTheirs: "payés par l’expéditeur",
  comment: "Commentaire",
  hash: "Transaction",
  hashCopied: "hash de la transaction",
  received: "Reçu par",
  changeHint: "Si l’une de ces adresses reçoit la monnaie rendue à votre portefeuille, touchez-la et dites-le\u00a0: seul ce qui en est vraiment sorti comptera.",
  sent: "Envoyé par",
  gone: "Ce transfert n’est plus là",
  goneNote: "Son portefeuille n’est plus suivi, ou le réseau l’a rejeté.",
  walletGone: "Ce portefeuille n’est plus suivi",
  walletGoneNote: "Il a été retiré, sur cet appareil ou sur un autre.",
};

const more: PartWords["more"] = {
  wallets: "Portefeuilles crypto",
  walletsNote: "Soldes et transferts par adresse",
  pay: "Apple Pay",
  payNote: "Les achats en magasin s’ajoutent tout seuls",
  receiptDate: "Utiliser la date du ticket",
  receiptDateNote: "Si une date est lue sur le ticket, elle devient celle de la dépense",
  access: "IA et API",
  accessNote: "Interroger ChatGPT sur vos dépenses",
  share: "Partager Non Bank",
  shareNote: "Une invitation pour vos amis",
};

const people: PartWords["people"] = {
  checked: (name, day) => `${day} · confirmé par ${name}`,
  copy: "Copier",

  noteAdd: "Ajouter une note",
  noteOnly: "Rien que pour vous",
  noteTitle: (name) => `Note sur ${name}`,
  noteHint: "Sa carte ou son compte, un numéro de téléphone, tout ce qui est utile",

  mine: "Comment vous payer",
  mineHint: "Un numéro de téléphone, une carte, un compte, la devise\u00a0: ce qui vous arrange",
  mineSeen: "Visible à côté de votre nom par toutes les personnes avec qui vous partagez.",
  mineNone: "Non renseigné",
  remove: "Retirer",
  saved: "Enregistré. Vos amis le voient maintenant.",
  removed: "Retiré",

  tip: "Comment vous payer\u00a0?",
  tipAdd: "Ajouter",
  tipLater: "Plus tard",
  ask: (name) => `${name} voit ceci. Toujours valable\u00a0?`,
  yes: "Oui",
  change: "Modifier",

  group: "Groupe",
  groupNew: "Nouveau groupe",
  groupShort: "Groupe",
  groupName: "Coloc, voyage, bureau…",
  groupNobody: "Cochez ses membres",
  groupNeedsName: "Donnez-lui un nom",
  groupSave: (n) => (n === 0 ? "Enregistrer" : `Enregistrer · ${friendsOf(n)}`),
  groupEdit: (name) => `Modifier ${name}`,
  groupsOf: (name) => `Groupes avec ${name}`,
  groupDeleteAsk: (name) => `Supprimer le groupe ${quoted(name)}\u00a0?`,
  groupDeleteNote: "Seul le groupe disparaît. Vos amis et tous vos partages restent.",
  groupDeleted: (name) => `Groupe ${quoted(name)} supprimé`,
  groupLeave: "Quitter le groupe",
  groupLeaveAsk: (name) => `Quitter le groupe ${quoted(name)}\u00a0?`,
  groupLeaveNote: "Le groupe reste pour les autres. Vos partages restent aussi dans votre liste, dettes comprises.",
  groupLeaveYes: "Quitter",
  groupLeftIt: (name) => `Vous avez quitté le groupe ${quoted(name)}`,
  groupPeople: "Membres",
  groupRest: (n) => `${n} de plus`,
  groupLeft: "n’est pas dans le groupe",
  groupSpent: { about: "Depuis le début, hors remboursements", net: "Hors remboursements", all: "Dépensé ensemble", mine: "Vous avez dépensé" },
  period: "Période",
  periodAll: "Depuis le début",
  periodDates: "Choisir des dates",
  periodFirst: "À partir de quel jour\u00a0?",
  periodLast: "Jusqu’à quel jour\u00a0?",
  periodShow: "Afficher",
  periodNone: "Rien n’a été partagé ces jours-là",
  groupNone: "Aucun partage ici pour l’instant",
  groupNoneNote: "Ce que vous ajoutez ici compte dans le groupe, et aussi dans votre total général.",
  groupBring: (n) => (n === 1 ? "Ajouter un ancien partage" : `Ajouter ${n} anciens partages`),
  groupBringSome: (n) => (n === 1 ? "Ajouter un ancien partage" : "Ajouter d’anciens partages"),
  groupBringTitle: (name) => `Ajouter à ${quoted(name)}`,
  groupBringNote: "Seuls des membres du groupe y ont pris part. Rien ne change dans ces partages, ils comptent désormais aussi dans le groupe.",
  groupBringYes: (n) => `Ajouter ${splitsOf(n)}`,
  groupBrought: (n) => many(n, { one: "# partage ajouté au groupe", other: "# partages ajoutés au groupe" }),
  ruleKey: { marked: "Ajout automatique\u00a0: désactivé", exact: "Ajout automatique\u00a0: tout le groupe", inside: "Ajout automatique\u00a0: entre membres", pair: (who) => `Ajout automatique\u00a0: partages avec ${who}` },
  ruleTitle: "Ajout automatique des partages",
  rules: {
    marked: { name: "Désactivé", note: "Vous choisissez le groupe vous-même en créant un partage." },
    exact: { name: "Partages de tout le groupe", note: "Un partage est ajouté automatiquement si tous les membres du groupe y participent, et personne d’autre." },
    inside: { name: "Partages entre membres", note: "Un partage est ajouté automatiquement s’il ne réunit que des membres du groupe, même pas tous." },
  },
  rulePair: { name: (who) => `Partages avec ${who}`, note: (who) => `Un partage est ajouté automatiquement s’il est seulement entre vous et ${who}.` },
  ruleNote: "Le réglage est le même pour tout le groupe. Tout partage peut être retiré du groupe à la main.",
  ruleSave: (n) => (n === 0 ? "Enregistrer" : `Enregistrer et ajouter ${splitsOf(n)}`),
  ruleSaved: "Enregistré",
  groupInvite: "Inviter",
  groupAlone: "Personne d’autre ne voit encore ce groupe. Envoyez-le dans une discussion\u00a0: il suffit de toucher le bouton pour y entrer.",
  groupInviteText: (name) => `Groupe «\u00a0${name}\u00a0» dans Non Bank\u00a0: les dépenses communes et qui doit quoi à qui.`,
  joinFrom: (who) => `${who} vous invite`,
  joinAre: (who) => `Êtes-vous ${who}\u00a0?`,
  joinOther: "Je ne suis pas dans la liste",
  joined: (friends) => (friends === 0 ? "Vous êtes dans le groupe" : `Vous y êtes · ${many(friends, { one: "# nouvel ami", other: "# nouveaux amis" })}`),
  joinFull: "Ce groupe est complet",
  joinFullNote: "Un groupe peut compter 50 personnes. Demandez qu’on en crée un autre.",
  joinMany: "Vous êtes déjà dans 50 groupes",
  joinManyNote: "Quittez-en un dont vous n’avez plus besoin, puis rouvrez le lien.",
  groupGone: "Ce groupe n’existe plus",
  groupGoneNote: "Il a été supprimé, ou vous n’en faites plus partie. Tous vos partages restent dans votre liste.",
  noteShort: "Note",
};

const paybacksOf = (n: number) => many(n, { one: "# remboursement", other: "# remboursements" });
const incomesOf = (n: number) => many(n, { one: "# revenu", other: "# revenus" });
const entriesOf = (n: number) => many(n, { one: "# opération", other: "# opérations" });

const exchange: PartWords["exchange"] = {
  ai: "Tout, avec votre IA",
  aiNote: "Notes, photos, relevés, discussions",
  asks: {
    title: "Avec votre IA",
    give: "Donnez ce prompt à votre IA",
    giveNote: "Il décrit le tableau que l’appli sait lire.",
    share: "Partager le prompt",
    copy: "Copier le prompt",
    copied: "le prompt",
    add: "Ajoutez ce que vous avez",
    addNote: "Notes, photos, relevés, discussions\u00a0: tout va.",
    bring: "Rapportez ici sa réponse",
    bringNote: "Vous verrez tout avant de l’ajouter.",
    paste: "Coller",
    file: "Choisir un fichier",
    pasteTitle: "Collez la réponse",
    pasteHint: "Le tableau ou toute la réponse",
    check: "Lire",
    same: "C’est le prompt lui-même. Collez ce que votre IA a répondu.",
    none: "Il n’y a pas de tableau pour cette appli. Demandez à votre IA de le commencer par la ligne du prompt.",
  },
  request: `Je transfère mes dépenses dans Non Bank, une appli pour suivre son argent et partager les frais entre amis. De tout ce que je te donne, fais un seul tableau pour elle : notes, feuilles de calcul, discussions, photos, relevés bancaires, exports d’autres applis.

Donne-moi le tableau dans un fichier nommé nonbank.csv, en UTF-8. Si tu ne peux pas créer de fichiers, écris-le dans un bloc de code, ou dans plusieurs s’il est long, chacun commençant par la première ligne donnée plus bas.

Fais tout par toi-même, sans me demander de confirmer quoi que ce soit. Quand quelque chose n’est pas clair, prends le plus probable et dis-moi en quelques mots, après le tableau, ce que tu as supposé. Ne pose de question que là où une erreur changerait qui doit à qui, ou combien. Dans ce cas, demande tout d’un coup, avec des mots simples et sans les noms des colonnes.

La première ligne est toujours celle-ci, à la lettre près :
{head}

Chaque ligne qui suit est une dépense :
- nonbank-1 : un mot parmi trois : expense, income ou payback. expense est une dépense. income est de l’argent que j’ai reçu : un salaire, un avoir. payback est de l’argent rendu pour régler une dette.
- date : comme 2026-05-31. Une date sans année est la dernière qui soit déjà passée ; aujourd’hui, c’est le {today}.
- title : court, comme je l’appellerais : Courses, Taxi du retour.
- category : l’une de celles-ci, à la lettre près, ou rien si aucune ne convient : {categories}.
- amount : la somme entière, avec un point et sans espaces : 1234.50. Jamais en dessous de zéro.
- currency : ses trois lettres, comme EUR. Quand aucune n’est indiquée, c’est {currency}.
- paid_by : qui a payé : me si c’est moi, sinon le nom de la personne. Si plusieurs ont payé : me=50.00; Mila=34.00
- for : pour qui c’était. Rien, si c’était pour moi uniquement. À parts égales : me; Mila; Dan. Autrement : me=20.00; Mila=64.00, qui font ensemble la somme entière.
- note : ce qui mérite d’être gardé en plus. En général, rien.
Pour un payback, paid_by est la personne qui a donné l’argent et for celle qui l’a reçu.

Par exemple :
{head}
expense,2026-05-01,Café,{food},3.40,EUR,me,,
expense,2026-05-02,Dîner,{food},84.00,EUR,me,me; Mila; Dan,
expense,2026-05-03,Taxi,{transport},25.00,EUR,Dan,me=10.00; Dan=15.00,pour l’aéroport
income,2026-05-05,Salaire,{salary},2400.00,EUR,,,
payback,2026-05-10,,,28.00,EUR,Mila,me,

Et aussi :
- Chaque dépense a sa propre ligne. N’en oublie aucune et n’en additionne pas. Les totaux et les soldes ne sont pas des dépenses.
- Une même personne s’écrit partout de la même façon.
- Une cellule qui contient une virgule se met entre guillemets doubles.

Voici ce que j’ai :
`,

  sources: [
    ["Non Bank", "Une copie d’ici ou de l’appli iPhone"],
    ["Splitwise", `${quoted("Export as spreadsheet")} dans un groupe`],
    ["Settle Up", "Le fichier CSV envoyé par e-mail"],
    ["Spliit", "L’export d’un groupe en JSON"],
    ["IHateMoney", "bills.csv ou bills.json d’un projet"],
    ["Cospend", "L’export d’un projet"],
  ],
  samples: "Pour essayer\u00a0:",

  unknown: "L’appli ne sait pas lire ce fichier toute seule. Votre IA peut en faire un qu’elle sait lire.",
  spliitTable: "Le tableau de Spliit ne dit pas qui a payé. Exportez-y le groupe en JSON et choisissez ce fichier.",
  nothing: "Rien à importer dans ce fichier",
  columns: "Il manque au tableau la colonne des dates ou celle des montants. Demandez à votre IA toutes les colonnes du prompt.",

  from: (service) => `Depuis ${service}`,
  made: "Vérifiez avant d’ajouter",
  holds: (expenses, incomes, paybacks, count) =>
    `${joined("et", [[expenses, expensesOf(expenses)], [incomes, incomesOf(incomes)], [paybacks, paybacksOf(paybacks)]]) || "Rien"}${count > 0 ? ` entre ${peopleOf(count)}` : ""}`,
  spent: (sums) => `${sums} dépensés`,
  skipped: (n) => many(n, { one: "# ligne n’a pas pu être lue et sera ignorée.", other: "# lignes n’ont pas pu être lues et seront ignorées." }),
  unsure: (n) => `${many(n, { one: "# dépense a été payée", other: "# dépenses ont été payées" })} à plusieurs, et le fichier ne dit pas qui a payé combien\u00a0: nous comptons des parts égales.`,
  theirs: (n) => many(n, { one: "# ligne est une dépense personnelle de quelqu’un d’autre et sera ignorée.", other: "# lignes sont des dépenses personnelles d’autres gens et seront ignorées." }),
  wrong: (n) => many(n, { one: "# ligne est illisible", other: "# lignes sont illisibles" }),
  row: (n) => `Ligne ${n}`,
  why: {
    kind: (said) => `${quoted(said)} n’est ni une dépense, ni un revenu, ni un remboursement`,
    day: (said) => (said ? `la date n’est pas claire\u00a0: ${said}` : "pas de date"),
    amount: (said) => (said ? `le montant n’est pas clair\u00a0: ${said}` : "pas de montant"),
    currency: (said) => `cette devise n’existe pas\u00a0: ${said}`,
    payer: "il n’est pas dit qui a payé",
    payee: "il n’est pas dit qui a reçu l’argent",
    payback: "plusieurs ont donné et plusieurs ont reçu",
    paid: (comes, total) => `les paiements font ${comes}, et non ${total}`,
    shares: (comes, total) => `les parts font ${comes}, et non ${total}`,
  },
  wrongMore: (n) => `et ${many(n, { one: "# autre ligne", other: "# autres lignes" })}`,
  wrongHow: "Pour l’instant, elles restent de côté. Faites-les corriger par votre IA et rapportez le nouveau tableau\u00a0: rien n’est ajouté deux fois.",
  wrongCopy: "Copier pour votre IA",
  wrongCopied: "la liste pour votre IA",
  mend: "Ces lignes du tableau sont illisibles. Corrige-les et redonne-moi tout le tableau, sous la même forme\u00a0:",
  me: "Qui êtes-vous\u00a0?",
  others: "Les autres",
  self: "C’est moi",
  fresh: "Nouvelle personne",
  known: "Dans vos amis",
  whoIs: (name) => `Qui est ${name}\u00a0?`,
  currency: "Devise",
  currencyNote: "Le fichier n’en indique aucune",
  rows: "À ajouter",
  all: "Tout cocher",
  none: "Tout décocher",
  hereSame: "Vous l’avez déjà",
  here: (title) => `Vous l’avez déjà\u00a0: ${title}`,
  add: (n, kind) => (n === 0 ? "Rien à ajouter" : `Ajouter ${kind === "splits" ? splitsOf(n) : kind === "expenses" ? expensesOf(n) : entriesOf(n)}`),
  adding: (part) => `Ajout… ${part}`,
  again: "Réimporter le même fichier n’ajoute que ce qui est nouveau.",
  allHere: "Tout ce fichier est déjà là.",
  added: (added, kind, known, unseen) => {
    const said = added === 0 ? (unseen === 0 ? "Tout ce fichier est déjà là" : "Rien de nouveau à ajouter")
      : `Ajouté\u00a0: ${kind === "splits" ? splitsOf(added) : kind === "expenses" ? expensesOf(added) : entriesOf(added)}${known > 0 ? `. ${many(known, { one: "# était déjà là", other: "# étaient déjà là" })}` : ""}`;
    return unseen === 0 ? (added > 0 && known > 0 ? `${said}.` : said)
      : `${said}. ${many(unseen, { one: "# de vos partages est", other: "# de vos partages sont" })} chez un ami qui a importé ce fichier en premier\u00a0: demandez-lui une invitation.`;
  },
  handed: (from, to) => `${from} a remboursé ${to}`,

  other: "Pour une autre appli",
  otherNote: "Vos partages dans un fichier que d’autres applis savent lire",
  otherHow: "Ouvrez l’import de l’autre appli et choisissez-y le fichier.",
  whose: "Quels partages",
  everyone: "Tout le monde",
  count: (n) => (n === 0 ? "Aucun partage pour l’instant" : splitsOf(n)),
  table: "Tableau Splitwise",
  tableNote: "Pour Tricount, Splitser, Settle Up et Cospend",
  bills: "Factures IHateMoney",
  billsNote: "Pour IHateMoney",
};

const pay: PartWords["pay"] = {
  title: "Apple Pay",
  head: "Les achats s’ajoutent tout seuls",
  note: "Payez en magasin avec votre iPhone, et le commerce et le montant sont dans votre liste. Il ne reste qu’à choisir avec qui partager.",
  only: ["Seulement quand vous approchez l’iPhone du terminal", "Ce que vous payez avec Apple Pay en ligne ou dans une appli n’arrive pas\u00a0: l’iPhone n’en dit rien."],
  once: "À configurer une seule fois, sur votre iPhone, dans l’appli Raccourcis d’Apple.",
  which: "Version d’iOS",
  versions: { earlier: "iOS 17–26", latest: "iOS 27" },

  steps: {
    copy: ["Copiez votre adresse", "Elle n’est qu’à vous\u00a0: la personne qui l’a peut ajouter des dépenses à votre liste."],
    automation: ["Créez une automatisation", "Ouvrez Raccourcis, puis *Automatisation*, *Nouvelle automatisation* et *Cartes*. Sur iOS 17 et 18, c’est *Transaction*."],
    cards: ["Cochez vos cartes", "Et *Exécuter immédiatement*, pour ne jamais avoir à confirmer. Puis *Créer un raccourci*, sur certains iPhone après *Suivant*."],
    shortcut: ["Créez un raccourci", "Ouvrez Raccourcis, puis *+*, *Automatisation* et *Cartes*. *N’importe quelle carte* convient, laissez ainsi."],
    fetch: ["Ajoutez *Obtenir le contenu de l’URL*", "Cherchez l’action par son nom et collez l’adresse là où il est écrit *URL*."],
    open: ["Dépliez-la avec la flèche", "*En afficher plus*, au bout de la ligne. La méthode est *POST*, le corps *JSON*."],
    names: ["Ajoutez deux champs de texte", "En bas, sous le corps, touchez le plus vert, choisissez *Texte* et nommez le champ *shop*. Ajoutez le second de la même façon\u00a0: *sum*."],
    fields: ["Mettez une variable dans chacun", "À chaque paiement, l’iPhone la remplace par le magasin ou le montant."],
    payment: ["Mettez une variable dans chacun", "À chaque paiement, l’iPhone la remplace par le magasin ou le montant."],
    locked: ["Autorisez-le quand l’iPhone est verrouillé", "Touchez *ⓘ* en bas, puis *Confidentialité*, et activez-y l’interrupteur de l’écran verrouillé."],
    run: ["Appuyez une fois sur *▶*", "L’iPhone demande l’autorisation\u00a0: *Toujours autoriser*. Puis *OK* ou la coche en haut. Ici, vous verrez que c’est bien arrivé."],
    launch: ["Appuyez une fois sur *▶*", "L’iPhone demande l’autorisation\u00a0: *Autoriser*. Puis *OK* ou la coche en haut. Ici, vous verrez que c’est bien arrivé."],
    ready: ["Ajoutez le raccourci tout prêt", "Sur la page qui s’ouvre, touchez *Obtenir le raccourci*, puis *Ajouter ce raccourci*."],
    switch: ["Activez son automatisation", "Touchez longuement le raccourci ajouté et choisissez *Modifier*. Touchez ensuite la flèche de son premier bloc, et activez l’interrupteur. Si l’iPhone demande l’autorisation, acceptez."],
    join: ["Appuyez-y une fois sur *▶*", "L’iPhone demande l’autorisation, en général deux fois\u00a0: choisissez à chaque fois *Autoriser*. Telegram s’ouvre, et votre iPhone est connecté."],
  },
  taps: {
    fields: [
      "Touchez l’espace vide à droite de *shop*.",
      "Dans la ligne au-dessus du clavier, touchez *Entrée du raccourci*.",
      "Ces mots sont maintenant dans le champ. Touchez-les.",
      "Choisissez *Commerçant* et fermez la liste.",
      "Même chose avec *sum*, mais choisissez *Montant*.",
    ],
    payment: [
      "Touchez l’espace vide à droite de *shop*.",
      "Au début de la ligne au-dessus du clavier, touchez *Sélectionner une variable*.",
      "Tout le raccourci s’affiche. Juste sous son premier bloc, touchez *Transaction*.",
      "*Transaction* est maintenant dans le champ. Touchez-la.",
      "Choisissez *Commerçant* et faites glisser la liste vers le bas.",
      "Même chose avec *sum*, mais choisissez *Montant*.",
    ],
  },
  like: "Voici le résultat attendu\u00a0:",
  add: "Ajouter à Raccourcis",
  byHand: "Configurer manuellement",
  given: "Prendre le raccourci tout prêt pour iOS 27",
  copy: "Copier l’adresse",
  address: "l’adresse",
  action: { get: "Obtenir le contenu de", method: "Méthode", body: "Demander le corps", shop: "Commerçant", sum: "Montant" },
  there: {
    get: "Obtenir le raccourci", add: "Ajouter ce raccourci",
    off: "", before: "", card: "N’importe quelle carte", after: "", on: "", notify: "",
    edit: "Modifier",
    allow: "Autoriser", always: "Toujours autoriser",
    privacy: "Confidentialité", locked: "",
    automation: "Automatisation", start: "Nouvelle automatisation", wallet: "Cartes", now: "Exécuter immédiatement", next: "Suivant", make: "Créer un raccourci",
    fetch: "Obtenir le contenu de l’URL",
    field: "", text: "Texte", variable: "Sélectionner une variable", input: "Entrée du raccourci", payment: "Transaction",
  },

  waiting: "On attend votre iPhone",
  waitingNote: "Dès qu’il donne signe de vie, c’est écrit ici.",
  works: "Votre iPhone a donné signe de vie\u00a0!",
  worksNote: "Maintenant, payez quelque chose avec, en magasin.",
  bare: "Quelque chose est arrivé, sans commerce ni montant",
  bareNote: "Comparez l’action avec l’image. Si tout est pareil, essayez avec un vrai paiement en magasin.",

  joinAsk: "Connecter cet iPhone\u00a0?",
  joinNote: "Ce que vous réglerez avec lui en magasin s’ajoutera tout seul à votre liste. N’acceptez que si vous venez d’appuyer vous-même sur ▶ dans le raccourci Non Bank.",
  joinYes: "Connecter",
  other: "Cet iPhone est connecté à un autre compte",
  otherNote: "Désactivez-y Apple Pay, puis appuyez de nouveau sur ▶.",

  on: "Ça marche",
  last: "En dernier",
  tell: "Message du bot",
  tellNote: "Après chaque achat",
  again: "Comment configurer",
  againNote: "Pareil sur un autre iPhone",
  off: "Désactiver",
  offTitle: "Désactiver Apple Pay\u00a0?",
  offNote: "Les nouveaux achats n’arriveront plus. Ceux de votre liste restent. Supprimez aussi l’automatisation dans Raccourcis.",
  offYes: "Désactiver",
  start: "Configurer",

  card: "Nouvelle carte dans *Cartes*\u00a0? Cochez-la aussi dans l’automatisation\u00a0: Raccourcis, *Automatisation*.",
  limits: [
    "Rien n’arrive\u00a0? Dans les réglages de l’iPhone, sous *Apps*, *Cartes*, les données cellulaires doivent être activées.",
    "Le commerce et le montant passent par notre serveur et y sont effacés dès que l’appli les a.",
  ],

  many: (n) => many(n, { one: "# nouvel achat", other: "# nouveaux achats" }),
  split: "Partager",

  twice: "C’est le même achat\u00a0?",
  twiceNote: "L’un vient de votre iPhone, vous avez ajouté l’autre. Si c’est le même, le vôtre reste.",
  keepOne: "Oui, le même",
  keepBoth: "Non, deux",

  gone: "Cet achat n’est plus ici",
  goneNote: "Il a été supprimé après le message du bot.",
};

const unfinished: PartWords["unfinished"] = {
  title: "Pas terminé",
  label: (what) => `Pas terminé\u00a0: ${what}`,
  heads: {
    own: "Vous n’avez pas terminé cette dépense",
    income: "Vous n’avez pas terminé ce revenu",
    split: "Vous n’avez pas terminé ce partage",
    change: "Vous n’avez pas terminé cette modification",
    payback: "Vous n’avez pas terminé ce remboursement",
  },
  note: "L’appli s’est fermée avant l’enregistrement. Tout ce que vous avez saisi est encore là.",
  go: "Continuer",
  drop: "Supprimer le brouillon",
  dropped: "Brouillon supprimé",
  moved: "Ce partage a changé entre-temps. Voici où il en est.",
};

const access: PartWords["access"] = {
  title: "IA et API",
  halves: { label: "Pour quoi faire", ai: "IA", api: "API" },

  head: "Interrogez une IA sur vos dépenses",
  note: "Envoyez le prompt à ChatGPT, Claude ou une autre IA. Elle ouvrira votre lien privé et lira les dépenses. Elle ne pourra rien modifier.",
  share: "Partager le prompt",
  copy: "Copier le prompt",
  text: "le prompt",

  connect: "Connecter une seule fois (MCP)",
  claude: {
    name: "Claude",
    note: "Ensuite dans chaque discussion, sans le prompt",
    title: "Connecter Claude",
    steps: [
      ["Ouvrez Claude", "Le nom et l’URL y sont déjà remplis."],
      ["Appuyez sur *Continue*, puis sur *Add*", "S’il est question de se connecter, choisissez *No sign-in*. Si *Connect* s’affiche à la fin, appuyez aussi dessus."],
      ["Activez Non Bank dans une discussion", "Dans le champ du message, touchez *+*, ouvrez *Connectors* ou *Plugins* et activez *Non Bank*. Vous pouvez alors poser vos questions."],
    ],
    open: "Ouvrir Claude",
    copy: ["Copier l’URL", "pour ajouter le connecteur à la main"],
    waits: ["On attend Claude", "Dès qu’il est connecté, une coche apparaît ici."],
    came: ["Claude est connecté\u00a0!", "Activez Non Bank dans une discussion et posez vos questions."],
    lost: "Claude dit qu’il n’a pas d’outils pour cela\u00a0? Vérifiez l’étape 3 ou commencez une nouvelle discussion.",
  },
  others: { name: "ChatGPT et d’autres", note: "L’URL pour les connecter" },
  linked: (when) => `Connexion\u00a0: ${when}`,
  chatgpt: "ChatGPT ne se connecte que sur son site, et pas avec toutes les offres\u00a0: *Plugins* → *+* → *Add custom MCP server*.",

  scene: {
    kind: (category, month) => `${category} en ${month}\u00a0?`,
    today: "Combien aujourd’hui\u00a0?",
    owe: "Qui me doit\u00a0?",
    nobody: "Personne",
  },

  request: (at) => `Aide-moi à comprendre mes dépenses. Je les note dans une appli qui s’appelle Non Bank, et on peut les lire par les liens ci-dessous. Seulement les lire\u00a0: rien ne peut y être modifié. Si Non Bank est déjà connecté chez toi (MCP), lis-les par là.

Tout en bref\u00a0: ${at.all}
Dépenses de ce mois-ci\u00a0: ${at.month}
Dépenses du mois dernier\u00a0: ${at.last}
Dépenses de cette année\u00a0: ${at.year}
Qui doit à qui\u00a0: ${at.debts}

Ouvre maintenant le premier lien, et les autres quand tu en as besoin. Ouvre-les exactement comme ils sont écrits ici, sans changer une lettre. Moins veut dire dépensé, plus veut dire reçu.

Si un lien ne s’ouvre pas, ou si tu n’as rien pour ouvrir des liens, dis-le et n’invente rien. Explique-moi alors comment te laisser chercher sur le web, ou comment te connecter ce serveur MCP, qui ne demande pas d’identification\u00a0: ${at.connector}

Commence par quelques phrases sur ce mois-ci\u00a0: combien je dépense, pour quoi, et ce qui saute aux yeux. Puis attends mes questions.`,

  api: {
    head: "Vos dépenses dans d’autres applis",
    note: "Utilisez ces liens dans vos intégrations\u00a0: ils donnent les mêmes chiffres que Non Bank. Touchez pour copier.",
    dots: "Les points sont votre clé privée. Elle est copiée en entier.",
    any: {
      name: "Pour n’importe quelle appli",
      today: "Total du jour",
      says: (sum) => `«\u00a0Dépensé aujourd’hui\u00a0: ${sum}\u00a0»`,
      month: ["Dépenses de ce mois-ci", "Totaux par catégorie et la liste"],
      debts: ["Qui doit à qui", "Une ligne par personne"],
      how: "Par exemple, dans *Raccourcis* sur iPhone, collez le lien dans l’action *Obtenir le contenu de l’URL*. La réponse peut être affichée ou lue à voix haute.",
    },
    sheets: {
      name: "Google Sheets",
      formula: ["Formule pour une feuille vide", "À coller dans une cellule\u00a0: toutes vos dépenses, toujours à jour"],
    },
    raw: { name: "CSV et JSON", table: "Toutes les dépenses", data: "Dépenses de ce mois-ci" },
    narrow: {
      name: "Période et filtres",
      period: ["Période", "Les jours voulus. À la place de *last-month*, vous pouvez mettre\u00a0:"],
      category: ["Filtre par catégorie", "Seulement les dépenses d’une catégorie. Écrivez son nom comme dans l’appli."],
      search: ["Recherche", "Seulement les dépenses avec ce mot dans le titre, la note, le nom d’un ami ou celui du groupe."],
      word: "cafe",
      how: (both) => `Les filtres se mettent tout à la fin d’un lien de dépenses ou de leur somme. Les deux ensemble\u00a0: *${both}*`,
    },
  },
  link: "le lien",
  url: "l’URL",
  formula: "la formule",

  access: "Votre lien privé",
  about: "Il est dans tout ce que vous copiez ici. Quiconque l’a peut lire vos dépenses, rien de plus.",
  closed: "Il n’existe pas encore\u00a0: il est créé dès que vous copiez quelque chose ici. Quiconque l’a peut lire vos dépenses, rien de plus.",
  seen: "Voir ce qu’il montre",
  seenTitle: "Ce que montre votre lien",
  seenNote: "C’est ce que lit votre IA. Si elle n’ouvre pas les liens, copiez le texte et collez-le dans la discussion.",
  whole: "Tout copier",
  all: "tout le texte",
  sending: "Vos dépenses sont en route…",
  unsent: "Les dernières dépenses n’y sont pas encore",
  unopened: "Personne ne l’a encore ouvert",
  opened: (when) => `Dernière ouverture\u00a0: ${when}`,
  heard: "Vos dépenses viennent d’être lues",

  anew: "Nouveau lien",
  anewNote: "Si l’ancien est en de mauvaises mains",
  anewTitle: "Créer un nouveau lien\u00a0?",
  anewText: "L’ancien cesse aussitôt de marcher. Votre IA et les autres applis auront besoin du nouveau.",
  anewYes: "En créer un",
  made: "Votre lien est maintenant nouveau",
  off: "Supprimer le lien",
  offTitle: "Supprimer le lien\u00a0?",
  offText: "Avec lui, on ne pourra plus rien lire, et la copie de vos dépenses est effacée de notre serveur. Vos dépenses restent chez vous.",
  offYes: "Supprimer",
  mind: [
    "L’entreprise derrière une IA voit ce que l’IA a lu.",
    "Tant que le lien existe, une copie de vos dépenses est gardée sous clé sur notre serveur. La seule clé se trouve dans le lien lui-même.",
  ],
};

export const language: Language = { words: fr, parts: { wallets, more, people, exchange, pay, unfinished, access }, kinds: KINDS };
