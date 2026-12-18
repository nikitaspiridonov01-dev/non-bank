import XCTest
import UIKit
@testable import non_bank

/// A 35-line dm receipt with the same 22.50 paper bag on line 1 and on
/// line 8 (plus two adjacent pairs: ratatouille and chewing gum), 10 071.00
/// in all. Scanned from the photo library, the app showed 34 lines — the
/// second bag gone — and no warning. Replayed against the live backend:
///
/// - the first model reads all 35 lines of one JPEG encoding of the photo
///   and skips the second bag on another;
/// - the second model, asked because the first didn't add up, has both
///   bags but lists a chewing gum three times instead of two, so it
///   doesn't add up either and couldn't replace the first;
/// - 22.50 off 10 071.00 is inside the 1 % that still counts as a
///   confident read, and the review screen showed its warning only for
///   unconfident ones (`ReceiptReviewWarningTests`).
///
/// The skipped line is now put back from the other read (`repaired`).
final class HybridReceiptParserRepeatedLineTests: XCTestCase {

    /// The model's items, as the live backend returned them for the
    /// receipt (one product renamed): names without the "(Б)" tax mark,
    /// no quantity, no unit price, only the line total.
    private let lines: [(String, Double)] = [
        ("dm pap. kesa recik.1kom/KOM", 22.5),
        ("dmBio nap./soje Natur 1l/KOM", 134.1),
        ("NIVEA GEL/BRIJ 200ML/KOM", 535.5),
        ("DROZLI KOMBUHA KLASIK 330ml/KOM", 242.1),
        ("Clin Peony sred.za staklo 500m/KOM", 202.5),
        ("ARIEL MOUNTAIN SPRING kap.70/1/KOM", 1844.1),
        ("LISTERINE C.S.G.tec.za.u.500ml/KOM", 760.5),
        ("dm pap. kesa recik.1kom/KOM", 22.5),
        ("TDO IKIGAI omek. za ves 760ml/KOM", 265.5),
        ("UNTOUCHED 0.min.v.sa a.l/dJ500ml/KOM", 166.5),
        ("UNTOUCHED 0.m.v.sa a.l/dJ500ml/KOM", 166.5),
        ("Rosa prir.miner.voda gaz.500ml/KOM", 54),
        ("L'OREAL MEN EXP.tg HydraH300ml/KOM", 391.5),
        ("Johnson's bedtime ulje 300ml/KOM", 566.1),
        ("ost.SHOT MANGO,?Ili i kur.60ml/KOM", 242.1),
        ("Dove refresh.care t sapun500ml/KOM", 332.1),
        ("dmBio leblebija 350g/KOM", 134.1),
        ("Sredstvo za negu 100ml/KOM", 1259.1),
        ("dmBio ratatuja 380g/KOM", 269.1),
        ("dmBio ratatuja 380g/KOM", 269.1),
        ("FINO green life sundjer 2kom/KOM", 76.5),
        ("Balea higl.gel/ruke 50ml/KOM", 89.1),
        ("Balea deo kris. ant. 100g/KOM", 251.1),
        ("DEZINFEK dez.povrsina/koze 50/KOM", 170.1),
        ("Profissimo kese za sme?e 75kom/KOM", 121.5),
        ("Sportness en.?tangl. 45g/KOM", 143.1),
        ("Orbit WHITE SPEARMINT 14g/KOM", 80.1),
        ("Orbit WHITE SPEARMINT 14g/KOM", 80.1),
        ("Cotonove stapici 200 kom/KOM", 157.5),
        ("Barebells protein 55g/KOM", 314.1),
        ("AREON JELKICA VANILLA/KOM", 125.1),
        ("FINO KESE ZA PEC.5KO/KOM", 89.1),
        ("ORBIT BUBBLE 14G/KOM", 67.5),
        ("dmBio bela ?ok./b. 100g/KOM", 341.1),
        ("Ukrana kesa velika Prazni.1/1/KOM", 85.5),
    ]
    private let printedTotal = 10071.0

    private var names: [String] { lines.map(\.0) }

    /// The first model's read when it skips the second bag (line 8).
    private var withoutSecondBag: [(String, Double)] {
        var short = lines
        short.remove(at: 7)
        return short
    }

