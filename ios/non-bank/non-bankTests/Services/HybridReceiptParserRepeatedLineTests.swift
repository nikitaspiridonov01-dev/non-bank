import XCTest
import UIKit
@testable import non_bank

/// A 35-line dm receipt with the same 22.50 paper bag on line 1 and on
/// line 8 (plus two adjacent pairs: ratatouille and chewing gum). The
/// backend's model reads every line, both bags included, and they add up
/// to the printed 10 071.00 (checked against the live parse) — yet the
/// app showed the second bag missing, with no "Prices don't add up". These
/// pin down that the app keeps a correct read as it came.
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

    /// Every line through the cleaning passes: classification, the
    /// non-product decision, discount signs, the over-total prune.
    func testPostProcessKeepsEveryLine() {
        let parsed = ParsedReceipt(
            storeName: "dm drogerie markt doo Beograd", date: "2026-12-15",
            items: lines.map { ReceiptItem(name: $0.0, quantity: nil, price: nil, total: $0.1) },
            totalAmount: printedTotal, currency: "RSD"
        )
        let cleaned = HybridReceiptParser.postProcess(parsed)
        XCTAssertEqual(cleaned.items.map(\.name), names)
        XCTAssertEqual(cleaned.items.reduce(0) { $0 + $1.lineTotal }, printedTotal, accuracy: 0.001)
        for line in lines {
            print("[repeated-line] \(ReceiptLineFilter.classify(line.0)) \(line.0)")
        }
    }

    /// The whole one-photo path, against the backend's exact answer.
    func testWholePhotoReadKeepsEveryLine() async throws {
        let items: [[String: Any]] = lines.map {
            ["name": $0.0, "quantity": NSNull(), "price": NSNull(), "total": $0.1]
        }
        let body: [String: Any] = [
            "receipt": [
                "storeName": "dm drogerie markt doo Beograd",
                "date": "2026-12-15",
                "currency": "RSD",
                "totalAmount": printedTotal,
                "suggestedCategory": NSNull(),
                "language": "sr",
                "items": items,
            ] as [String: Any],
            "provider": "gemini",
            "pool_remaining": 2693,
            "pool_low": false,
            "attempted_providers_count": 1,
        ]
        StubBackend.reset([try JSONSerialization.data(withJSONObject: body)])
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubBackend.self]
        let parser = HybridReceiptParser(
            cloud: CloudReceiptParser(session: URLSession(configuration: configuration), deviceID: "test-device")
        )
        let config = HybridReceiptParser.CloudParseConfig(
            backendURL: URL(string: "https://backend.test")!, categories: [], localeIdentifier: "sr_RS"
        )
        // A 4:3 camera photo, the shape the receipt was shot in.
        let size = CGSize(width: 1920, height: 2560)
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        format.opaque = true
        let photo = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
        let result = try await parser.parse(image: photo, cloudConfig: config)
        print("[repeated-line] items=\(result.parsedReceipt.items.count) total=\(result.parsedReceipt.totalAmount ?? -1) requests=\(StubBackend.requests().count) layout=\(result.layout) passes=\(result.reconciliationPasses)")
        XCTAssertEqual(result.parsedReceipt.items.map(\.name), names)
        XCTAssertEqual(result.parsedReceipt.totalAmount ?? 0, printedTotal, accuracy: 0.001)
        XCTAssertEqual(StubBackend.requests().count, 1)
    }
}
