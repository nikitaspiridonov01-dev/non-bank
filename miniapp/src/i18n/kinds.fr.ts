// The words an expense is named with in French: see Kind in lib/guess.ts. More than one of a thing is known without a star, but for those that end in an x.

import type { Kind } from "../lib/guess.ts";

export const KINDS: readonly Kind[] = [
  ["frigo réfrigérateur aspirateur lave cafetière bouilloire", "🔌", "electronics"], ["abonnement deezer", "☁️", "subscription"],
  ["pizza pizzeria", "🍕", "food"], ["sushi ramen", "🍣", "food"], ["burger hamburger kebab tacos mcdo", "🍔", "food"],
  ["café", "☕️", "food"], ["bière pub", "🍺", "food"], ["vin", "🍷", "food"], ["verre cocktail bar apéro apéritif boisson", "🍸", "food"],
  ["boulangerie croissant viennoiserie brunch pain", "🥐", "food"], ["dîner déjeuner resto restaurant repas cantine brasserie bistro* traiteur", "🍽️", "food"],
  ["glace glacier dessert", "🍦", "food"], ["gâteau* pâtisserie", "🍰", "food"], ["barbecue grillade steak", "🍖", "food"],
  ["courses supermarché marché épicerie primeur boucherie alimentation leclerc auchan intermarché monoprix", "🛒", "groceries"],
  ["taxi vtc", "🚕", "transport"], ["train sncf tgv", "🚆", "transport"], ["vol avion aéroport", "✈️", "transport"],
  ["bus métro tram tramway navigo", "🚌", "transport"], ["essence carburant gazole diesel", "⛽️", "transport"],
  ["parking voiture péage stationnement garage", "🚗", "transport"], ["ferry bateau*", "⛴️", "transport"],
  ["hôtel auberge", "🏨", "hotel"], ["gîte villa chalet", "🏡", "hotel"], ["loyer appartement appart", "🏠", "rent"],
  ["électricité eau internet chauffage gaz facture wifi", "💡", "utilities"],
  ["ciné* film", "🍿", "entertainment"], ["concert festival", "🎸", "entertainment"], ["musée théâtre exposition expo opéra", "🎭", "entertainment"],
  ["karaoké", "🎤", "entertainment"], ["bowling", "🎳", "entertainment"], ["ski snowboard patinoire", "⛷️", "entertainment"],
  ["cadeau* fleur fleuriste anniversaire bouquet", "🎁", "gift"], ["fête soirée", "🎉", "entertainment"],
  ["pharmacie médecin médicament dentiste hôpital hôpitaux docteur kiné* ostéo*", "💊", "healthcare"], ["sport gym yoga piscine musculation", "🏋️", "healthcare"],
  ["chat chien vétérinaire croquettes", "🐾", "pet"], ["réparation plombier électricien bricolage outil", "🛠️", "maintenance"],
  ["vêtement chemise veste robe pantalon manteau* pull", "👕", "fashion"], ["chaussure baskets bottes", "👟", "fashion"],
  ["ordinateur ordi écouteurs chargeur casque", "💻", "electronics"], ["téléphone portable", "📱", "electronics"], ["forfait", "📱", "utilities"],
  ["livre cours école université formation scolarité", "📚", "education"],
  ["salaire paie paye", "💰", "salary"], ["actions dividende bourse investissement", "📈", "investments"],
  ["crèche jouet couches nounou", "🧸", "family"],
  // Only a picture: there is no category of ours for these.
  ["voyage vacances", "🧳"], ["assurance", "🛡️"], ["crypto*", "🪙"], ["revenu", "💰"], ["don", "🎗️"],
  ["impôt taxe amende frais", "🧾"], ["enfant", "🧸"], ["prêt dette crédit", "💳"], ["épargne économies", "📈"],
  ["lessive pressing ménage laverie", "🧺"], ["coiffeur coiffeuse", "💇"], ["cosmétique maquillage", "🧴"], ["manucure ongles", "💅"],
  ["meuble canapé", "🛋️"], ["cigarette tabac", "🚬"],
];
