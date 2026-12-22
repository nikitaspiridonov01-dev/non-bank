import XCTest
import UIKit
@testable import non_bank

/// One receipt on several photos: each is read on its own, and the photos
/// are read again by another model when together they miss the printed total.
/// The whole path against a stubbed backend.
final class HybridReceiptParserSeveralPhotosTests: XCTestCase {

    /// Plain white: nothing to turn or frame. 600 × 800, or a strip long
    /// enough to be read in bands.
    private func photo(height: CGFloat = 800) -> UIImage {
        let size = CGSize(width: 600, height: height)
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
    }

    private func response(_ provider: String, _ items: [ReceiptItem], total: Double? = nil) throws -> Data {
        func json(_ value: Double?) -> Any { value.map { $0 as Any } ?? NSNull() }
        let lines: [[String: Any]] = items.map {
            ["name": $0.name, "quantity": json($0.quantity), "price": json($0.price), "total": json($0.total)]
        }
        let receipt: [String: Any] = ["storeName": "Maxi", "items": lines, "totalAmount": json(total), "currency": "RSD"]
        let body: [String: Any] = [
            "receipt": receipt, "provider": provider, "pool_remaining": 500, "pool_low": false,
            "attempted_providers_count": 1,
        ]
        return try JSONSerialization.data(withJSONObject: body)
    }

    private func top(_ provider: String = "gemini") throws -> Data {
        try response(provider, MaxiReceipt.items(MaxiReceipt.top))
    }

    private func bottom(
        _ provider: String, misread: [String: MaxiReceipt.Misread] = [:], total: Double = MaxiReceipt.printedTotal
    ) throws -> Data {
        try response(provider, MaxiReceipt.items(MaxiReceipt.bottom, misread: misread), total: total)
    }

    /// No answer: the backend had no model free.
    private let failure = Data()

    /// Two for 329.99, and nothing on the line that tells.
    private let strawberries: [String: MaxiReceipt.Misread] = ["Jagoda 250g": (nil, nil, 329.99)]

