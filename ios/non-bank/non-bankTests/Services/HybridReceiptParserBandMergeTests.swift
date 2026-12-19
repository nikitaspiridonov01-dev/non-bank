import XCTest
@testable import non_bank

/// Joining the bands of a tall receipt against its printed total
/// (`mergeBandItems(_:toMatch:)`).
///
/// Bands overlap so that every line is whole in at least one of them. The
/// plain join drops the lines around the duplicated run that the other
/// band doesn't repeat, taking them for cut partials — which also drops a
/// real line whenever one band's model skipped it, the one case the
/// overlap is there for. With the total as a checksum the seam is read as
/// an alignment instead, when that is what makes the receipt add up.
final class HybridReceiptParserBandMergeTests: XCTestCase {

    private let lines = DmReceipt.lines
    private let total = DmReceipt.printedTotal

    private func item(_ name: String, _ total: Double) -> ReceiptItem {
        ReceiptItem(name: name, quantity: nil, price: nil, total: total)
    }

    /// The receipt's rows `range` as one band read them, minus the ones
    /// its model skipped.
    private func band(_ range: Range<Int>, skipping skipped: Set<Int> = []) -> [ReceiptItem] {
        range.filter { !skipped.contains($0) }.map { item(lines[$0].0, lines[$0].1) }
    }

    private func names(_ items: [ReceiptItem]) -> [String] { items.map(\.name) }
    private func sum(_ items: [ReceiptItem]) -> Double { items.reduce(0) { $0 + $1.lineTotal } }
    private var allNames: [String] { lines.map(\.0) }

    // MARK: - A line only one band read

    /// The upper band's model skips the second bag (row 8), which is the
    /// lower band's second line: the plain join drops it with the lower
    /// band's head.
    func testLineSkippedByTheUpperBandIsKept() {
        let bands = [band(0..<12, skipping: [7]), band(6..<24), band(20..<35)]
        let plain = HybridReceiptParser.mergeBandItems(bands)
        XCTAssertEqual(plain.count, 34)
        XCTAssertEqual(sum(plain), total - 22.5, accuracy: 0.001)

        let merged = HybridReceiptParser.mergeBandItems(bands, toMatch: total)
        XCTAssertEqual(names(merged), allNames)
        XCTAssertEqual(sum(merged), total, accuracy: 0.001)
    }

    /// The lower band's model skips the row the upper band ends with: the
    /// plain join drops it off the upper band's tail as a cut partial.
    func testLineSkippedByTheLowerBandIsKept() {
        let bands = [band(0..<12), band(6..<24, skipping: [11]), band(20..<35)]
        XCTAssertEqual(sum(HybridReceiptParser.mergeBandItems(bands)), total - 54, accuracy: 0.001)
        let merged = HybridReceiptParser.mergeBandItems(bands, toMatch: total)
        XCTAssertEqual(names(merged), allNames)
    }

    /// A line skipped in the middle of a wide overlap breaks the run on
    /// both sides of it: the plain join finds no seam and keeps the whole
    /// overlap twice.
    func testLineSkippedInAWideOverlapLeavesNothingTwice() {
        let bands = [band(0..<18, skipping: [12]), band(8..<35)]
        XCTAssertEqual(HybridReceiptParser.mergeBandItems(bands).count, 44)
        let merged = HybridReceiptParser.mergeBandItems(bands, toMatch: total)
        XCTAssertEqual(names(merged), allNames)
        XCTAssertEqual(sum(merged), total, accuracy: 0.001)
    }

    func testLinesSkippedAtTwoSeamsAreBothKept() {
        let bands = [band(0..<12, skipping: [7]), band(6..<24, skipping: [19]), band(18..<35)]
        XCTAssertEqual(HybridReceiptParser.mergeBandItems(bands).count, 33)
        let merged = HybridReceiptParser.mergeBandItems(bands, toMatch: total)
        XCTAssertEqual(names(merged), allNames)
    }

