import XCTest
@testable import non_bank

/// Which splits send their receipt items to the other participants.
///
/// A by-items split was edited so that every item went to the friend while
/// the user had paid for everything. The friend's amounts updated; the item
/// list they held stayed as it was before the edit. A split of that shape —
/// one payer, one other person owing it all — is stored as a settle-up
/// whatever mode it was made in, and items were sent only for `.byItems`.
@MainActor
final class SplitReceiptItemsSyncTests: XCTestCase {

    private let sharerID = "sharer-A1B2"
    private let friendID = "friend-C3D4"

    func testModesThatSendReceiptItems() {
        XCTAssertTrue(SplitMode.byItems.sharesReceiptItems)
        XCTAssertTrue(SplitMode.settleUp.sharesReceiptItems)
        // A scanned receipt under an even or by-amount split stays on the
        // device it was scanned on, as before.
        XCTAssertFalse(SplitMode.evenly.sharesReceiptItems)
        XCTAssertFalse(SplitMode.byAmount.sharesReceiptItems)
    }

    /// The edit from the report: split by items, every item assigned to the
    /// friend, the user paid the whole receipt. What is stored is a
    /// settle-up, and it still sends its items.
    func testByItemsSplitWhereTheFriendOwesEverythingStillSendsItsItems() {
        let stored = SplitMathHelpers.resolveStoredSplitMode(
            requested: .byItems,
            paidByMe: 2_450,
            myShare: 0,
            friends: [FriendShare(friendID: friendID, share: 2_450, paidAmount: 0)]
        )
        XCTAssertEqual(stored, .settleUp)
        XCTAssertEqual(stored?.sharesReceiptItems, true)
        // While both still have items it stays by-items, as it was.
        let shared = SplitMathHelpers.resolveStoredSplitMode(
            requested: .byItems,
            paidByMe: 2_450,
            myShare: 1_000,
            friends: [FriendShare(friendID: friendID, share: 1_450, paidAmount: 0)]
        )
        XCTAssertEqual(shared, .byItems)
    }

    /// The friend's side of that edit: the payload arrives as a settle-up
    /// together with its items. The transaction is a settle-up for the full
    /// amount, and the items — all the friend's now — are theirs in their
    /// own terms.
    func testSettleUpThatArrivesWithItemsKeepsItsModeAndTheItemsBecomeTheReceivers() throws {
        let payload = SharedTransactionPayload(
            v: 1, id: "tx-001", s: sharerID,
            ta: 2_450, pa: 2_450, ms: 0,
            c: "RSD", d: 1_711_000_000, k: "exp",
            t: "dm", cn: "Groceries", ce: "🛒", sm: SplitMode.settleUp.rawValue, sn: nil,
            f: [SharedTransactionPayload.Participant(id: friendID, n: "Friend", sh: 2_450, pa: 0)]
        )
        XCTAssertEqual(payload.sm.flatMap(SplitMode.init(rawValue:))?.sharesReceiptItems, true)

        let resolved = try ReceivedTransactionMapper.map(
            payload: payload,
            receiverParticipantIndex: 0,
            existingFriends: [Friend(id: sharerID, name: "Sharer", isConnected: true)],
            existingCategories: [Category(emoji: "🛒", title: "Groceries")],
            nextTransactionID: 7,
            // The items held from before the edit belong to the previous
            // payload; only the ones that came with this one count.
            receiverHasLocalItemsForTx: false,
            payloadCameWithItems: true
        )
        XCTAssertEqual(resolved.transaction.splitInfo?.splitMode, .settleUp)
        XCTAssertEqual(resolved.transaction.splitInfo?.myShare, 2_450)
        XCTAssertEqual(resolved.transaction.splitInfo?.paidByMe, 0)

        let sent = [
            ReceiptItem(name: "Šampon", quantity: 1, price: 450, total: 450, assignedParticipantIDs: [friendID]),
            ReceiptItem(name: "Prašak", quantity: 1, price: 2_000, total: 2_000, assignedParticipantIDs: [friendID]),
        ]
        let received = ReceivedTransactionMapper.rewriteItemAssignees(
            items: sent, payload: payload, receiverParticipantIndex: 0)
        XCTAssertEqual(received.map(\.name), ["Šampon", "Prašak"])
        XCTAssertEqual(received.map(\.assignedParticipantIDs),
                       [[ReceiptItem.selfParticipantID], [ReceiptItem.selfParticipantID]])
    }
}
