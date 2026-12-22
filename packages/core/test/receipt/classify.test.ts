import { describe, expect, it } from "vitest";
import { type LineVerdict, classifyLine, isBareLabel, isTaxLine } from "../../src/receipt/classify.ts";

const expectAll = (verdict: LineVerdict, lines: string[]) => {
  for (const line of lines) expect(classifyLine(line), line).toBe(verdict);
};

describe("the grand total", () => {
  it("is recognised in every language", () => {
    expectAll("total", [
      "TOTAL 1500,00", "Total: 50.00", "Итого 1500", "К ОПЛАТЕ 1500,00", "UKUPNO 250,00", "Razem 50,00",
      "GESAMT 80,00", "Totale 30,00",
    ]);
  });

  it("is not a subtotal", () => {
    expectAll("notProduct", ["SUBTOTAL 1200.00", "Sub-total $35"]);
  });

  it("is recognised with an invisible space after it", () => {
    expectAll("total", ["TOTAL\u200B"]);
  });

  it("is recognised in Serbian Cyrillic", () => {
    expectAll("total", ["Укупан износ: 22.460,00", "Укупно 1500,00"]);
  });
});

describe("lines nobody bought", () => {
  it("skips taxes in every language", () => {
    expectAll("notProduct", [
      "VAT 18% 12.50", "Tax 5.00", "TVA 20%", "IVA 21,00", "MwSt. 7,50", "НДС 18% 12,50", "PDV 50,00",
      "Podatek VAT 5,00",
    ]);
  });

  it("skips payment lines in every language", () => {
    expectAll("notProduct", [
      "CASH 100", "Card 1500.00", "Visa 1500", "Картой 1500", "Наличные 100", "Gotovina 50", "Kartica 100",
      "Espèces 30,00", "Carte bancaire 50", "Efectivo 80", "Tarjeta 100", "Dinheiro 80", "Cartão 100", "Contanti 30",
      "Gotówka 50", "Apple Pay 1500",
    ]);
  });

  it("skips change", () => {
    expectAll("notProduct", ["Change 5.00", "Сдача 5", "Rückgeld 2,00", "Reszta 1,50"]);
  });

  it("skips loyalty points", () => {
    expectAll("notProduct", ["Points earned: 25", "Бонусы 50", "Loyalty +12"]);
  });

  it("skips empty lines", () => {
    expectAll("notProduct", ["", "   "]);
  });

  it("skips the waiter, the table and the order number", () => {
    expectAll("notProduct", [
      "Waiter: Anna", "Server: Marko", "Table: 31", "Guest: 2", "Open: 11.04.2026 13:08", "Order No. 261505",
    ]);
  });

  it("skips a Serbian cashier in any case form", () => {
    expectAll("notProduct", ["Касир: Nemanja Stojicic 687/1.0.1", "Касира 12345", "Касиром Nemanja"]);
  });

  it("skips a Serbian waiter", () => {
    expectAll("notProduct", ["Конобар: Marko", "Конобара: Marko"]);
  });

  it("skips the headers of a Serbian fiscal receipt", () => {
    expectAll("notProduct", [
      "Артикли промет продаја", "Назив Кол. Укупно", "Ознака Име О-ПДВ Стопа", "ПФР време: 12345",
      "Броач рачуна: 72983",
    ]);
  });

  it("skips Serbian tax lines, even next to the word for the total", () => {
    expectAll("notProduct", ["Укупан износ пореза: 3.743,33", "20,00% 3.743,33 Порез"]);
  });
});

describe("discounts", () => {
  it("are recognised in every language", () => {
    expectAll("discount", [
      "Discount -5.00", "Скидка 10", "Sconto 5", "Rabatt -2,50", "Remise 3,00", "Descuento -1,50", "Desconto 4,00",
      "Rabat 5,00", "Popust 10", "Voucher -10,00", "Promo code -3,00",
    ]);
  });

  it("are not marketing words found in product names", () => {
    expectAll("keep", [
      "Super Deal 380,00", "Combo Meal 12.99", "Lunch Deal 8,50", "Family Bundle 24,00", "Off-road tyre 99,00",
      "Save-A-Lot Soap 3,20",
    ]);
  });

  it("include an explicit percentage off", () => {
    expectAll("discount", ["20% off -5,00", "10%off -2,00"]);
  });

  it("win over the word total", () => {
    expectAll("discount", ["Total discount -5,00"]);
  });

  it("are recognised in capitals, where ß is SS", () => {
    expectAll("discount", ["Ermäßigung -2,00", "ERMÄSSIGUNG -2,00"]);
  });
});

