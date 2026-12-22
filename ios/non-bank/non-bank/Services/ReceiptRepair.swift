import Foundation

/// Puts right a read of a receipt whose items don't add up to its printed
/// total: from what its own lines say (`byQuantity`), or with the lines that
/// another read of the same receipt has different (`fromAnotherRead`).
///
/// A wrong line that happens to fit would hide a misread behind a receipt
/// that adds up. So both close the gap to the total to the cent, change as
/// few lines as they can, and only when no other choice fits as well.
///
/// The same rules as `packages/core/src/receipt/reconcile.ts`.
nonisolated enum ReceiptRepair {

    /// How far off the total items may be and still add up to it.
    private static let rounding = 0.05

    /// A unit price taken for the line's amount, put right by the quantity
    /// on the same line: "329,99  2  659,98" read as two for 329.99. The
    /// quantity, the amount and the gap to the total all say the same, so it
    /// takes no other read. Seen on a 28-line Maxi receipt.
    static func byQuantity(_ receipt: ParsedReceipt) -> ParsedReceipt? {
        guard let gap = openGap(receipt) else { return nil }
        var changes: [Change] = []
        for (at, item) in receipt.items.enumerated() {
            guard let quantity = item.quantity, quantity > 0, quantity != 1, item.lineTotal != 0 else { continue }
            let price = (item.price ?? 0) != 0 ? item.price! : item.lineTotal
            let total = (quantity * price * 100).rounded() / 100
            guard abs(total - item.lineTotal) > rounding else { continue }
            let line = Line(ReceiptItem(name: item.name, quantity: quantity, price: price, total: total))
            changes.append(Change(delta: total - item.lineTotal, line: line, from: at, at: at, added: false))
        }
        return onlyFit(changes, closing: gap, atMost: 2).map { applying($0, to: receipt) }
    }

    /// What `receipt` got wrong, taken from another read of it. A model now
    /// and then skips a line, most readily the second of two identical ones
    /// (a 35-line dm receipt: the same 22.50 bag on lines 1 and 8, read as
    /// 34 lines), or takes a wrong number from one. Another read usually has
    /// that right but is off somewhere else, so neither can replace the
    /// other.
    ///
    /// Both reads have to agree on the total (another one without a total is
    /// fine), and at most three lines change. A line goes in as a new one
    /// only if `receipt` has nothing for it; its own line under the same
    /// name, or in the same place, gets the other amount instead.
    static func fromAnotherRead(_ receipt: ParsedReceipt, _ other: ParsedReceipt) -> ParsedReceipt? {
        guard let total = receipt.totalAmount, let gap = openGap(receipt), !other.items.isEmpty else { return nil }
        if let otherTotal = other.totalAmount, otherTotal > 0, abs(otherTotal - total) > rounding { return nil }
        let changes = differences(receipt.items.map(Line.init), other.items.map(Line.init), gap: gap)
        return onlyFit(changes, closing: gap, atMost: 3).map { applying($0, to: receipt) }
    }

    // MARK: - Changes

    /// A line with its name folded once: lining two reads up compares every
    /// line of one with every line of the other.
    private struct Line {
        let item: ReceiptItem
        let key: String
        let amount: Double

        init(_ item: ReceiptItem) {
            self.item = item
            key = ReceiptNameMatch.key(item.name)
            amount = item.lineTotal
        }

        /// The same printed name, whatever the amounts.
        func hasName(of other: Line) -> Bool { ReceiptNameMatch.similarKeys(key, other.key) }

        /// `HybridReceiptParser.fuzzyItemMatch`: the same name, and the same
        /// price or none.
        func isSame(as other: Line) -> Bool {
            guard hasName(of: other) else { return false }
            return amount == 0 || other.amount == 0 || abs(amount - other.amount) <= max(0.05, abs(amount) * 0.01)
        }
    }

    /// One line of the other read used in place of this read's.
    private struct Change {
        /// What it adds to the sum.
        let delta: Double
        let line: Line
        /// Its index in the other read: a line is used once.
        let from: Int
        /// The line that gets its numbers or, when it is `added`, the one it
        /// goes after (-1: before them all).
        let at: Int
        let added: Bool
    }

    /// What the items lack to the total, when they do miss it.
    private static func openGap(_ receipt: ParsedReceipt) -> Double? {
        guard let total = receipt.totalAmount, total > 0, !receipt.items.isEmpty else { return nil }
        let gap = total - receipt.items.reduce(0) { $0 + $1.lineTotal }
        return abs(gap) > rounding ? gap : nil
    }

    /// Everything the other read has different. The two are lined up in
    /// order; between two lines they share, each may have some that the
    /// other doesn't.
    private static func differences(_ items: [Line], _ other: [Line], gap: Double) -> [Change] {
        var changes: [Change] = []
        func replace(_ at: Int, with from: Int) {
            let delta = other[from].amount - items[at].amount
            guard other[from].amount != 0, abs(delta) > 0.005 else { return }
            changes.append(Change(delta: delta, line: other[from], from: from, at: at, added: false))
        }
        var own = 0, theirs = 0
        for (nextOwn, nextTheirs) in aligned(items, other) + [(items.count, other.count)] {
            let mine = own..<nextOwn, extra = theirs..<nextTheirs
            for at in mine {
                // The same line with another amount: the one in its place,
                // when both have as many here, or one of its name.
                let twin = mine.count == extra.count ? theirs + at - own : nil
                let inPlace = twin.map { items[at].hasName(of: other[$0]) } ?? false
                for from in extra where from == twin || (!inPlace && items[at].hasName(of: other[from])) {
                    replace(at, with: from)
                }
            }
            for from in extra {
                let line = other[from]
                guard line.amount != 0, (line.amount > 0) == (gap > 0), abs(line.amount) <= abs(gap) + rounding,
                      !items.contains(where: { $0.hasName(of: line) && !$0.isSame(as: line) })
                else { continue }
                changes.append(Change(delta: line.amount, line: line, from: from, at: nextOwn - 1, added: true))
            }
            // The shared line itself: a digit read differently leaves it the
            // same line.
            if nextOwn < items.count { replace(nextOwn, with: nextTheirs) }
            own = nextOwn + 1
            theirs = nextTheirs + 1
        }
        return changes
    }

    /// The smallest group of up to `most` changes that closes `gap`; nil when
    /// none does, or different ones do. Out of many changes some pair or
    /// three always come close to any gap, so then only a single one counts.
    private static func onlyFit(_ changes: [Change], closing gap: Double, atMost most: Int) -> [Change]? {
        let largest = min(changes.count > 16 ? 1 : most, changes.count)
        guard largest > 0 else { return nil }
        for size in 1...largest {
            let fits = combinations(of: changes[...], taking: size).filter { group in
                let replaced = group.filter { !$0.added }.map(\.at)
                return abs(group.reduce(0) { $0 + $1.delta } - gap) <= rounding
                    && Set(group.map(\.from)).count == size
                    && Set(replaced).count == replaced.count
            }
            guard let first = fits.first else { continue }
            return fits.allSatisfy { signature($0) == signature(first) } ? first : nil
        }
        return nil
    }

    /// Adding one of several identical lines is the same answer, whichever
    /// is picked.
    private static func signature(_ group: [Change]) -> [String] {
        group.map { "\($0.added ? $0.line.key : String($0.at))|\($0.line.amount)" }.sorted()
    }

    /// Every way to pick `size` of `list`, in its order.
    private static func combinations(of list: ArraySlice<Change>, taking size: Int) -> [[Change]] {
        guard size > 0 else { return [[]] }
        return list.indices.flatMap { index in
            combinations(of: list[(index + 1)...], taking: size - 1).map { [list[index]] + $0 }
        }
    }

    private static func applying(_ changes: [Change], to receipt: ParsedReceipt) -> ParsedReceipt {
        func added(after index: Int) -> [ReceiptItem] {
            changes.filter { $0.added && $0.at == index }.map { change in
                // A repeat of a line this read has is called what this read
                // calls it. A new line of its own either way.
                let line = change.line.item
                let twin = receipt.items.first { Line($0).isSame(as: change.line) }
                return ReceiptItem(
                    name: twin?.name ?? line.name, quantity: line.quantity, price: line.price, total: line.total)
            }
        }
        var items = added(after: -1)
        for (index, item) in receipt.items.enumerated() {
            if let change = changes.first(where: { !$0.added && $0.at == index }) {
                let numbers = change.line.item
                items.append(ReceiptItem(
                    name: item.name, quantity: numbers.quantity, price: numbers.price, total: numbers.total))
            } else {
                items.append(item)
            }
            items += added(after: index)
        }
        return receipt.replacing(items: items)
    }

    /// Which line is which when the two lists are lined up in order: pairs of
    /// indexes. Two models agree on amounts far more than on names ("dm
    /// papir. kesa" for "dm pap. kesa"), so lines pair up by amount. Among
    /// the ways to make the most pairs, the one where more names agree wins:
    /// that tells which of two equal amounts in a row is the one missing.
    private static func aligned(_ items: [Line], _ other: [Line]) -> [(own: Int, theirs: Int)] {
        // What pairing items[i] with other[j] is worth; 0 when they can't be.
        let worth: [[Int]] = items.map { item in
            other.map { candidate in
                if item.isSame(as: candidate) { return 1001 }
                return item.amount != 0 && abs(item.amount - candidate.amount) <= 0.005 ? 1000 : 0
            }
        }
        // best[i][j]: what items[i...] and other[j...] can pair up for at most.
        var best = Array(repeating: Array(repeating: 0, count: other.count + 1), count: items.count + 1)
        func paired(_ i: Int, _ j: Int) -> Int {
            worth[i][j] > 0 ? worth[i][j] + best[i + 1][j + 1] : 0
        }
        for i in items.indices.reversed() {
            for j in other.indices.reversed() {
                best[i][j] = max(best[i + 1][j], best[i][j + 1], paired(i, j))
            }
        }
        var pairs: [(own: Int, theirs: Int)] = []
        var i = 0, j = 0
        while i < items.count, j < other.count {
            if paired(i, j) > 0, best[i][j] == paired(i, j) {
                pairs.append((i, j))
                i += 1
                j += 1
            } else if best[i + 1][j] >= best[i][j + 1] {
                i += 1
            } else {
                j += 1
            }
        }
        return pairs
    }
}

extension ParsedReceipt {
    /// The same receipt with other items or another total.
    nonisolated func replacing(items: [ReceiptItem]? = nil, totalAmount: Double? = nil) -> ParsedReceipt {
        ParsedReceipt(
            storeName: storeName,
            date: date,
            items: items ?? self.items,
            totalAmount: totalAmount ?? self.totalAmount,
            currency: currency,
            suggestedCategory: suggestedCategory,
            language: language
        )
    }
}