    /// The second model's read of the same photo, as the live backend
    /// returned it: both bags, but the chewing gum three times (lines
    /// 27–29) — 80.10 over the total.
    private let secondModelLines: [(String, Double)] = [
        ("dm papir. kesa recik.1kom", 22.5),
        ("dmBio nap.soje Natur 1l/KOM", 134.1),
        ("NIVEA GEL/BRIJ 200ML/KOM", 535.5),
        ("DROZLI KOMBUHA KLAISK 330ml/KOM", 242.1),
        ("Clin Peony sred.za staklo 500ml/KOM", 202.5),
        ("ARIEL MOUNTAIN SPRING kap.70/1L/KOM", 1844.1),
        ("LISTERINE C.S.G.tec.za u.500ml/KOM", 760.5),
        ("dm pap. kesa recik.1kom/KOM", 22.5),
        ("TDO IKIGAI omek. za ves 760ml/KOM", 265.5),
        ("UNTOUCHED 0.min.v.sa a.g.500ml/KOM", 166.5),
        ("UNTOUCHED 0.m.v.sa a.l/dj500ml/KOM", 166.5),
        ("Rosa priminer.voda gaz.500ml/KOM", 54),
        ("L'OREAL MEN EXP.tg HydraH300ml/KOM", 391.5),
        ("Johnson's bedtime ulje 300ml/KOM", 566.1),
        ("ost.SHOT mango,?ili i kur.60ml/KOM", 242.1),
        ("Dove refresh.care t sapun500ml/KOM", 332.1),
        ("dmBio leblebija 350g/KOM", 134.1),
        ("Sredstvo za negu 100ml/KOM", 1259.1),
        ("dmBio ratatuja 380g/KOM", 269.1),
        ("dmBio ratatuja 380g/KOM", 269.1),
        ("FINO green life sundjer 2kom/KOM", 76.5),
        ("Balea hig.gel/ruke 50ml/KOM", 89.1),
        ("Balea deo kris.ant. 100g/KOM", 251.1),
        ("DEZINFIK dez.povrsina/koze 50/KOM", 170.1),
        ("Profissimo kese za sme?e 75kom/KOM", 121.5),
        ("Sportness en.?tangl. 45g/KOM", 143.1),
        ("Orbit WHITE SPEARMINT 14g/KOM", 80.1),
        ("Orbit WHITE SPEARMINT 14g/KOM", 80.1),
        ("Orbit WHITE SPEARMINT 14g/KOM", 80.1),
        ("Cotonove stapici 200 kom/KOM", 157.5),
        ("Barebell's protein 55g/KOM", 314.1),
        ("AREON JELKICA VANILLA", 125.1),
        ("FINO KESE ZA PEC.5KO/KOM", 89.1),
        ("ORBIT BUBBLE 14g/KOM", 67.5),
        ("dmBio bela ?ok./b. 100g/KOM", 341.1),
        ("Ukrasna kesa velika Prazni.1/1/KOM", 85.5),
    ]

    private func items(_ lines: [(String, Double)]) -> [ReceiptItem] {
        lines.map { ReceiptItem(name: $0.0, quantity: nil, price: nil, total: $0.1) }
    }

    private func receipt(_ lines: [(String, Double)], total: Double?) -> ParsedReceipt {
        ParsedReceipt(storeName: "dm", date: nil, items: items(lines), totalAmount: total, currency: "RSD")
    }

    private func read(_ lines: [(String, Double)], total: Double?, provider: String = "gemini") -> HybridReceiptParser.Result {
        HybridReceiptParser.Result(
            parsedReceipt: receipt(lines, total: total),
            confidence: .medium, totalsMatch: false,
            source: .cloud(provider: provider), attemptedProvidersCount: 1
        )
    }

    private func sum(_ result: HybridReceiptParser.Result?) -> Double {
        result?.parsedReceipt.items.reduce(0) { $0 + $1.lineTotal } ?? 0
    }

    private func response(provider: String, lines: [(String, Double)], total: Double) throws -> Data {
        let items: [[String: Any]] = lines.map {
            ["name": $0.0, "quantity": NSNull(), "price": NSNull(), "total": $0.1]
        }
        let body: [String: Any] = [
            "receipt": [
                "storeName": "dm drogerie markt doo Beograd",
                "date": "2026-12-15",
                "currency": "RSD",
                "totalAmount": total,
                "suggestedCategory": NSNull(),
                "language": "sr",
                "items": items,
            ] as [String: Any],
            "provider": provider,
            "pool_remaining": 2693,
            "pool_low": false,
            "attempted_providers_count": 1,
        ]
        return try JSONSerialization.data(withJSONObject: body)
    }

