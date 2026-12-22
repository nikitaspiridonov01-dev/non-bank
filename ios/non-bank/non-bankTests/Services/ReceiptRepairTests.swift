import XCTest
@testable import non_bank

/// What puts a read right that doesn't add up to its printed total: a line's
/// own quantity, or another read of the same receipt. Bringing back a line
/// that was skipped is in `HybridReceiptParserRepeatedLineTests`.
final class ReceiptRepairTests: XCTestCase {

    private let strawberries = "Jagoda 250g"
    private let coffee = "Kafa tradicionalna Jacobs 200g"

    private func amounts(_ receipt: ParsedReceipt?) -> [Double] { receipt?.items.map(\.lineTotal) ?? [] }

    private func receipt(_ lines: [(String, Double)], total: Double) -> ParsedReceipt {
        ParsedReceipt(
            storeName: nil, date: nil,
            items: lines.map { ReceiptItem(name: $0.0, quantity: nil, price: nil, total: $0.1) },
            totalAmount: total, currency: "RSD")
    }

    /// Products whose names are alike, as many as there are amounts.
    private func numbered(_ totals: [Double], total: Double) -> ParsedReceipt {
        receipt(totals.enumerated().map { ("Product number \($0.offset)", $0.element) }, total: total)
    }

    // MARK: - By the line's own quantity

    /// "329,99  2  659,98" read as two for 329.99: the total is short of
    /// exactly the other pack.
    func testUnitPriceTakenForTheAmountIsPutRight() {
        let fixed = ReceiptRepair.byQuantity(MaxiReceipt.receipt(misread: [strawberries: (2, 329.99, 329.99)]))
        XCTAssertEqual(amounts(fixed), MaxiReceipt.amounts)
        XCTAssertEqual(fixed?.items[25].quantity, 2)
        XCTAssertEqual(fixed?.items[25].price, 329.99)
    }

    /// The same when the model gave no unit prices at all.
    func testAlsoWithoutUnitPrices() {
        let fixed = ReceiptRepair.byQuantity(MaxiReceipt.receipt(misread: [
            strawberries: (2, nil, 329.99), coffee: (2, nil, 919.98),
            "Sargarepa domaca": (0.484, nil, 43.56), "Limun Mayer": (0.142, nil, 22.72),
        ]))
        XCTAssertEqual(amounts(fixed), MaxiReceipt.amounts)
        XCTAssertEqual(fixed?.items[25].price, 329.99)
    }

    func testTwoLinesAtOnce() {
        let fixed = ReceiptRepair.byQuantity(MaxiReceipt.receipt(misread: [
            strawberries: (2, 329.99, 329.99), coffee: (2, 459.99, 459.99),
        ]))
        XCTAssertEqual(amounts(fixed), MaxiReceipt.amounts)
    }

    func testNothingIsChangedUnlessItAddsUpThen() {
        XCTAssertNil(ReceiptRepair.byQuantity(MaxiReceipt.receipt()))
        XCTAssertNil(ReceiptRepair.byQuantity(MaxiReceipt.receipt(misread: [strawberries: (2, 329.99, 329.99)], total: nil)))
        // Something else is wrong as well.
        XCTAssertNil(ReceiptRepair.byQuantity(MaxiReceipt.receipt(misread: [
            strawberries: (2, 329.99, 329.99), "Pomelo komad": (1, 119.99, 119.99),
        ])))
    }

    /// Either line would close the gap: no telling which.
    func testTwoLinesThatWouldEachDoAreLeftAlone() {
        let items = [1, 2].map { ReceiptItem(name: "Item \($0)", quantity: 2, price: 100, total: 100) }
        func read(total: Double) -> ParsedReceipt {
            ParsedReceipt(storeName: nil, date: nil, items: items, totalAmount: total, currency: nil)
        }
        XCTAssertNil(ReceiptRepair.byQuantity(read(total: 300)))
        XCTAssertEqual(amounts(ReceiptRepair.byQuantity(read(total: 400))), [200, 200])
    }

    // MARK: - From another read

    /// Each read has one amount wrong, not the same one: neither adds up,
    /// and each can be put right from the other.
    func testWrongAmountIsPutRightFromAReadThatIsOffElsewhere() {
        let first = MaxiReceipt.receipt(misread: [strawberries: (1, 329.99, 329.99)])
        let second = MaxiReceipt.receipt(misread: [coffee: (1, 459.99, 459.99)])
        let fixed = ReceiptRepair.fromAnotherRead(first, second)
        XCTAssertEqual(amounts(fixed), MaxiReceipt.amounts)
        XCTAssertEqual(fixed?.items[25].quantity, 2)
        XCTAssertEqual(amounts(ReceiptRepair.fromAnotherRead(second, first)), MaxiReceipt.amounts)
    }

    /// The other model writes the name its own way: the line is the one in
    /// the same place, and keeps the name of the read that is put right.
    func testLineWithAnotherNameIsFoundByItsPlace() {
        let fixed = ReceiptRepair.fromAnotherRead(
            receipt([("Mleko", 149.99), ("HLEB BELI", 98.99), ("Jogurt", 179.99)], total: 419.97),
            receipt([("Mleko", 149.99), ("Vekna 500 g", 89.99), ("Jogurt", 197.99)], total: 419.97))
        XCTAssertEqual(fixed?.items.map(\.name), ["Mleko", "HLEB BELI", "Jogurt"])
        XCTAssertEqual(amounts(fixed), [149.99, 89.99, 179.99])
    }

    /// The skipped line is almost, not quite, one that is in the list: it
    /// comes with its own amount, or the receipt still wouldn't add up.
    func testSkippedLineKeepsItsOwnAmount() {
        let fixed = ReceiptRepair.fromAnotherRead(
            receipt([("Orbit gum", 80.1), ("Mleko 1L", 149.99)], total: 310.79),
            receipt([("ORBIT GUM", 80.1), ("ORBIT GUM", 80.7), ("Mleko 1L", 149.99)], total: 310.79))
        XCTAssertEqual(fixed?.items.map(\.name), ["Orbit gum", "Orbit gum", "Mleko 1L"])
        XCTAssertEqual(amounts(fixed), [80.1, 80.7, 149.99])
    }

    func testUpToThreeLinesAreCorrected() {
        XCTAssertEqual(
            amounts(ReceiptRepair.fromAnotherRead(
                numbered([100, 201, 303, 405, 500], total: 1500), numbered([100, 200, 300, 400, 999], total: 1500))),
            [100, 200, 300, 400, 500])
        XCTAssertNil(ReceiptRepair.fromAnotherRead(
            numbered([101, 203, 307, 415, 500], total: 1500), numbered([100, 200, 300, 400, 999], total: 1500)))
    }

    func testTwoCorrectionsThatWouldEachDoAreLeftAlone() {
        XCTAssertNil(ReceiptRepair.fromAnotherRead(
            numbered([110, 220, 10], total: 330), numbered([100, 210, 25], total: 330)))
    }
}
