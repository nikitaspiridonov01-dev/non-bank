import Foundation
@testable import non_bank

/// A real 28-line Maxi receipt, 6 952.99 RSD, photographed in two parts that
/// share no line. Every line of it is printed as "unit price, quantity,
/// amount". Scanned on one phone it came out right; on another four times in
/// a row it didn't: 329.99, the unit price, was read for the two packs of
/// strawberries, and the app could only say "Prices don't add up".
enum MaxiReceipt {
    typealias Line = (name: String, quantity: Double, price: Double, total: Double)

    static let top: [Line] = [
        ("Kornisoni baby extra 680g", 1, 447.99, 447.99),
        ("Bela kesa treger.Maxi 2025", 4, 19.99, 79.96),
        ("Salsa guacamole WM 300g", 1, 250.99, 250.99),
        ("Voda gazirana Rosa 0,5L PCT", 1, 48, 48),
        ("Gustin Dr.Oetker 200g", 1, 217.99, 217.99),
        ("Brokoli cvet 400g", 1, 389.99, 389.99),
        ("Grasak ster.mlad Bonduelle400g", 1, 199.99, 199.99),
        ("Sargarepa snack 500g", 1, 299.99, 299.99),
        ("Nutrino lab Strong Cnergy 180g", 1, 189.99, 189.99),
        ("Nutrino lab Matcha Cnergy180g", 1, 189.99, 189.99),
        ("Sladoled Quattro Winter 800ml", 1, 389.99, 389.99),
        ("Protein sejk vanila Imlek 0.3l", 1, 154.99, 154.99),
        ("Slag krem Montare Vegan 500ml", 1, 381.99, 381.99),
        ("Ulje kokos hl.cedj.Lucar150g", 1, 379.99, 379.99),
    ]

    static let bottom: [Line] = [
        ("Napitak soja vanila protein 1l", 1, 418.99, 418.99),
        ("Sargarepa domaca", 0.484, 89.99, 43.56),
        ("Zel.kesa-voce,povr. rucka Maxi", 1, 1, 1),
        ("Limun Mayer", 0.142, 159.99, 22.72),
        ("Kafa tradicionalna Jacobs 200g", 2, 459.99, 919.98),
        ("Krompir crveni Cherie 1kg", 1, 269.99, 269.99),
        ("Pomelo komad", 1, 179.99, 179.99),
        ("Majonez Thomy Delight 220g", 1, 240.99, 240.99),
        ("Doritos Sweet Chilli 90g", 1, 99.99, 99.99),
        ("Puding cok. Protein Imlek 200g", 1, 144.99, 144.99),
        ("Jogurt Grekos 150g", 1, 59.99, 59.99),
        ("Jagoda 250g", 2, 329.99, 659.98),
        ("Cips domac.kajmak Chipsy 145g", 1, 193.99, 193.99),
        ("Zvaka Orbit Blueb.pellets 14g", 1, 74.99, 74.99),
    ]

    static let printedTotal = 6952.99

    /// The numbers a model gave a line instead of the printed ones; nil: it
    /// left that one out.
    typealias Misread = (quantity: Double?, price: Double?, total: Double)

    static func items(_ lines: [Line], misread: [String: Misread] = [:]) -> [ReceiptItem] {
        lines.map { line in
            let numbers: Misread = misread[line.name] ?? (line.quantity, line.price, line.total)
            return ReceiptItem(name: line.name, quantity: numbers.quantity, price: numbers.price, total: numbers.total)
        }
    }

    static func receipt(misread: [String: Misread] = [:], total: Double? = printedTotal) -> ParsedReceipt {
        ParsedReceipt(
            storeName: "Maxi", date: nil, items: items(top + bottom, misread: misread),
            totalAmount: total, currency: "RSD")
    }

    /// Every amount as printed.
    static let amounts = (top + bottom).map(\.total)
}