describe("fees", () => {
  it("don't include tips, which are only marked by hand", () => {
    expectAll("keep", ["Tip 10.00", "Чаевые 100", "Mancia 5", "Napojnica 2", "Napiwek 5"]);
    expectAll("fee", ["Service charge 15%"]);
  });

  it("are recognised in every language", () => {
    expectAll("fee", ["Service fee 3.50", "Delivery fee 2,00", "Сбор 1,50", "Gebühr 4,00", "Frais de service 2,50"]);
  });

  it("are recognised however the words are separated", () => {
    expectAll("fee", [
      "Service  Charge 5,00", "Service\tCharge 5,00", "Service-Charge 5,00", "Svc fee 2,00", "Svc. charge 2,00",
    ]);
  });

  it("include service in Russian in any case form", () => {
    expectAll("fee", ["Обслуживание 5%", "За обслуживание 200", "Обслуживания 150"]);
  });

  it("include a charge with a word that says what for", () => {
    expectAll("fee", ["Cover charge 3,00", "Booking charge 5,00", "Extra charge 2,00", "Minimum charge 10,00"]);
  });

  it("don't include chargers", () => {
    expectAll("keep", ["Charging pad 19,99", "Phone charger 25,00"]);
  });
});

describe("numbers that aren't prices", () => {
  it("skips masked cards", () => {
    expectAll("notProduct", ["**** 1234 1500.00", "xxxx 5678 100", "Visa ending in 4321"]);
  });

  it("skips phone numbers", () => {
    expectAll("notProduct", ["+1 (555) 123-4567", "+7 916 123 45 67"]);
  });

  it("keeps groceries with a fiscal code in the name", () => {
    expectAll("keep", [
      "Nutella sladoled/KOM/9004375 (Б)", "Rib eye steak/KG/9004639 (E)", "Paprika Mix, süß/0082531 (E)",
    ]);
  });

  it("skips a date on its own", () => {
    expectAll("notProduct", ["12.05.2024 14:30", "01/02/24"]);
  });

  it("skips a date with the month in words", () => {
    expectAll("notProduct", ["27 АПРЕЛЯ 2026 Г. В 13:37", "12 January 2026 14:30", "27 NİSAN 2026"]);
  });

  it("skips a date in the middle of a line", () => {
    expectAll("notProduct", ["Open: 11.04.2026 invoice", "Issued 2026-04-27 by cashier"]);
  });

  it("skips links and e-mail addresses", () => {
    expectAll("notProduct", ["https://example.com", "contact@store.com"]);
  });
});

describe("products", () => {
  it("are kept", () => {
    expectAll("keep", [
      "Apple pie 5,00", "Burger Deluxe 12.99", "Coca Cola 0,5L 2,50", "Bread White 250g", "Хлеб белый 60,00",
      "Latte vanilla 4.50", "Кофе американо 250",
    ]);
  });

  it("are kept when they are a taxi, which only starts like a tax", () => {
    expectAll("keep", ["Taxi service 25,00"]);
  });

  it("are kept when they are cardamom, which only starts like a card", () => {
    expectAll("keep", ["Cardamom 100g 5,50"]);
  });

  it("are kept when they are a service without a charge", () => {
    expectAll("keep", ["Cleaning service 50,00"]);
  });
});

describe("a label or a product with a label's word in it", () => {
  it("tells them apart by what is left without those words", () => {
    for (const label of [
      "TOTAL", "Total: 50.00", "Subtotal", "Card **** 1234", "VISA", "Kusur", "Tax ID 123456789", "Укупан износ",
      "Gotovina", "Merci", "Ticket", "**** 1234",
    ]) expect(isBareLabel(label), label).toBe(true);
    for (const product of [
      "Colgate Total 75ml", "Table salt 1kg", "Greeting card", "Gift card 2000", "SIM kartica", "Supa od mesa",
      "Merci Finest Selection 250g", "Bus ticket", "Карта подарочная", "Hleb beli",
    ]) expect(isBareLabel(product), product).toBe(false);
  });

  it("recognises tax lines", () => {
    for (const line of ["VAT 20%", "Sales tax", "PDV 20% 1.243,86", "НДС 20%", "Порез", "MwSt 19%"]) {
      expect(isTaxLine(line), line).toBe(true);
      expect(classifyLine(line), line).toBe("notProduct");
    }
    for (const line of ["Taxi", "Table salt", "TOTAL", "Card **** 1234", "Hleb"]) {
      expect(isTaxLine(line), line).toBe(false);
    }
  });
});