    /// A skipped line and a cut partial at the same seam: the line between
    /// the shared ones is kept, the priced fragment at the band's end is
    /// not.
    func testCutPartialNextToASkippedLineIsStillDropped() {
        let upper = band(0..<12, skipping: [7]) + [item("L'OREAL MEN", 39)]
        let merged = HybridReceiptParser.mergeBandItems([upper, band(6..<35)], toMatch: total)
        XCTAssertEqual(names(merged), allNames)
    }

    // MARK: - Where the plain join stands

    /// Cut partials at both edges and nothing skipped: the plain join adds
    /// up, and is what comes back.
    func testAJoinThatAddsUpIsLeftAsItIs() {
        let upper = band(0..<12) + [item("Rosa prir", 154)]
        let lower = [item("ULJE 300ml/KOM", 12)] + band(8..<35)
        let plain = HybridReceiptParser.mergeBandItems([upper, lower])
        XCTAssertEqual(names(plain), allNames)
        XCTAssertEqual(HybridReceiptParser.mergeBandItems([upper, lower], toMatch: total).map(\.id), plain.map(\.id))
    }

    func testWithoutATotalOrWhenNothingAddsUpTheJoinIsThePlainOne() {
        let bands = [band(0..<12, skipping: [7]), band(6..<24), band(20..<35)]
        let plain = HybridReceiptParser.mergeBandItems(bands).map(\.id)
        XCTAssertEqual(HybridReceiptParser.mergeBandItems(bands, toMatch: nil).map(\.id), plain)
        XCTAssertEqual(HybridReceiptParser.mergeBandItems(bands, toMatch: 0).map(\.id), plain)
        // A total no reading of the seams reaches (a misread digit).
        XCTAssertEqual(HybridReceiptParser.mergeBandItems(bands, toMatch: total + 5).map(\.id), plain)
    }

    /// An item bought twice, one in each band and away from any overlap,
    /// stays twice when that is what the total says.
    func testItemBoughtTwiceIsNotTakenForAnOverlap() {
        let upper = [item("Banana", 1), item("Milk", 2)]
        let lower = [item("Bread", 3), item("Banana", 1)]
        XCTAssertEqual(names(HybridReceiptParser.mergeBandItems([upper, lower], toMatch: 7)),
                       ["Banana", "Milk", "Bread", "Banana"])
    }

    func testOneBandOrNoneIsReturnedAsIs() {
        XCTAssertTrue(HybridReceiptParser.mergeBandItems([], toMatch: total).isEmpty)
        XCTAssertEqual(names(HybridReceiptParser.mergeBandItems([band(0..<35, skipping: [7])], toMatch: total)).count, 34)
    }

    // MARK: - The alignment itself

    func testAlignedJoinNeedsASharedLineNearTheSeam() {
        // Nothing in common.
        XCTAssertNil(HybridReceiptParser.alignedJoin(band(0..<5), band(10..<15), dropEdgeLines: false))
        XCTAssertNil(HybridReceiptParser.alignedJoin([], band(0..<5), dropEdgeLines: false))
        // More unshared lines before the first shared one than a cut edge
        // leaves: not an overlap.
        XCTAssertNil(HybridReceiptParser.alignedJoin(band(0..<10), band(12..<18) + band(9..<10), dropEdgeLines: false))
    }

    func testAlignedJoinKeepsOrDropsTheLinesAtTheEdges() {
        let upper = band(0..<6) + [item("cut at the bottom", 9)]
        let lower = [item("cut at the top", 8)] + band(4..<9)
        let kept = HybridReceiptParser.alignedJoin(upper, lower, dropEdgeLines: false)
        XCTAssertEqual(kept.map(names), Array(allNames[0..<4]) + ["cut at the top"] + Array(allNames[4..<6]) + ["cut at the bottom"] + Array(allNames[6..<9]))
        let dropped = HybridReceiptParser.alignedJoin(upper, lower, dropEdgeLines: true)
        XCTAssertEqual(dropped.map(names), Array(allNames[0..<9]))
        // An unpriced fragment is left out either way.
        let fragment = HybridReceiptParser.alignedJoin(band(0..<6) + [item("Rosa prir", 0)], band(4..<9), dropEdgeLines: false)
        XCTAssertEqual(fragment.map(names), Array(allNames[0..<9]))
    }
}