    /// A 3:4 camera photo with nothing on it: nothing to turn, tile or
    /// frame, so the parse is the whole-image read and, if that doesn't
    /// add up, the second model's.
    private func parse(_ responses: [Data]) async throws -> (result: HybridReceiptParser.Result, requests: [String]) {
        StubBackend.reset(responses)
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubBackend.self]
        let parser = HybridReceiptParser(
            cloud: CloudReceiptParser(session: URLSession(configuration: configuration), deviceID: "test-device")
        )
        let config = HybridReceiptParser.CloudParseConfig(
            backendURL: URL(string: "https://backend.test")!, categories: [], localeIdentifier: "sr_RS"
        )
        let size = CGSize(width: 1920, height: 2560)
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        format.opaque = true
        let photo = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
        let result = try await parser.parse(image: photo, cloudConfig: config)
        return (result, StubBackend.requests())
    }

    // MARK: - A read that has every line is kept as it came

    /// Every line through the cleaning passes: classification, the
    /// non-product decision, discount signs, the over-total prune.
    func testPostProcessKeepsEveryLine() {
        let cleaned = HybridReceiptParser.postProcess(receipt(lines, total: printedTotal))
        XCTAssertEqual(cleaned.items.map(\.name), names)
        XCTAssertEqual(cleaned.items.reduce(0) { $0 + $1.lineTotal }, printedTotal, accuracy: 0.001)
    }

    /// The whole one-photo path, against the backend's exact answer.
    func testWholePhotoReadKeepsEveryLine() async throws {
        let (result, requests) = try await parse([try response(provider: "gemini", lines: lines, total: printedTotal)])
        XCTAssertEqual(result.parsedReceipt.items.map(\.name), names)
        XCTAssertEqual(result.parsedReceipt.totalAmount ?? 0, printedTotal, accuracy: 0.001)
        XCTAssertEqual(requests.count, 1)
    }

    // MARK: - The skipped bag is put back from the other read

    /// What the phone got: the first model's 34 lines, then the second
    /// model's 36. Neither adds up; together they do.
    func testSkippedRepeatIsPutBackFromTheSecondModelsRead() async throws {
        let (result, requests) = try await parse([
            try response(provider: "gemini", lines: withoutSecondBag, total: printedTotal),
            try response(provider: "mistral", lines: secondModelLines, total: printedTotal),
        ])
        // The first model's lines, in its own spelling, with the bag back
        // on line 8 — and not the second model's third chewing gum.
        XCTAssertEqual(result.parsedReceipt.items.map(\.name), names)
        XCTAssertEqual(sum(result), printedTotal, accuracy: 0.001)
        XCTAssertEqual(result.parsedReceipt.totalAmount ?? 0, printedTotal, accuracy: 0.001)
        XCTAssertTrue(result.totalsMatch)
        XCTAssertEqual(result.confidence, .high)
        XCTAssertEqual(result.source, .cloud(provider: "gemini"))
        XCTAssertEqual(result.reconciliationPasses, 2)
        XCTAssertEqual(requests.count, 2)
        // The bag put back is a line of its own, not the first bag twice.
        let bags = result.parsedReceipt.items.filter { $0.name == "dm pap. kesa recik.1kom/KOM" }
        XCTAssertEqual(bags.count, 2)
        XCTAssertNotEqual(bags.first?.id, bags.last?.id)
        XCTAssertNotEqual(bags.first?.syncID, bags.last?.syncID)
    }

    /// The other read is the receipt in bands, where a slice paired names
    /// with their neighbours' prices and repeated its last line: only the
    /// line that makes the first read add up is taken from it.
    func testSkippedRepeatIsPutBackFromAReadThatIsOffElsewhere() {
        var bands = lines
        bands[24].1 = 170.1   // the line above's price
        bands[25].1 = 121.5
        bands[26].1 = 143.1
        bands.append(bands[34])
        let fixed = HybridReceiptParser.repaired(
            read(withoutSecondBag, total: printedTotal), withLinesFrom: receipt(bands, total: printedTotal))
        XCTAssertEqual(fixed?.parsedReceipt.items.map(\.name), names)
        XCTAssertEqual(sum(fixed), printedTotal, accuracy: 0.001)
    }

    /// A skipped line that isn't a repeat comes in the other read's words,
    /// after the line it follows there — or first, when it is the first.
    func testSkippedLineGoesWhereTheOtherReadHasIt() {
        let full = [("Mleko 1L", 149.99), ("Hleb beli", 89.99), ("Jogurt 1kg", 179.99)]
        let middle = HybridReceiptParser.repaired(
            read([full[0], full[2]], total: 419.97), withLinesFrom: receipt(full, total: 419.97))
        XCTAssertEqual(middle?.parsedReceipt.items.map(\.name), ["Mleko 1L", "Hleb beli", "Jogurt 1kg"])
        let first = HybridReceiptParser.repaired(
            read([full[1], full[2]], total: 419.97), withLinesFrom: receipt(full, total: nil))
        XCTAssertEqual(first?.parsedReceipt.items.map(\.name), ["Mleko 1L", "Hleb beli", "Jogurt 1kg"])
        let last = HybridReceiptParser.repaired(
            read([full[0], full[1]], total: 419.97), withLinesFrom: receipt(full, total: 419.97))
        XCTAssertEqual(last?.parsedReceipt.items.map(\.name), ["Mleko 1L", "Hleb beli", "Jogurt 1kg"])
    }

    /// A discount both lists need: the gap is negative, and so is the line.
    func testSkippedDiscountIsPutBack() {
        let fixed = HybridReceiptParser.repaired(
            read([("Mleko 1L", 149.99), ("Jogurt 1kg", 179.99)], total: 299.98),
            withLinesFrom: receipt([("Mleko 1L", 149.99), ("Popust", -30), ("Jogurt 1kg", 179.99), ("Kesa", 5)], total: 299.98))
        XCTAssertEqual(fixed?.parsedReceipt.items.map(\.name), ["Mleko 1L", "Popust", "Jogurt 1kg"])
    }

    // MARK: - What is left for the warning

    func testNothingIsPutBackWhenItWouldNotAddUp() {
        let short = read([("Mleko 1L", 149.99), ("Jogurt 1kg", 179.99)], total: 419.97)
        // The other read's extra line doesn't close the gap.
        XCTAssertNil(HybridReceiptParser.repaired(
            short, withLinesFrom: receipt([("Mleko 1L", 149.99), ("Hleb beli", 99.99), ("Jogurt 1kg", 179.99)], total: 419.97)))
        // It read another total.
        XCTAssertNil(HybridReceiptParser.repaired(
            short, withLinesFrom: receipt([("Mleko 1L", 149.99), ("Hleb beli", 89.99), ("Jogurt 1kg", 179.99)], total: 429.97)))
        // It has nothing more.
        XCTAssertNil(HybridReceiptParser.repaired(
            short, withLinesFrom: receipt([("Mleko 1L", 149.99), ("Jogurt 1kg", 179.99)], total: 419.97)))
        // A read that adds up, or has no total, needs nothing.
        XCTAssertNil(HybridReceiptParser.repaired(
            read([("Mleko 1L", 149.99)], total: 149.99), withLinesFrom: receipt([("Mleko 1L", 149.99), ("Hleb", 10)], total: 149.99)))
        XCTAssertNil(HybridReceiptParser.repaired(
            read([("Mleko 1L", 149.99)], total: nil), withLinesFrom: receipt([("Mleko 1L", 149.99), ("Hleb", 10)], total: 159.99)))
    }

    /// The line the other read has "extra" is this read's own line with
    /// another price: one of the two misread a digit, nothing was skipped.
    func testALineReadWithAnotherPriceIsNotASkippedLine() {
        XCTAssertNil(HybridReceiptParser.repaired(
            read([("Mleko 1L", 149.99), ("Jogurt 1kg", 119.99)], total: 329.98),
            withLinesFrom: receipt([("Mleko 1L", 149.99), ("Jogurt 1kg", 60), ("Jogurt 1kg", 179.99)], total: 329.98)))
    }

    /// Two different lines would each close the gap: no telling which.
    /// Two identical ones are the same answer.
    func testAnAmbiguousFitIsLeftAlone() {
        let short = read([("Mleko 1L", 149.99)], total: 179.99)
        XCTAssertNil(HybridReceiptParser.repaired(
            short, withLinesFrom: receipt([("Mleko 1L", 149.99), ("Hleb beli", 30), ("Kifla", 30)], total: 179.99)))
        let gum = HybridReceiptParser.repaired(
            read([("Orbit WHITE SPEARMINT 14g/KOM", 80.1)], total: 160.2),
            withLinesFrom: receipt(Array(repeating: ("Orbit WHITE SPEARMINT 14g/KOM", 80.1), count: 3), total: 160.2))
        XCTAssertEqual(gum?.parsedReceipt.items.count, 2)
    }
}
