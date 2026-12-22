import { type ReceiptItem, makeItem } from "../../src/receipt/index.ts";

type Line = readonly [name: string, quantity: number, price: number, total: number];

/**
 * A real receipt of 28 lines from Maxi, 6 952.99 RSD, photographed in two
 * parts that share no line. Every line of it is printed as "unit price,
 * quantity, amount". A model once took 329.99 for the strawberries, the unit
 * price of two.
 */
export const MAXI_TOP: readonly Line[] = [
  ["Kornisoni baby extra 680g", 1, 447.99, 447.99],
  ["Bela kesa treger.Maxi 2025", 4, 19.99, 79.96],
  ["Salsa guacamole WM 300g", 1, 250.99, 250.99],
  ["Voda gazirana Rosa 0,5L PCT", 1, 48, 48],
  ["Gustin Dr.Oetker 200g", 1, 217.99, 217.99],
  ["Brokoli cvet 400g", 1, 389.99, 389.99],
  ["Grasak ster.mlad Bonduelle400g", 1, 199.99, 199.99],
  ["Sargarepa snack 500g", 1, 299.99, 299.99],
  ["Nutrino lab Strong Cnergy 180g", 1, 189.99, 189.99],
  ["Nutrino lab Matcha Cnergy180g", 1, 189.99, 189.99],
  ["Sladoled Quattro Winter 800ml", 1, 389.99, 389.99],
  ["Protein sejk vanila Imlek 0.3l", 1, 154.99, 154.99],
  ["Slag krem Montare Vegan 500ml", 1, 381.99, 381.99],
  ["Ulje kokos hl.cedj.Lucar150g", 1, 379.99, 379.99],
];

export const MAXI_BOTTOM: readonly Line[] = [
  ["Napitak soja vanila protein 1l", 1, 418.99, 418.99],
  ["Sargarepa domaca", 0.484, 89.99, 43.56],
  ["Zel.kesa-voce,povr. rucka Maxi", 1, 1, 1],
  ["Limun Mayer", 0.142, 159.99, 22.72],
  ["Kafa tradicionalna Jacobs 200g", 2, 459.99, 919.98],
  ["Krompir crveni Cherie 1kg", 1, 269.99, 269.99],
  ["Pomelo komad", 1, 179.99, 179.99],
  ["Majonez Thomy Delight 220g", 1, 240.99, 240.99],
  ["Doritos Sweet Chilli 90g", 1, 99.99, 99.99],
  ["Puding cok. Protein Imlek 200g", 1, 144.99, 144.99],
  ["Jogurt Grekos 150g", 1, 59.99, 59.99],
  ["Jagoda 250g", 2, 329.99, 659.98],
  ["Cips domac.kajmak Chipsy 145g", 1, 193.99, 193.99],
  ["Zvaka Orbit Blueb.pellets 14g", 1, 74.99, 74.99],
];

export const MAXI_TOTAL = 6952.99;

/** The lines as a model gives them, some of them not as printed. */
export const maxiLines = (
  lines: readonly Line[],
  misread: Readonly<Record<string, Partial<Pick<ReceiptItem, "quantity" | "price" | "total">>>> = {},
): ReceiptItem[] => lines.map(([name, quantity, price, total]) =>
  makeItem({ name, quantity, price, total, ...misread[name] }));
