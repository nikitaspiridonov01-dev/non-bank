import XCTest
@testable import non_bank

/// When the receipt review screen warns. A 35-line receipt read as 34
/// lines — 22.50 short of its printed 10 071.00 — showed no warning: the
/// gap is inside the 1 % that still counts as a confident read, and the
/// warning was shown only for unconfident ones.
@MainActor
final class ReceiptReviewWarningTests: XCTestCase {

    func testItemsOffThePrintedTotalAreFlaggedWhateverTheConfidence() {
        for confidence in [HybridReceiptParser.Confidence.high, .medium, .low] {
            XCTAssertEqual(
                ReceiptReviewView.warning(confidence: confidence, itemsTotal: 10048.50, grandTotal: 10071),
                .pricesDontAddUp)
        }
        // Above the total as well as below it, down to a single decimal.
        XCTAssertEqual(ReceiptReviewView.warning(confidence: .high, itemsTotal: 419.98, grandTotal: 419.90), .pricesDontAddUp)
    }

    func testAReceiptThatAddsUpIsNotFlagged() {
        XCTAssertNil(ReceiptReviewView.warning(confidence: .high, itemsTotal: 10071, grandTotal: 10071))
        // A cent or two of rounding is not a misread.
        XCTAssertNil(ReceiptReviewView.warning(confidence: .high, itemsTotal: 10071.03, grandTotal: 10071))
        // No printed total to compare with.
        XCTAssertNil(ReceiptReviewView.warning(confidence: .high, itemsTotal: 10048.50, grandTotal: nil))
        XCTAssertNil(ReceiptReviewView.warning(confidence: .high, itemsTotal: 10048.50, grandTotal: 0))
    }

    func testAnUnsureReadAsksToDoubleCheck() {
        XCTAssertEqual(ReceiptReviewView.warning(confidence: .low, itemsTotal: 500, grandTotal: nil), .doubleCheck)
        XCTAssertEqual(ReceiptReviewView.warning(confidence: .medium, itemsTotal: 500, grandTotal: 500), .doubleCheck)
    }
}