    private func parse(
        _ responses: [Data], photos: [UIImage]? = nil
    ) async throws -> (result: HybridReceiptParser.Result, requests: [String]) {
        StubBackend.reset(responses)
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubBackend.self]
        let parser = HybridReceiptParser(
            cloud: CloudReceiptParser(session: URLSession(configuration: configuration), deviceID: "test-device")
        )
        let config = HybridReceiptParser.CloudParseConfig(
            backendURL: URL(string: "https://backend.test")!, categories: [], localeIdentifier: "ru_RS"
        )
        let result = try await parser.parse(images: photos ?? [photo(), photo()], cloudConfig: config)
        return (result, StubBackend.requests())
    }

    private func amounts(_ result: HybridReceiptParser.Result) -> [Double] {
        result.parsedReceipt.items.map(\.lineTotal)
    }

    private func excludes(_ provider: String, _ request: String) -> Bool {
        request.contains("name=\"exclude_provider\"\r\n\r\n\(provider)\r\n")
    }

    func testPhotosThatAddUpAreReadOnce() async throws {
        let (result, requests) = try await parse([try top(), try bottom("gemini")])
        XCTAssertEqual(amounts(result), MaxiReceipt.amounts)
        XCTAssertEqual(result.parsedReceipt.totalAmount ?? 0, MaxiReceipt.printedTotal, accuracy: 0.001)
        XCTAssertTrue(result.totalsMatch)
        XCTAssertEqual(result.reconciliationPasses, 1)
        XCTAssertEqual(requests.count, 2)
    }

    /// The line says two at 329.99 each: no need to ask again.
    func testQuantityOnTheLineIsEnough() async throws {
        let (result, requests) = try await parse([
            try top(), try bottom("gemini", misread: ["Jagoda 250g": (2, 329.99, 329.99)]),
        ])
        XCTAssertEqual(amounts(result), MaxiReceipt.amounts)
        XCTAssertEqual(result.confidence, .high)
        XCTAssertEqual(requests.count, 2)
    }

    /// The report: one amount wrong, "Prices don't add up". The photo with
    /// a line of the missing amount is read again, by another model.
    func testPhotoWithTheDoubtfulLineIsReadAgain() async throws {
        let (result, requests) = try await parse([
            try top(), try bottom("gemini", misread: strawberries), try bottom("mistral"),
        ])
        XCTAssertEqual(amounts(result), MaxiReceipt.amounts)
        XCTAssertTrue(result.totalsMatch)
        XCTAssertEqual(result.confidence, .high)
        XCTAssertEqual(result.reconciliationPasses, 2)
        XCTAssertEqual(requests.count, 3)
        XCTAssertFalse(requests[1].contains("name=\"exclude_provider\""))
        XCTAssertTrue(excludes("gemini", requests[2]))
    }

    /// The other model has another line wrong: put together, they add up.
    func testAmountIsPutRightWhenTheOtherReadIsOffElsewhere() async throws {
        let (result, requests) = try await parse([
            try top(), try bottom("gemini", misread: strawberries),
            try bottom("mistral", misread: ["Kafa tradicionalna Jacobs 200g": (1, 459.99, 459.99)]),
        ])
        XCTAssertEqual(amounts(result), MaxiReceipt.amounts)
        XCTAssertEqual(result.reconciliationPasses, 2)
        XCTAssertEqual(requests.count, 3)
    }

    /// A line wrong on each photo: neither new read is enough alone.
    func testBothPhotosAreReadAgainWhenOneIsNotEnough() async throws {
        let broccoli: [String: MaxiReceipt.Misread] = ["Brokoli cvet 400g": (1, 339.99, 339.99)]
        let (result, requests) = try await parse([
            try response("gemini", MaxiReceipt.items(MaxiReceipt.top, misread: broccoli)),
            try bottom("gemini", misread: strawberries), try top("mistral"), try bottom("mistral"),
        ])
        XCTAssertEqual(amounts(result), MaxiReceipt.amounts)
        XCTAssertEqual(requests.count, 4)
    }

    func testMisreadTotalIsCorrected() async throws {
        let (result, _) = try await parse([
            try top(), try bottom("gemini", total: 6925.99), try top("mistral"), try bottom("mistral"),
        ])
        XCTAssertEqual(amounts(result), MaxiReceipt.amounts)
        XCTAssertEqual(result.parsedReceipt.totalAmount ?? 0, MaxiReceipt.printedTotal, accuracy: 0.001)
        XCTAssertTrue(result.totalsMatch)
    }

    /// Nothing settles it: the first read stands, and the review screen says
    /// that it doesn't add up.
    func testFirstReadStandsWhenNothingAddsUp() async throws {
        var wrong = strawberries
        wrong["Pomelo komad"] = (1, 119.99, 119.99)
        let (result, requests) = try await parse([
            try top(), try bottom("gemini", misread: wrong), try top("mistral"), try bottom("mistral", misread: wrong),
        ])
        XCTAssertEqual(amounts(result).reduce(0, +), MaxiReceipt.printedTotal - 389.99, accuracy: 0.001)
        XCTAssertFalse(result.totalsMatch)
        XCTAssertEqual(result.confidence, .medium)
        XCTAssertEqual(result.provider, "gemini")
        XCTAssertEqual(result.reconciliationPasses, 2)
        XCTAssertEqual(requests.count, 4)
    }

    /// One photo got no answer while the other did: it is asked for once
    /// more before the local OCR's read of it is taken.
    func testPhotoWithoutAnAnswerIsTriedOnceMore() async throws {
        let (result, requests) = try await parse([failure, try bottom("gemini"), try top()])
        XCTAssertEqual(amounts(result), MaxiReceipt.amounts)
        XCTAssertEqual(result.reconciliationPasses, 1)
        XCTAssertEqual(requests.count, 3)
    }

    /// Offline or no model free at all: no second round of waiting.
    func testNothingIsTriedAgainWhenNoPhotoGotAnAnswer() async throws {
        let (result, requests) = try await parse([])
        XCTAssertTrue(result.parsedReceipt.items.isEmpty)
        XCTAssertEqual(result.source, .ocrFallback)
        XCTAssertEqual(result.cloudFallbackReason, .providersUnavailable)
        XCTAssertEqual(requests.count, 2)
    }

    /// A tall photo of several is read in bands, once: only together do the
    /// photos have to add up, so its own items missing the total says nothing.
    func testTallPhotoIsReadInBandsOnce() async throws {
        let strip = photo(height: 2400)
        let count = try XCTUnwrap(ImagePreprocessing.tallReceiptBands(strip)?.count)
        let lines = MaxiReceipt.items(MaxiReceipt.top)
        // Each band ends with the line the next one starts with.
        let bands = try (0..<count).map { band -> Data in
            let from = lines.count * band / count, to = lines.count * (band + 1) / count
            return try response("gemini", Array(lines[from..<min(to + 1, lines.count)]))
        }
        let (result, requests) = try await parse(bands + [try bottom("gemini")], photos: [strip, photo()])
        XCTAssertEqual(amounts(result), MaxiReceipt.amounts)
        XCTAssertEqual(result.layout, .tiled)
        XCTAssertEqual(requests.count, count + 1)
    }

    func testOnePhotoIsAWholeReceipt() async throws {
        let lines = MaxiReceipt.items(MaxiReceipt.top + MaxiReceipt.bottom)
        let short = lines.filter { $0.name != "Pomelo komad" }
        let (result, requests) = try await parse([
            try response("gemini", short, total: MaxiReceipt.printedTotal),
            try response("mistral", lines, total: MaxiReceipt.printedTotal),
        ], photos: [photo()])
        XCTAssertEqual(amounts(result), MaxiReceipt.amounts)
        XCTAssertEqual(requests.count, 2)
        XCTAssertTrue(excludes("gemini", requests[1]))
    }
}
