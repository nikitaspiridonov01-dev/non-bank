// The words an expense is named with in German: see Kind in lib/guess.ts. A star is for what a word is joined with ("Geburtstagsgeschenk")
// and for its endings; a word that begins others of another meaning is written out ("hund" begins "hundert").

import type { Kind } from "../lib/guess.ts";

export const KINDS: readonly Kind[] = [
  ["waschmaschine* kühlschrank* staubsauger* spülmaschine* mikrowelle* kaffeemaschine*", "🔌", "electronics"], ["abo abos abonnement* rundfunk*", "☁️", "subscription"],
  ["pizza* pizzeria", "🍕", "food"], ["sushi* ramen", "🍣", "food"], ["burger* döner* pommes imbiss*", "🍔", "food"],
  ["kaffee kaffeehaus kaffeetrinken café cafés tee", "☕️", "food"], ["bier* kneipe*", "🍺", "food"], ["wein weine weinprobe weinstube glühwein*", "🍷", "food"],
  ["cocktail* bar drinks getränk*", "🍸", "food"], ["frühstück* brunch* bäcker* brötchen*", "🥐", "food"],
  ["abendessen* mittagessen* essen restaurant* mittag kantine* gaststätte*", "🍽️", "food"],
  ["eis eisdiele* eisbecher* nachtisch* dessert*", "🍦", "food"], ["kuchen* torte*", "🍰", "food"], ["grill* steak*", "🍖", "food"],
  ["supermarkt* lebensmittel* einkauf* wocheneinkauf* markt wochenmarkt* rewe edeka aldi lidl penny", "🛒", "groceries"],
  ["taxi* uber", "🚕", "transport"], ["zug züge zugticket* zugfahrt* bahn* deutschlandticket", "🚆", "transport"], ["flug*", "✈️", "transport"],
  ["bus busse busticket* busfahrt* straßenbahn* tram* fahrkarte* fahrschein* monatskarte*", "🚌", "transport"],
  ["tanken tankstelle* benzin* diesel* sprit", "⛽️", "transport"],
  ["parken parkplatz* parkhaus* parkgebühr* parkschein* auto autos autowäsche autobahn* maut* mietwagen* werkstatt*", "🚗", "transport"],
  ["fähre* boot boote bootsfahrt* schiff*", "⛴️", "transport"],
  ["hotel* hostel* unterkunft* übernachtung*", "🏨", "hotel"], ["ferienhaus* ferienwohnung* hütte*", "🏡", "hotel"], ["miete* wohnung* kaution*", "🏠", "rent"],
  ["strom* wasser wasserrechnung nebenkosten* heizung* internet* gas gasrechnung rechnung* müll*", "💡", "utilities"],
  ["kino* film filme", "🍿", "entertainment"], ["konzert* festival*", "🎸", "entertainment"], ["museum* museen theater* ausstellung* oper", "🎭", "entertainment"],
  ["karaoke*", "🎤", "entertainment"], ["bowling* kegeln", "🎳", "entertainment"], ["ski* snowboard* schlittschuh*", "⛷️", "entertainment"],
  ["geschenk* geburtstag* blumen*", "🎁", "gift"], ["party* feier feiern", "🎉", "entertainment"],
  ["apotheke* arzt* zahnarzt* medikament* krankenhaus* massage* physio*", "💊", "healthcare"], ["fitness* gym yoga* schwimmbad* sportverein*", "🏋️", "healthcare"],
  ["katze* hund hunde hundefutter* hundesteuer* tierarzt* tierfutter* haustier*", "🐾", "pet"],
  ["reparatur* werkzeug* handwerker* klempner* elektriker* baumarkt*", "🛠️", "maintenance"],
  ["kleidung* kleid kleider hemd* jacke* hose hosen mantel* pullover*", "👕", "fashion"], ["schuh* stiefel* sneaker*", "👟", "fashion"],
  ["laptop* computer* kopfhörer* ladegerät* ladekabel*", "💻", "electronics"], ["handyvertrag* mobilfunk*", "📱", "utilities"], ["handy handys handyhülle* telefon*", "📱", "electronics"],
  ["buch bücher kurs* schule* schulbuch* uni universität* nachhilfe* studium*", "📚", "education"],
  ["gehalt* lohn*", "💰", "salary"], ["aktie* dividende* depot* investition*", "📈", "investments"],
  ["kita* spielzeug* windel* babysitter* kindergarten*", "🧸", "family"],
  // Only a picture: there is no category of ours for these.
  ["reise* urlaub*", "🧳"], ["versicherung*", "🛡️"], ["krypto*", "🪙"], ["einkommen* einnahme*", "💰"], ["spende*", "🎗️"],
  ["steuer* gebühr* strafzettel* bußgeld*", "🧾"], ["kind kinder", "🧸"], ["kredit* schulden* darlehen*", "💳"], ["ersparnis* sparen", "📈"],
  ["wäsche* reinigung* putzen", "🧺"], ["friseur* haarschnitt*", "💇"], ["kosmetik* schminke", "🧴"], ["maniküre nagelstudio*", "💅"],
  ["möbel* sofa ikea", "🛋️"], ["zigarette* tabak*", "🚬"],
];
