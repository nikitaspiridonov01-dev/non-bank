import UIKit

/// Two-tier receipt parser, cloud-first by default:
///
///  1. **Cloud** (`CloudReceiptParser`) — uploads image to our Cloudflare
///     Worker, which asks one of several vision models. Highest quality,
///     also returns `suggestedCategory` and richer metadata.
///  2. **OCR + regex** (`ReceiptOCRService` + `ReceiptColumnDetector`) —
///     deterministic fallback. Works on every device, no network. Extracts
///     items only — no store name / total / category.
///
/// Cloud is skipped automatically when (a) the user disabled it in Settings,
/// (b) no backend URL is configured, or (c) the call site didn't construct a
/// `CloudParseConfig`. In any of these cases we go straight to OCR — the
/// caller doesn't have to branch.
///
/// On cloud success we cross-check `Σitems ≈ grandTotal` within 1%/0.50€.
/// A mismatch downgrades confidence to `.medium` so the UI surfaces items
/// for review instead of silently saving them.
///
/// Note: an earlier on-device tier using Apple Foundation Models lives in
/// `ReceiptParserService.swift` but is no longer wired into this flow. The
/// file is kept intact so the integration can be reinstated as an offline
/// option later (e.g. for users who turn off the cloud toggle).
actor HybridReceiptParser {

    enum Confidence: String, Sendable {
        /// Cloud succeeded AND `Σitems ≈ grandTotal`.
        case high
        /// Cloud succeeded but totals diverge — needs human review.
        case medium
        /// Cloud unavailable / disabled; used the regex fallback. Item
        /// extraction worked but there's no grand total to cross-check.
        case low
    }

    /// Where the items came from — surfaced in the review sheet so the user
    /// knows whether they're looking at LLM output (worth scrutinising) or
    /// deterministic OCR (already trustworthy at the line-item level).
    enum Source: Sendable, Equatable {
        case cloud(provider: String)
        case ocrFallback
    }

    struct Result: Sendable {
        let parsedReceipt: ParsedReceipt
        let confidence: Confidence
        /// True when `Σitems ≈ grandTotal` — only meaningful for `.high` /
        /// `.medium`. For `.low` (no grand total) defaults to `true`.
        let totalsMatch: Bool
        let source: Source
        /// Count of providers the router walked before succeeding.
        /// `1` for the OCR-fallback path (no router involved); `1+`
        /// from the cloud router. Surfaced to analytics only.
        let attemptedProvidersCount: Int

        // MARK: AI-capacity telemetry (analytics only; default so existing
        // constructors stay one-liners and only set what they know).

        /// Router's combined free daily quota across all providers at parse
        /// time (`nil` on the OCR path). For tiled parses, the MIN seen
        /// across bands — the most conservative headroom reading.
        var poolRemaining: Int? = nil
        /// Backend's "pool nearly empty" flag (<20 left). OR-ed across bands.
        var poolLow: Bool = false
        /// Reconciliation passes that ran: 1 = clean first parse. A tiled
        /// receipt escalates to 2-3 (upscale, then second provider), each
        /// pass N extra AI calls; a whole-image one to 2 (the second read).
        var reconciliationPasses: Int = 1
        /// Set only on the OCR-fallback path: why cloud wasn't used.
        var cloudFallbackReason: CloudFallbackReason? = nil
        /// How the image went to the AI (analytics only).
        var layout: Layout = .whole

        /// The model that answered; nil when the local OCR did.
        var provider: String? {
            if case .cloud(let provider) = source { return provider }
            return nil
        }

        /// The same read with its receipt put right: it adds up now.
        func corrected(to receipt: ParsedReceipt) -> Result {
            Result(
                parsedReceipt: receipt,
                confidence: .high,
                totalsMatch: true,
                source: source,
                attemptedProvidersCount: attemptedProvidersCount,
                poolRemaining: poolRemaining,
                poolLow: poolLow,
                reconciliationPasses: reconciliationPasses,
                cloudFallbackReason: cloudFallbackReason,
                layout: layout
            )
        }
    }

    /// How an image went to the AI: in one piece, cut into bands because it
    /// was tall, or cut into bands after the receipt was cropped out of the
    /// photo around it (`ReceiptFraming`).
    enum Layout: String, Sendable {
        case whole, tiled, framed
    }

    /// Built on the main actor by the caller (where `AISettings` and
    /// `CategoryStore` live), then handed to the parse actor as an immutable
    /// `Sendable` payload.
    struct CloudParseConfig: Sendable {
        let backendURL: URL
        let categories: [CategoryHint]
        let localeIdentifier: String?

        struct CategoryHint: Sendable {
            let name: String
            let emoji: String?
        }
    }

    private let cloud: CloudReceiptParser
    private let ocr: ReceiptOCRService

    init(
        cloud: CloudReceiptParser = CloudReceiptParser(),
        ocr: ReceiptOCRService = ReceiptOCRService()
    ) {
        self.cloud = cloud
        self.ocr = ocr
    }

    /// - Parameter isWholeReceipt: the image shows the whole receipt (a
    ///   one-photo scan), so its printed total is a checksum for its own
    ///   items. False for one photo of several — the total is on one photo,
    ///   the items spread over all of them (`parse(images:)`).
    func parse(
        image: UIImage,
        cloudConfig: CloudParseConfig? = nil,
        isWholeReceipt: Bool = true
    ) async throws -> Result {
        let started = Date()
        return try await read(
            await Self.uprighted(image), cloudConfig: cloudConfig,
            isWholeReceipt: isWholeReceipt, started: started)
    }

    /// Reads one receipt from several photos of it, top to bottom or screen
    /// by screen. Each photo is read on its own; whether they were read
    /// right only shows when they are put together (`ReceiptScanMerger`) and
    /// compared with the total, which is on one of them. If it doesn't fit,
    /// the photos are read again by another model, one at a time, until some
    /// combination of the reads does. So the extra requests are paid only by
    /// a receipt that doesn't add up, and mostly it is one.
    ///
    /// (A 28-line Maxi receipt on two photos: 329.99 read for two packs of
    /// strawberries at 329.99, and "Prices don't add up" was all the app
    /// had to say. One photo of a receipt got a second read, several didn't.)
    ///
    /// Throws when no photo can be read. A photo that can't still leaves a
    /// receipt worth looking at.
    func parse(images: [UIImage], cloudConfig: CloudParseConfig? = nil) async throws -> Result {
        precondition(!images.isEmpty, "Caller must pass at least one image")
        if images.count == 1 { return try await parse(image: images[0], cloudConfig: cloudConfig) }
        let started = Date()
        var photos: [UIImage] = []
        for image in images { photos.append(await Self.uprighted(image)) }

        var reads: [Result?] = []
        var failure: Swift.Error?
        for photo in photos {
            do {
                reads.append(try await read(photo, cloudConfig: cloudConfig, isWholeReceipt: false, started: started))
            } catch {
                failure = failure ?? error
                reads.append(nil)
            }
        }
        if let failure, reads.allSatisfy({ $0 == nil }) { throw failure }
        // The cloud read one photo and not the other: a passing failure.
        if let config = cloudConfig, reads.contains(where: { $0?.provider != nil }) {
            for index in photos.indices where reads[index]?.provider == nil {
                let again = try? await cloudRead(photos[index], config: config, isWholeReceipt: false, started: started)
                reads[index] = again ?? reads[index]
            }
        }

        var first = Self.together(reads)
        guard let config = cloudConfig, Self.hasTotalMismatch(first) else { return first }
        first.reconciliationPasses = 2
        var others: [Result?] = photos.map { _ in nil }
        for index in Self.byDoubt(reads, first) {
            others[index] = try? await cloudRead(
                photos[index], config: config, isWholeReceipt: false,
                excludeProvider: reads[index]?.provider, started: started)
            guard let other = others[index] else { continue }
            // The new read of this photo with every choice of reads for the
            // rest, as they are first.
            var choices: [[Result?]] = [[]]
            for i in photos.indices {
                let options: [Result?] = i == index ? [other] : others[i] == nil ? [reads[i]] : [reads[i], others[i]]
                choices = options.flatMap { option in choices.map { $0 + [option] } }
            }
            for choice in choices {
                guard var settled = Self.settled(first, by: Self.together(choice)) else { continue }
                #if DEBUG
                print("[HybridReceiptParser] photo \(index + 1)/\(photos.count) read again by \(other.provider ?? "—") → adds up")
                #endif
                settled.reconciliationPasses = 2
                return settled
            }
        }
        return first
    }

    /// The photos read so far as one receipt, with a line put right that its
    /// own quantity contradicts, if that is what the total was missing.
    private static func together(_ reads: [Result?]) -> Result {
        checked(ReceiptScanMerger.merge(reads.compactMap { $0 }))
    }

    /// The photos to read again, first those whose lines could explain the
    /// gap: a line that is there twice, or was counted once.
    private static func byDoubt(_ reads: [Result?], _ first: Result) -> [Int] {
        let gap = totalGap(first)
        let explains = reads.map { read in
            guard let read, read.provider != nil else { return true }
            return read.parsedReceipt.items.contains { item in
                (1...3).contains { abs(abs(item.lineTotal) * Double($0) - gap) <= 0.05 }
            }
        }
        return reads.indices.filter { explains[$0] } + reads.indices.filter { !explains[$0] }
    }

    /// Text upright first: a receipt shot sideways or upside down (phone
    /// flat over the table) was read badly or not at all — the long-receipt
    /// check, the bands and the models all expect upright lines. On-device,
    /// off the main actor; an upright photo passes through.
    private static func uprighted(_ image: UIImage) async -> UIImage {
        await Task.detached(priority: .userInitiated) {
            ReceiptOrientation.uprighted(image)
        }.value
    }

    /// The cloud's read of an upright image, or the local OCR's when there
    /// is none.
    private func read(
        _ image: UIImage,
        cloudConfig: CloudParseConfig?,
        isWholeReceipt: Bool,
        started: Date
    ) async throws -> Result {
        // `.cloudOff` is the default reason — it's correct when the cloud
        // path is skipped entirely (no config). A thrown cloud error below
        // overwrites it with the specific (capacity / network / …) reason.
        var fallbackReason: CloudFallbackReason = .cloudOff
        if let config = cloudConfig {
            do {
                return try await cloudRead(image, config: config, isWholeReceipt: isWholeReceipt, started: started)
            } catch {
                fallbackReason = Self.fallbackReason(for: error)
                #if DEBUG
                print("[HybridReceiptParser] cloud failed (\(error.localizedDescription)) — falling back to local OCR")
                #endif
                await Self.recordCloudError(error.localizedDescription)
                // Don't rethrow — fall through to OCR. The Settings UI / pool
                // hint surfaces the cloud-side error to the user separately.
            }
        }
        return try await fallbackParse(
            image: ImagePreprocessing.downscaled(image), started: started, cloudFallbackReason: fallbackReason)
    }

    /// - Parameter excludeProvider: the model that must not answer: a second
    ///   opinion has to come from another one. Only for one photo of several;
    ///   a whole receipt gets its second read here (`rereadIfOff`).
    private func cloudRead(
        _ image: UIImage,
        config: CloudParseConfig,
        isWholeReceipt: Bool,
        excludeProvider: String? = nil,
        started: Date
    ) async throws -> Result {
        // Tall-receipt tiling: a very tall supermarket tape compressed into
        // a single vision-model pass loses small text and drops lines. Split
        // it into overlapping bands, parse each at full width, one after
        // another, and stitch the results with overlap-aware dedup. Falls
        // through to the normal single-image path when the receipt isn't
        // tall enough OR a band fails.
        let tallBands = ImagePreprocessing.tallReceiptBands(image)
        if let bands = tallBands {
            #if DEBUG
            let dims = bands.map { "\(Int($0.size.width))×\(Int($0.size.height))" }.joined(separator: ", ")
            print("[HybridReceiptParser] tall-receipt tiling: \(bands.count) bands [\(dims)] ← source \(Int(image.size.width))×\(Int(image.size.height)) pt")
            #endif
            // Only a whole receipt has to add up; the bands of one photo of
            // several are read once.
            let read = isWholeReceipt
                ? await parseTiledCascade(image: image, bands: bands, config: config, started: started)
                : await parseTiled(bands: bands, config: config, started: started, excludeProvider: excludeProvider)
            if var tiled = read {
                tiled.layout = .tiled
                return tiled
            }
            #if DEBUG
            print("[HybridReceiptParser] tiling abandoned (a band failed after retry, or every band came back empty) → whole-image fallback")
            #endif
        }
        // Downscale up front so every parser path (cloud upload,
        // local Vision OCR, future Foundation Models) sees the same
        // memory ceiling. The downscale is idempotent — already-
        // small images pass through untouched — so it costs nothing
        // for screenshots / order-summary captures and saves a
        // ~10× memory hit on raw 12 MP iPhone photos. Cloud path
        // re-encodes to JPEG inside `CloudReceiptParser.prepareImage`
        // but skips its own downscale step because of this hoist.
        let prepared = ImagePreprocessing.downscaled(image)
        let whole = try await cloudParse(
            image: prepared, config: config, started: started,
            isWholeReceipt: isWholeReceipt, excludeProvider: excludeProvider)
        // A tall image already had its band passes above; a photo
        // that shows only part of the receipt has no checksum.
        guard tallBands == nil, isWholeReceipt else { return whole }
        return await rereadIfOff(
            whole: whole, image: image, prepared: prepared, config: config, started: started)
    }

    /// A photo that isn't tall as a whole is read in one piece first: one
    /// request, and the read that gets most receipts right. Only when its
    /// items don't add up to the printed total is the receipt cut out of
    /// the photo (`ReceiptFraming`) and read in bands at full resolution —
    /// a long receipt shot in one frame is a narrow strip, and its print
    /// may have been too small for the whole-image read. Whichever result
    /// comes closer to its total is kept; the whole-image one on a tie,
    /// since it can't suffer from slice edges. (Slicing first misread a
    /// real Serbian receipt that the whole-image read got right.)
    ///
    /// When neither adds up, a line one read skipped is looked for in the
    /// other (`repaired`), and then in a second model's read of the whole
    /// image (`secondRead`).
    ///
    /// A receipt with no narrow strip to cut out — the ordinary short one
    /// — gets a second read by another model instead (`secondRead`).
    private func rereadIfOff(
        whole: Result,
        image: UIImage,
        prepared: UIImage,
        config: CloudParseConfig,
        started: Date
    ) async -> Result {
        guard Self.hasTotalMismatch(whole) else { return whole }
        guard let framed = ImagePreprocessing.receiptFramed(image),
              let bands = ImagePreprocessing.tallReceiptBands(framed)
        else {
            #if DEBUG
            print("[HybridReceiptParser] whole image Σ≠total, no narrow receipt to cut out → second read")
            #endif
            return await secondRead(of: prepared, after: whole, config: config, started: started)
        }
        #if DEBUG
        print("[HybridReceiptParser] whole image Σ≠total → receipt framed to \(Int(framed.size.width))×\(Int(framed.size.height)) px, \(bands.count) bands")
        #endif
        guard var tiled = await parseTiledCascade(
            image: framed, bands: bands, config: config, started: started,
            fallbackTotal: whole.parsedReceipt.totalAmount
        ) else {
            return whole
        }
        tiled.layout = .framed
        tiled.reconciliationPasses += 1  // the whole-image read ran first
        let useBands = Self.closerToTotal(tiled, than: whole)
        #if DEBUG
        print("[HybridReceiptParser] gap to total: framed bands \(Self.totalGap(tiled)), whole \(Self.totalGap(whole)) → keeping \(useBands ? "bands" : "whole")")
        #endif
        var kept = useBands ? tiled : whole
        kept.reconciliationPasses = tiled.reconciliationPasses
        guard Self.hasTotalMismatch(kept) else { return kept }

        // Neither read adds up. A line one of them skipped may be in the
        // other (`repaired`); failing that, another model reads the whole
        // image (`secondRead`), which costs one more request.
        if var repaired = Self.repaired(whole, withLinesFrom: tiled.parsedReceipt)
            ?? Self.repaired(tiled, withLinesFrom: whole.parsedReceipt) {
            repaired.reconciliationPasses = tiled.reconciliationPasses
            return repaired
        }
        var second = await secondRead(of: prepared, after: whole, config: config, started: started)
        guard Self.totalGap(second) <= 0.05 else { return kept }
        second.reconciliationPasses = tiled.reconciliationPasses + 1
        return second
    }

    /// A receipt that fits one frame whose items don't add up to its
    /// printed total is read once more, by a different model: a model
    /// misses a line or misreads a digit now and then, and two models
    /// rarely the same one. One more request, paid only by receipts that
    /// don't add up. If the two reads together don't settle it (`settled`),
    /// the first stands and the review screen shows its mismatch.
    private func secondRead(
        of image: UIImage,
        after first: Result,
        config: CloudParseConfig,
        started: Date
    ) async -> Result {
        guard let firstProvider = first.provider else { return first }
        var kept = first
        kept.reconciliationPasses = 2
        guard let second = try? await cloudParse(
            image: image, config: config, started: started,
            isWholeReceipt: true, excludeProvider: firstProvider
        ) else {
            return kept
        }
        #if DEBUG
        print("[HybridReceiptParser] second read (excluded=\(firstProvider), answered=\(second.provider ?? "—")): items \(second.parsedReceipt.items.count), total \(second.parsedReceipt.totalAmount ?? 0), gap \(Self.totalGap(second))")
        #endif
        guard var settled = Self.settled(first, by: second) else { return kept }
        settled.reconciliationPasses = 2
        return settled
    }

    /// What two reads of a receipt come to when the first doesn't add up to
    /// its total but the two together do; nil when they don't. The second
    /// settles:
    ///
    /// - **The items** (`secondReadSettles`): both read the same total, and
    ///   the second's items add up to it — the first missed or misread a
    ///   line. The second read is the result.
    /// - **The total** (`correctedTotal`): the second's items add up to its
    ///   total, and that total is what the FIRST read's items add up to as
    ///   well — the first got every line and misread the total. The first
    ///   read is the result, with the second's total. (1.0.8 build 22: all
    ///   items right, "Prices don't add up" against a misread total. Before
    ///   1.0.8 the prune pass deleted an item to fit such a total.)
    /// - **Single lines** (`repaired`): neither adds up, but they agree on
    ///   the total, and one has exactly what the other missed or misread.
    ///   That read is the result, with those lines put right.
    static func settled(_ first: Result, by second: Result) -> Result? {
        if secondReadSettles(second, first: first) { return second }
        if let total = correctedTotal(first: first, second: second) {
            return first.corrected(to: first.parsedReceipt.replacing(totalAmount: total))
        }
        return repaired(first, withLinesFrom: second.parsedReceipt)
            ?? repaired(second, withLinesFrom: first.parsedReceipt)
    }

    /// True when a second read of the same receipt is to replace the
    /// first: both read the same printed total, and the second's items add
    /// up to it. Agreeing on the total is part of it because adding up
    /// alone can be had the wrong way — on a receipt with tax added under
    /// the subtotal, by taking the subtotal for the total.
    static func secondReadSettles(_ second: Result, first: Result) -> Bool {
        guard let firstTotal = first.parsedReceipt.totalAmount, firstTotal > 0,
              let secondTotal = second.parsedReceipt.totalAmount,
              abs(secondTotal - firstTotal) <= 0.05,
              !second.parsedReceipt.items.isEmpty
        else { return false }
        return !hasTotalMismatch(second)
    }

    /// The receipt's total when the first read got every line but misread
    /// the total; nil otherwise. Three figures from two models agree on it:
    /// the second read's total, its items' sum, and the first read's
    /// items' sum. Against them stands one reading — the first's total.
    ///
    /// A first total LOWER than its items is always corrected: the printed
    /// total of a receipt is never below its lines (a discount the models
    /// skipped would make the second read land on the lower printed total,
    /// not on the items). A HIGHER one is corrected too, except where
    /// sales tax is added under the subtotal (US and Canadian receipts, or
    /// no currency read): there the first total may be right, and the
    /// second read a model that took the subtotal for the total.
    static func correctedTotal(first: Result, second: Result) -> Double? {
        guard let firstTotal = first.parsedReceipt.totalAmount, firstTotal > 0,
              let secondTotal = second.parsedReceipt.totalAmount, secondTotal > 0,
              !first.parsedReceipt.items.isEmpty,
              !second.parsedReceipt.items.isEmpty,
              !hasTotalMismatch(second)
        else { return nil }
        let firstItems = first.parsedReceipt.items.reduce(0.0) { $0 + $1.lineTotal }
        guard abs(firstItems - secondTotal) <= 0.05, abs(firstTotal - secondTotal) > 0.05 else { return nil }
        if firstTotal > firstItems {
            let currency = (first.parsedReceipt.currency ?? second.parsedReceipt.currency)?.uppercased()
            guard let currency, !salesTaxOnTopCurrencies.contains(currency) else { return nil }
            // A first total that is above its items by exactly the price of
            // a line already in the list: both reads skipped a repeat of
            // that line (a second bag further down) and the second took its
            // own items for the total. Seen on a 35-line dm receipt — the
            // second 22.50 bag missing, the printed 10 071.00 lowered to the
            // items' 10 048.50, and no warning shown.
            let gap = firstTotal - firstItems
            if first.parsedReceipt.items.contains(where: { abs($0.lineTotal - gap) <= 0.05 }) { return nil }
        }
        return secondTotal
    }

    /// Currencies of countries whose receipts add sales tax under the
    /// subtotal, so the printed total is above the item lines by design.
    private static let salesTaxOnTopCurrencies: Set<String> = ["USD", "CAD"]

    /// `primary` with the lines it skipped or misread put right from another
    /// read of the same receipt (`ReceiptRepair`), or nil when that doesn't
    /// make it add up.
    static func repaired(_ primary: Result, withLinesFrom alternate: ParsedReceipt) -> Result? {
        ReceiptRepair.fromAnotherRead(primary.parsedReceipt, alternate).map(primary.corrected(to:))
    }

    /// The read of a whole receipt, with a line put right that its own
    /// quantity contradicts, if that is what the total was missing.
    private static func checked(_ result: Result) -> Result {
        ReceiptRepair.byQuantity(result.parsedReceipt).map(result.corrected(to:)) ?? result
    }

    /// How far Σ(items) is from the receipt's own printed total; infinity
    /// when there is no total to compare against.
    static func totalGap(_ result: Result) -> Double {
        guard let total = result.parsedReceipt.totalAmount, total > 0 else { return .infinity }
        let sum = result.parsedReceipt.items.reduce(0.0) { $0 + $1.lineTotal }
        return abs(sum - total)
    }

    /// True when `candidate` adds up to its total more closely than
    /// `baseline` does. A tie keeps the baseline.
    static func closerToTotal(_ candidate: Result, than baseline: Result) -> Bool {
        totalGap(candidate) < totalGap(baseline)
    }

    // MARK: - Cloud (Tier 0)

    private func cloudParse(
        image: UIImage,
        config: CloudParseConfig,
        started: Date,
        isWholeReceipt: Bool,
        excludeProvider: String? = nil
    ) async throws -> Result {
        let cloudResult = try await cloud.parse(
            image: image,
            backendURL: config.backendURL,
            categories: config.categories.map { ($0.name, $0.emoji) },
            localeIdentifier: config.localeIdentifier,
            excludeProvider: excludeProvider
        )

        // One photo of several has no total of its own to check against.
        let cleaned = Self.postProcess(cloudResult.receipt, totalIsChecksum: isWholeReceipt)
        let match = Self.totalsMatch(in: cleaned)

        await Self.recordPoolStats(
            remaining: cloudResult.poolRemaining,
            low: cloudResult.poolLow
        )
        await Self.recordTelemetry(
            tier: .cloud,
            provider: cloudResult.provider,
            receipt: cleaned,
            startedAt: started
        )

        let result = Result(
            parsedReceipt: cleaned,
            confidence: match ? .high : .medium,
            totalsMatch: match,
            source: .cloud(provider: cloudResult.provider),
            attemptedProvidersCount: cloudResult.attemptedProvidersCount,
            poolRemaining: cloudResult.poolRemaining,
            poolLow: cloudResult.poolLow
        )
        return isWholeReceipt ? Self.checked(result) : result
    }

    // MARK: - Tall-receipt tiling

    /// Reconciliation cascade around `parseTiled`, gated by the printed
    /// grand total used as a checksum. A correctly-read receipt has
    /// Σ(items) == total; a gap means a likely misread digit. Escalation
    /// (each step's extra calls are paid ONLY when the previous step's
    /// result still doesn't reconcile, i.e. rarely):
    ///   1. Normal bands, best provider. Reconciles → done.
    ///   2. UPSCALED bands (more model tiles → finer sampling of small
    ///      text), same provider pool. Reconciles → use it.
    ///   3. SECOND OPINION — re-parse excluding the provider that answered
    ///      pass 1, so a different model gets a turn (breaks a single
    ///      model's deterministic digit confusion). Reconciles → use it.
    ///   4. Nothing reconciled → keep pass 1; the review screen's
    ///      "Prices don't add up" warning flags the residual gap.
    /// Returns nil only when pass 1 itself fails every band (caller then
    /// takes the whole-image path).
    /// `fallbackTotal`: the printed total from another read of the same
    /// receipt, used when no band reads one (see `parseTiled`).
    private func parseTiledCascade(
        image: UIImage,
        bands: [UIImage],
        config: CloudParseConfig,
        started: Date,
        fallbackTotal: Double? = nil
    ) async -> Result? {
        guard let pass1 = await parseTiled(
            bands: bands, config: config, started: started, fallbackTotal: fallbackTotal
        ).map(Self.checked) else {
            return nil
        }
        guard Self.hasTotalMismatch(pass1) else { return pass1 }
        #if DEBUG
        print("[HybridReceiptParser] pass1 Σ≠total — escalating (upscale → second opinion)")
        #endif

        // Pass 2 — upscaled bands, same provider pool.
        if let upBands = ImagePreprocessing.tallReceiptBands(image, upscaleFactor: 1.6),
           var pass2 = await parseTiled(
               bands: upBands, config: config, started: started,
               maxUploadDimension: ImagePreprocessing.upscaledBandUploadDimension,
               fallbackTotal: fallbackTotal
           ).map(Self.checked),
           !Self.hasTotalMismatch(pass2) {
            pass2.reconciliationPasses = 2
            #if DEBUG
            print("[HybridReceiptParser] pass2 (upscaled) reconciled")
            #endif
            return pass2
        }

        // Pass 3 — second opinion from a different model.
        let firstProvider = pass1.provider
        if var pass3 = await parseTiled(
               bands: bands, config: config, started: started,
               excludeProvider: firstProvider,
               fallbackTotal: fallbackTotal
           ).map(Self.checked),
           !Self.hasTotalMismatch(pass3) {
            pass3.reconciliationPasses = 3
            #if DEBUG
            print("[HybridReceiptParser] pass3 (second opinion, excluded=\(firstProvider ?? "—")) reconciled")
            #endif
            return pass3
        }

        #if DEBUG
        print("[HybridReceiptParser] no pass reconciled — keeping pass1, mismatch banner will show")
        #endif
        var unreconciled = pass1
        unreconciled.reconciliationPasses = 3  // all three passes ran
        return unreconciled
    }

    /// True when the receipt carries a positive printed grand total that
    /// Σ(items) misses by more than 0.05. Mirrors the review screen's
    /// `ReceiptReviewView.warning` threshold so the cascade escalates on exactly
    /// the cases the UI would otherwise flag for manual fixing.
    private static func hasTotalMismatch(_ result: Result) -> Bool {
        guard let total = result.parsedReceipt.totalAmount, total > 0 else { return false }
        let sum = result.parsedReceipt.items.reduce(0.0) { $0 + $1.lineTotal }
        return abs(sum - total) > 0.05
    }

    /// Map a thrown cloud-parse error to the analytics fallback reason so
    /// the dashboard can separate capacity failures (rate limit / providers
    /// exhausted) from connectivity / config — the "is AI capacity enough"
    /// question.
    static func fallbackReason(for error: Error) -> CloudFallbackReason {
        guard let e = error as? CloudReceiptParser.Error else { return .cloudError }
        switch e {
        case .deviceRateLimited:        return .rateLimited
        case .allProvidersUnavailable:  return .providersUnavailable
        case .network:                  return .network
        case .notConfigured:            return .cloudOff
        case .imageEncodingFailed, .badStatus, .decodingFailed:
            return .cloudError
        }
    }

    /// Parse a tall receipt that was split into overlapping bands. Bands are
    /// parsed **sequentially**, not concurrently: parallel uploads compete
    /// for bandwidth and blow the per-request 30 s timeout on cellular, and
    /// their App Attest assertions reach the backend with out-of-order
    /// monotonic counters — both silently drop a band's items. One at a time
    /// gives each upload the full pipe and keeps the counter ordered. Each
    /// band gets a single retry (a failure is usually a transient blip).
    ///
    /// Crucially, if any band still can't be parsed after its retry we return
    /// `nil` to **abandon** the tiled path — the caller then re-parses the
    /// whole image. A whole-image parse at slightly lower resolution beats a
    /// tiled result that silently drops the top (or middle) of the receipt,
    /// which is exactly the failure this guards against.
    private func parseTiled(
        bands: [UIImage],
        config: CloudParseConfig,
        started: Date,
        excludeProvider: String? = nil,
        maxUploadDimension: CGFloat? = nil,
        fallbackTotal: Double? = nil
    ) async -> Result? {
        let cats = config.categories.map { ($0.name, $0.emoji) }
        let backendURL = config.backendURL
        let locale = config.localeIdentifier

        var receipts: [ParsedReceipt] = []
        var providers: [String] = []
        var attemptsMax = 1
        var minPoolRemaining: Int? = nil
        var anyPoolLow = false
        for (i, band) in bands.enumerated() {
            // `band: true` lets the backend answer "no items" for a slice
            // that holds only the header or the footer, instead of walking
            // every model and failing the band.
            var parsed = try? await cloud.parse(
                image: band, backendURL: backendURL, categories: cats, localeIdentifier: locale,
                excludeProvider: excludeProvider, maxUploadDimension: maxUploadDimension, band: true
            )
            if parsed == nil {
                // One retry keeps us on the high-quality tiled path instead of
                // dropping to the whole-image fallback for a single timeout.
                parsed = try? await cloud.parse(
                    image: band, backendURL: backendURL, categories: cats, localeIdentifier: locale,
                    band: true
                )
            }
            guard let parsed else {
                #if DEBUG
                print("[HybridReceiptParser.parseTiled] band \(i + 1)/\(bands.count) failed after retry — abandoning tiled path → whole-image fallback")
                #endif
                return nil
            }
            // A band's items are part of the receipt; the total, when the
            // band shows it, is the whole receipt's.
            let cleaned = Self.postProcess(parsed.receipt, totalIsChecksum: false)
            receipts.append(cleaned)
            providers.append(parsed.provider)
            attemptsMax = max(attemptsMax, parsed.attemptedProvidersCount)
            minPoolRemaining = Swift.min(minPoolRemaining ?? parsed.poolRemaining, parsed.poolRemaining)
            anyPoolLow = anyPoolLow || parsed.poolLow
            #if DEBUG
            let totalStr = cleaned.totalAmount.map { String(format: "%.2f", $0) } ?? "nil"
            print("[HybridReceiptParser.parseTiled] band \(i + 1)/\(bands.count): \(cleaned.items.count) items, total=\(totalStr) (provider=\(parsed.provider))")
            #endif
        }
        guard !receipts.isEmpty else { return nil }

        // The grand-total line is at the BOTTOM of the receipt → the last
        // band. Prefer its total; else the whole-image read's
        // (`fallbackTotal`); else the largest non-nil band total; else nil
        // so downstream falls back to the items sum.
        let total: Double? = {
            if let last = receipts.last?.totalAmount, last > 0 { return last }
            // A last slice can still come back without the total (a model
            // set it to 0 although the line was inside it); the whole-image
            // read of the same receipt, when there was one, read it there.
            if let fallbackTotal, fallbackTotal > 0 { return fallbackTotal }
            return receipts.compactMap { $0.totalAmount }.filter { $0 > 0 }.max()
        }()

        // The total doubles as a checksum for how the bands are joined.
        let mergedItems = Self.mergeBandItems(receipts.map { $0.items }, toMatch: total)
        #if DEBUG
        let perBand = receipts.map { String($0.items.count) }.joined(separator: "+")
        print("[HybridReceiptParser.parseTiled] merged \(perBand) band items → \(mergedItems.count) after seam-dedup")
        #endif
        // Single empty bands are normal (header, footer); all of them empty
        // means the bands missed the receipt, so the caller re-parses the
        // whole image instead.
        guard !mergedItems.isEmpty else { return nil }

        let merged = ParsedReceipt(
            storeName: receipts.compactMap { $0.storeName }.first,
            date: receipts.compactMap { $0.date }.first,
            items: mergedItems,
            totalAmount: total,
            currency: receipts.compactMap { $0.currency }.first,
            suggestedCategory: receipts.compactMap { $0.suggestedCategory }.first,
            language: receipts.compactMap { $0.language }.first
        )
        let match = Self.totalsMatch(in: merged)
        let provider = providers.first ?? "tiled"
        await Self.recordTelemetry(tier: .cloud, provider: provider, receipt: merged, startedAt: started)

        return Result(
            parsedReceipt: merged,
            confidence: match ? .high : .medium,
            totalsMatch: match,
            source: .cloud(provider: provider),
            attemptedProvidersCount: attemptsMax,
            poolRemaining: minPoolRemaining,
            poolLow: anyPoolLow
        )
    }

    /// Stitch per-band item lists, removing each seam's duplicated overlap
    /// region. Bands are top-to-bottom; the overlap crop makes the LAST
    /// items of band K reappear as the FIRST items of band K+1. For each
    /// seam we drop the cut partials off band K's tail and the duplicated
    /// run off band K+1's head (see `seamOverlap`).
    static func mergeBandItems(_ bands: [[ReceiptItem]]) -> [ReceiptItem] {
        guard var merged = bands.first else { return [] }
        for next in bands.dropFirst() {
            merged = joined(merged, next)
        }
        return merged
    }

    /// `next` joined onto the bands above it, as `seamOverlap` reads the
    /// seam: the lines around the duplicated run that the other band
    /// doesn't repeat are taken for cut partials and dropped.
    private static func joined(_ merged: [ReceiptItem], _ next: [ReceiptItem]) -> [ReceiptItem] {
        let (dropTail, dropHead) = seamOverlap(tailOf: merged, headOf: next)
        return Array(merged.dropLast(min(dropTail, merged.count))) + next.dropFirst(min(dropHead, next.count))
    }

    /// `mergeBandItems`, with the receipt's printed total as a checksum.
    ///
    /// The plain join takes every line next to the duplicated run that the
    /// other band doesn't repeat for a cut partial, and drops it. That is
    /// what such a line usually is — but a band's model also skips a whole
    /// line now and then, and then the line the OTHER band read in full is
    /// the one dropped: the overlap exists so that every line is whole in
    /// one band, and the join threw that band's copy away. A line skipped
    /// in the middle of a wide overlap does the opposite: it breaks the run,
    /// no seam is found and the overlap stays in twice.
    ///
    /// So when the plain join doesn't add up to the total, each seam is
    /// also read as an alignment (`alignedJoin`) — the bands lined up line
    /// by line, with the lines only one of them has kept — and the reading
    /// that adds up to the total, exactly, is taken; the one with the
    /// fewest seams read differently, if several do. When none does (or
    /// there is no total), the plain join stands.
    static func mergeBandItems(_ bands: [[ReceiptItem]], toMatch total: Double?) -> [ReceiptItem] {
        let plain = mergeBandItems(bands)
        let sum: ([ReceiptItem]) -> Double = { $0.reduce(0.0) { $0 + $1.lineTotal } }
        guard let total, total > 0, bands.count > 1, abs(sum(plain) - total) > 0.05 else { return plain }

        var best: (departures: Int, items: [ReceiptItem])?
        var readings = 0
        func walk(_ index: Int, _ merged: [ReceiptItem], _ departures: Int) {
            // Three readings a seam at most; the cap is for a receipt cut
            // into more bands than any real one.
            guard readings < 729 else { return }
            if let best, departures >= best.departures { return }
            guard index < bands.count else {
                readings += 1
                if abs(sum(merged) - total) <= 0.05 { best = (departures, merged) }
                return
            }
            let next = bands[index]
            let plainJoin = joined(merged, next)
            walk(index + 1, plainJoin, departures)
            var seen = [plainJoin.map(\.id)]
            for dropEdgeLines in [false, true] {
                guard let aligned = alignedJoin(merged, next, dropEdgeLines: dropEdgeLines),
                      !seen.contains(aligned.map(\.id))
                else { continue }
                seen.append(aligned.map(\.id))
                walk(index + 1, aligned, departures + 1)
            }
        }
        walk(1, bands[0], 0)
        #if DEBUG
        if let best {
            print("[HybridReceiptParser.mergeBandItems] plain join is \(sum(plain) - total) off the total; \(best.departures) seam(s) read as an alignment add up → \(best.items.count) items")
        }
        #endif
        return best?.items ?? plain
    }

    /// `next` joined onto the bands above it by lining the two up, line by
    /// line, around the seam: the longest run of lines they share IN ORDER
    /// (not necessarily next to each other) is the overlap, counted once;
    /// a priced line in between that only one band has is kept — the other
    /// band's model skipped it. nil when the bands share no line near the
    /// seam, or more differs between them than a skipped line or two.
    ///
    /// Lines only one band has at the overlap's two ends — before its
    /// first shared line in `next`, after its last in `merged` — are where
    /// cut partials are; `dropEdgeLines` leaves those out. Only ever used
    /// against the total (`mergeBandItems(_:toMatch:)`): on its own an
    /// alignment would also pair up an item bought twice.
    static func alignedJoin(
        _ merged: [ReceiptItem],
        _ next: [ReceiptItem],
        dropEdgeLines: Bool
    ) -> [ReceiptItem]? {
        let window = 14, maxEdgeLines = 3, maxLinesBetween = 3
        let tail = Array(merged.suffix(window)), head = Array(next.prefix(window))
        let n = tail.count, m = head.count
        guard n > 0, m > 0 else { return nil }
        // length[i][j]: the longest run tail[i...] and head[j...] share in order.
        var length = Array(repeating: Array(repeating: 0, count: m + 1), count: n + 1)
        for i in stride(from: n - 1, through: 0, by: -1) {
            for j in stride(from: m - 1, through: 0, by: -1) {
                length[i][j] = fuzzyItemMatch(tail[i], head[j])
                    ? length[i + 1][j + 1] + 1
                    : max(length[i + 1][j], length[i][j + 1])
            }
        }
        var pairs: [(tail: Int, head: Int)] = []
        var i = 0, j = 0
        while i < n, j < m {
            if length[i + 1][j] == length[i][j] {
                i += 1  // the overlap starts as late in `merged` as it can
            } else if fuzzyItemMatch(tail[i], head[j]) {
                pairs.append((i, j))
                i += 1
                j += 1
            } else {
                j += 1
            }
        }
        guard let first = pairs.first, let last = pairs.last else { return nil }
        let headOnly = head[..<first.head], tailOnly = tail[(last.tail + 1)...]
        guard headOnly.count <= maxEdgeLines, tailOnly.count <= maxEdgeLines else { return nil }
        var tailBetween = 0, headBetween = 0
        for (pair, following) in zip(pairs, pairs.dropFirst()) {
            tailBetween += following.tail - pair.tail - 1
            headBetween += following.head - pair.head - 1
        }
        guard tailBetween <= maxLinesBetween, headBetween <= maxLinesBetween else { return nil }

        // An unpriced line is a fragment either way.
        let priced: (ArraySlice<ReceiptItem>) -> [ReceiptItem] = { $0.filter { $0.lineTotal != 0 } }
        var out = Array(merged.dropLast(n)) + tail[..<first.tail]
        if !dropEdgeLines { out += priced(headOnly) }
        out.append(tail[first.tail])
        for (pair, following) in zip(pairs, pairs.dropFirst()) {
            out += priced(tail[(pair.tail + 1)..<following.tail])
            out += priced(head[(pair.head + 1)..<following.head])
            out.append(tail[following.tail])
        }
        if !dropEdgeLines { out += priced(tailOnly) }
        out += next.dropFirst(last.head + 1)
        return out
    }

    /// Locate the overlap between the end of `a` and the start of `b` and
    /// return `(items to drop off a's tail, items to drop off b's head)`.
    /// Robust to the two ways real tiled bands diverge from a clean
    /// suffix==prefix match — each parsed independently by the model:
    ///   1. EDGE-CUT items — the band crop slices an item at the exact
    ///      seam, so a's very last / b's very first item is a partial that
    ///      won't match. A small skew (≤ `maxSkip`) on each side steps
    ///      over them (and the one on a's side is dropped as a partial).
    ///   2. MODEL VARIANCE — the same line read twice yields truncated
    ///      names and wobbling prices, so matching is fuzzy
    ///      (diacritic/punct-insensitive, prefix-tolerant, price within
    ///      tolerance).
    /// Biased AGAINST over-dedup (the costlier error): a lone single-item
    /// match that needed a skew is treated as coincidence and ignored, so
    /// only a contiguous run — or an exact boundary touch — collapses. A
    /// legitimately-repeated item away from the seam is never considered.
    static func seamOverlap(tailOf a: [ReceiptItem], headOf b: [ReceiptItem]) -> (dropTail: Int, dropHead: Int) {
        let window = 12
        let aCount = a.count, bCount = b.count
        guard aCount > 0, bCount > 0 else { return (0, 0) }
        let maxSkip = 3
        var best: (len: Int, skipA: Int, skipB: Int)?
        for skipA in 0...min(maxSkip, aCount - 1) {
            for skipB in 0...min(maxSkip, bCount - 1) {
                let maxL = min(window, aCount - skipA, bCount - skipB)
                guard maxL >= 1 else { continue }
                for L in stride(from: maxL, through: 1, by: -1) {
                    var ok = true
                    for k in 0..<L where !fuzzyItemMatch(a[aCount - skipA - L + k], b[skipB + k]) {
                        ok = false
                        break
                    }
                    if ok {
                        if best == nil || L > best!.len
                            || (L == best!.len && skipA + skipB < best!.skipA + best!.skipB) {
                            best = (L, skipA, skipB)
                        }
                        break  // longest L for this (skipA, skipB)
                    }
                }
            }
        }
        guard let best else { return (0, 0) }
        // A single fuzzy match that required stepping over a cut item is
        // too weak to trust — leave a possible duplicate (the user can
        // delete it) rather than risk dropping a real item.
        if best.len == 1 && (best.skipA + best.skipB) > 0 { return (0, 0) }
        return (best.skipA, best.skipB + best.len)
    }

    /// Seam-dedup fuzzy equality. Name comparison folds diacritics/case and
    /// keeps only alphanumerics, then accepts an exact match, a solid
    /// shared prefix (one band truncating a long name at its crop edge), or
    /// on long names a misread letter or two (`ReceiptNameMatch`).
    /// A clearly different price still means a different line — so two
    /// same-named items with diverging totals are kept (this is what stops
    /// genuine repeat purchases from collapsing). A missing price on a cut
    /// partial doesn't veto an otherwise-strong name match.
    static func fuzzyItemMatch(_ x: ReceiptItem, _ y: ReceiptItem) -> Bool {
        // Folded names ("Mammi Ćufte sa pire kro." vs "mammi cufte sa pire
        // krompirom"): equal, cut short, or one misread letter apart — see
        // `ReceiptNameMatch`.
        guard ReceiptNameMatch.similarKeys(ReceiptNameMatch.key(x.name), ReceiptNameMatch.key(y.name)) else {
            return false
        }
        let px = x.lineTotal, py = y.lineTotal
        if px == 0 || py == 0 { return true }
        return abs(px - py) <= max(0.05, abs(px) * 0.01)
    }

    // MARK: - Fallback (Tier 1: OCR + regex)

    private func fallbackParse(
        image: UIImage,
        started: Date,
        cloudFallbackReason: CloudFallbackReason = .cloudOff
    ) async throws -> Result {
        // Discard Vision lines below 0.3 confidence — they're typically
        // hallucinations on dirty receipts (smudges, low-contrast paper)
        // and just feed false positives to the parser downstream.
        let lines = try await ocr.recognizeText(from: image, minimumConfidence: 0.3)
        let rows = await ocr.groupIntoRows(from: lines)
        Self.logFallbackRows(rows)
        // Geometry-aware extraction — pairs name- and price-only rows by
        // their Y-proximity instead of blindly concatenating neighbours.
        let parsedItems = ReceiptColumnDetector.extractItems(from: rows).map(\.item)
        Self.logExtractedItems(parsedItems)
        let receiptItems = parsedItems.map {
            ReceiptItem(
                name: $0.name,
                quantity: $0.quantity,
                price: $0.unitPrice,
                total: $0.lineTotal
            )
        }
        let receipt = ParsedReceipt(
            storeName: nil,
            date: nil,
            items: receiptItems,
            totalAmount: nil,
            currency: nil,
            suggestedCategory: nil
        )
        // postProcess is a defence-in-depth: ColumnDetector already filters
        // most non-product rows, but the keyword filter catches anything
        // that slipped through (e.g. an item line that happens to contain
        // a discount keyword).
        let cleaned = Self.postProcess(receipt, totalIsChecksum: false, readByModel: false)

        await Self.recordTelemetry(
            tier: .ocrFallback,
            provider: nil,
            receipt: cleaned,
            startedAt: started
        )

        return Result(
            parsedReceipt: cleaned,
            confidence: .low,
            totalsMatch: true,
            source: .ocrFallback,
            // OCR fallback never goes through the router — 1 is a
            // honest "this single local path attempted once" value.
            attemptedProvidersCount: 1,
            cloudFallbackReason: cloudFallbackReason
        )
    }

    // MARK: - Diagnostics

    /// Emits the per-row classification verdict so when the fallback parser
    /// returns "0 items" we can see whether OCR even recognised anything,
    /// which rows were filtered as noise, and which were misclassified. Only
    /// active in debug builds — production binaries pay nothing for this.
    private static func logFallbackRows(_ rows: [ReceiptOCRService.OCRRow]) {
        #if DEBUG
        guard !rows.isEmpty else {
            print("[HybridReceiptParser] fallback: OCR returned ZERO rows")
            return
        }
        print("[HybridReceiptParser] fallback: \(rows.count) OCR rows")
        for (index, row) in rows.enumerated() {
            let kind = ReceiptColumnDetector.classify(row: row)
            print("  [\(index)] kind=\(kindLabel(kind)) text=\"\(row.text)\"")
        }
        #endif
    }

    private static func logExtractedItems(_ items: [ParsedLineItem]) {
        #if DEBUG
        print("[HybridReceiptParser] fallback: extractor produced \(items.count) items")
        for item in items {
            print("  • \(item.name) qty=\(item.quantity) total=\(item.lineTotal)")
        }
        #endif
    }

    #if DEBUG
    private static func kindLabel(_ kind: ReceiptColumnDetector.RowKind) -> String {
        switch kind {
        case .noise:        return "noise"
        case .anchorTotal:  return "anchorTotal"
        case .item:         return "item"
        case .namePart:     return "namePart"
        case .pricePart:    return "pricePart"
        }
    }
    #endif

    // MARK: - Telemetry & pool-stats hops

    /// Hops to the main actor to write the pool snapshot. We do this in a
    /// helper so callers can `await` once with no other ceremony.
    @MainActor
    private static func recordPoolStats(remaining: Int, low: Bool) {
        AISettings.shared.recordPoolStats(remaining: remaining, low: low)
    }

    @MainActor
    private static func recordCloudError(_ message: String) {
        AISettings.shared.recordCloudError(message)
    }

    @MainActor
    private static func recordTelemetry(
        tier: ParseTelemetry.Tier,
        provider: String?,
        receipt: ParsedReceipt,
        startedAt: Date
    ) {
        let latencyMs = Int(Date().timeIntervalSince(startedAt) * 1000)
        let event = ParseTelemetry.Event(
            tier: tier,
            provider: provider,
            itemCount: receipt.items.count,
            hadTotal: (receipt.totalAmount ?? 0) > 0,
            latencyMs: latencyMs
        )
        ParseTelemetry.shared.record(event)
    }

    // MARK: - Cross-check

    /// True when the sum of `items[].lineTotal` matches `grandTotal` within
    /// `max(1%, 0.50)`. When the receipt has no `totalAmount` we treat the
    /// check as passing — there's nothing to compare against.
    static func totalsMatch(in parsed: ParsedReceipt) -> Bool {
        guard let grand = parsed.totalAmount, grand > 0 else { return true }
        let sum = parsed.items.reduce(0.0) { $0 + $1.lineTotal }
        return abs(sum - grand) <= tolerance(for: grand)
    }

    private static func tolerance(for grandTotal: Double) -> Double {
        max(grandTotal * 0.01, 0.5)
    }

    // MARK: - Post-processing

    /// Cleaning passes over a read receipt, cloud model or OCR fallback:
    ///
    /// 1. **Filter** lines whose name matches the multi-language non-product
    ///    blacklist (`Total`, `VAT`, `Card *1234`, …). Models still emit
    ///    these now and then; the regex parser picks them up because they
    ///    look item-shaped. On a model's items the blacklist alone is not
    ///    enough to drop a line — see `flaggedLinesToDrop`.
    ///
    /// 2. **Normalize discounts** — a line is treated as a discount only
    ///    when it actually REDUCES the total. A name keyword alone is a
    ///    WEAK signal: a positively-priced line whose name merely contains
    ///    a marketing word ("Super Deal", "Combo Menu", "Promo Box") is a
    ///    regular product the customer paid for, never a deduction. So we
    ///    only force a discount-named line negative when its printed amount
    ///    is already non-positive (the model emitted `Discount -5,00`, or
    ///    `Discount 5,00` with no sign — there the keyword resolves the
    ///    ambiguous sign). A discount-named line with a clearly POSITIVE
    ///    amount is left as a positive `.item`; we trust the printed sign
    ///    over the name.
    ///
    /// 3. **Prune** trailing lines that push `Σitems` above `grandTotal` and
    ///    explain the excess exactly — a total or payment line that got
    ///    past the blacklist (see `pruneOverstuffedItems`).
    ///
    /// - Parameters:
    ///   - totalIsChecksum: `parsed` is a whole receipt, so its items should
    ///     add up to its printed total. False for one band of a tall
    ///     receipt, one photo of several, and the OCR fallback (which reads
    ///     no total): there the total decides nothing and nothing is pruned.
    ///   - readByModel: the items were picked by a vision model. False for
    ///     the OCR fallback, where a blacklisted name is dropped outright,
    ///     as its row filter does.
    static func postProcess(
        _ parsed: ParsedReceipt,
        totalIsChecksum: Bool = true,
        readByModel: Bool = true
    ) -> ParsedReceipt {
        // Normalise names BEFORE classification/merge: strip the fiscal
        // code/unit/tax-category suffix some EU/Balkan printers append
        // (see `normalizingFiscalSuffix`). Two failures this prevents:
        //   1. the embedded code reads as a phone number to
        //      `ReceiptLineFilter` and the real item is dropped;
        //   2. one tiled band emits the verbose form while the next emits
        //      the clean name, so the seam-dedup sees different strings
        //      and keeps both → false duplicates.
        let normalizedInput = parsed.items.map(Self.normalizingFiscalSuffix)
        var droppedByFilter: [String] = []
        var candidates: [ReceiptItem] = []
        // Positions in `candidates` of lines the blacklist flags but a
        // model read as items: decided together below.
        var flagged: [Int] = []
        for item in normalizedInput {
            switch ReceiptLineFilter.classify(item.name) {
            case .keep, .fee:
                // Fee rows are kept (positive sign — they ADD to the
                // total) so the split-by-items calculator can distribute
                // them proportionally. Tip / gratuity lines now also land
                // in `.keep` (tips are no longer auto-detected) and are
                // likewise kept as regular items. `ReceiptItem.kind`
                // re-derives the classification via the same
                // `ReceiptLineFilter.classify` call, so we don't need to
                // stash the verdict on the row itself.
                candidates.append(item)
            case .discount:
                // Sign beats name. If the line is already printed with a
                // POSITIVE amount it's a real product the customer paid for
                // — even when its name carries a marketing word like "deal"
                // / "combo" / "promo" (e.g. a meal-deal whose components
                // print at 0.00 while the combo line carries the price).
                // Keep it as a positive item; do NOT subtract it from the
                // total. Only a non-positive amount (an explicit negative
                // discount, or a sign-less keyword line where the name is
                // the only available signal) gets forced negative.
                candidates.append(item.lineTotal > 0 ? item : Self.normalizeDiscount(item))
            case .skipNonProduct, .anchorTotal:
                // Tax / VAT lines are store-side metadata, never a
                // buyer-tracked expense: dropped whoever read them.
                if !readByModel || ReceiptLineFilter.isTaxLine(item.name) {
                    droppedByFilter.append(item.name)
                } else {
                    flagged.append(candidates.count)
                    candidates.append(item)
                }
            }
        }
        let notProducts = Self.flaggedLinesToDrop(
            in: candidates,
            flagged: flagged,
            grandTotal: parsed.totalAmount,
            totalIsChecksum: totalIsChecksum
        )
        droppedByFilter += notProducts.sorted().map { candidates[$0].name }
        let filteredItems = candidates.enumerated()
            .filter { !notProducts.contains($0.offset) }
            .map(\.element)
        // Defense-in-depth: even with backend `sanitizeDiscountSemantics`
        // and the prompt's "single line is never a discount" rule, the LLM
        // very occasionally still emits a one-line subscription receipt
        // with a negative total (e.g. OPENAI *CHATGPT SUBSCR as -20 USD).
        // Flip such cases here so the iOS UI never shows the nonsense
        // state regardless of which provider answered.
        let signCorrected = correctNonsensicalDiscounts(filteredItems)
        let prunedItems = totalIsChecksum
            ? pruneOverstuffedItems(signCorrected, grandTotal: parsed.totalAmount)
            : signCorrected
        #if DEBUG
        // Diagnostic for the "receipt parses N of M items" class of
        // issues. Surfaces in Xcode console (visible in the Debug
        // build the developer runs locally). Shows where in the
        // pipeline items get dropped so we can distinguish
        // truncation (provider) from over-filter (this file).
        let droppedByPrune = signCorrected.count - prunedItems.count
        let sumBeforePrune = signCorrected.reduce(0.0) { $0 + $1.lineTotal }
        let sumAfterPrune = prunedItems.reduce(0.0) { $0 + $1.lineTotal }
        if !droppedByFilter.isEmpty || droppedByPrune > 0 {
            let prunedNames = Set(signCorrected.map(\.name))
                .subtracting(Set(prunedItems.map(\.name)))
            print(
                """
                [HybridReceiptParser.postProcess]
                  raw_from_backend: \(parsed.items.count)
                  dropped_by_filter: \(droppedByFilter.count) → \(droppedByFilter)
                  after_filter: \(filteredItems.count)
                  dropped_by_prune: \(droppedByPrune) → \(prunedNames)
                  after_prune: \(prunedItems.count)
                  grand_total: \(parsed.totalAmount ?? 0)
                  sum_before_prune: \(sumBeforePrune)
                  sum_after_prune: \(sumAfterPrune)
                """
            )
        }
        #endif
        return ParsedReceipt(
            storeName: parsed.storeName,
            date: parsed.date,
            items: prunedItems,
            totalAmount: parsed.totalAmount,
            currency: parsed.currency,
            suggestedCategory: parsed.suggestedCategory
        )
    }

    /// Which of the lines a model read as items but the non-product
    /// blacklist flags (`flagged`, positions in `items`) are not products.
    ///
    /// The blacklist was written for raw OCR lines. On a model's item names
    /// it also hits products that contain a label's word — "Colgate Total",
    /// "Table salt", "Gift card", "Merci", "Supa od mesa" — and dropping on
    /// the word alone removed a bought item from an otherwise right read,
    /// with nothing to show for it. A flagged line now goes only when it
    /// reads as a label:
    ///
    /// - nothing but the label's words in its name (`isBareLabel`), or
    /// - an amount as large as the whole receipt (a total or payment line
    ///   with more words: "Card payment", "Balance due").
    ///
    /// Where the receipt's own total is a checksum it decides instead: the
    /// reading of the flagged lines under which the items add up to it. So
    /// a one-word product ("Ticket", "Merci") stays when the total needs
    /// it, and a label with extra words ("Change due") goes when the
    /// receipt adds up without it.
    static func flaggedLinesToDrop(
        in items: [ReceiptItem],
        flagged: [Int],
        grandTotal: Double?,
        totalIsChecksum: Bool
    ) -> Set<Int> {
        guard !flagged.isEmpty else { return [] }
        let total = grandTotal.flatMap { $0 > 0 ? $0 : nil }
        let byLooks = Set(flagged.filter { index in
            if ReceiptLineFilter.isBareLabel(items[index].name) { return true }
            guard let total else { return false }
            return items[index].lineTotal >= total - tolerance(for: total)
        })
        // Every reading of up to 10 flagged lines is tried (1024 at most);
        // receipts have one or two.
        guard totalIsChecksum, let total, flagged.count <= 10 else { return byLooks }

        let flaggedSet = Set(flagged)
        let othersSum = items.indices
            .filter { !flaggedSet.contains($0) }
            .reduce(0.0) { $0 + items[$1].lineTotal }
        // The reading closest to the total, among those that add up to it;
        // between equally close ones, the one that agrees with the looks.
        var best: (drop: Set<Int>, gap: Double, agreement: Int)?
        for mask in 0..<(1 << flagged.count) {
            var sum = othersSum
            var drop: Set<Int> = []
            for (bit, index) in flagged.enumerated() {
                if mask & (1 << bit) != 0 {
                    sum += items[index].lineTotal
                } else {
                    drop.insert(index)
                }
            }
            let gap = abs(sum - total)
            guard gap <= tolerance(for: total) else { continue }
            let agreement = flagged.filter { drop.contains($0) == byLooks.contains($0) }.count
            if let current = best {
                let closer = gap < current.gap - centEpsilon
                let asClose = abs(gap - current.gap) <= centEpsilon
                guard closer || (asClose && agreement > current.agreement) else { continue }
            }
            best = (drop, gap, agreement)
        }
        return best?.drop ?? byLooks
    }

    /// Two amounts this close are the same amount.
    private static let centEpsilon = 0.011

    /// Matches a trailing fiscal code/unit/tax-category suffix that some
    /// EU/Balkan fiscal printers append to product names, e.g. the
    /// "/KOM/9004375 (Б)" in "Nutella sladoled/KOM/9004375 (Б)" or the
    /// "/0082531 (E)" in "Paprika Mix, süß/0082531 (E)". Anchored to the
    /// END and requires the FULL shape — a slash-delimited 4+ digit code
    /// immediately followed by a single-letter tax marker in parens — so
    /// ordinary names that merely contain a slash ("5/8 bolt") or a
    /// trailing "(X)" ("Vitamin C (E)") are never touched.
    private static let fiscalSuffixRegex = try? NSRegularExpression(
        pattern: #"\s*/(?:\p{L}{1,5}/)?\d{4,}\s*\(\s*\p{L}\s*\)\s*$"#,
        options: []
    )

    /// Strip the fiscal suffix matched by `fiscalSuffixRegex`, preserving
    /// every other field. Returns the item unchanged when there's no such
    /// suffix or when stripping would blank the name. Runs first in
    /// `postProcess` so the cleaned name is what gets classified, merged,
    /// and shown to the user.
    static func normalizingFiscalSuffix(_ item: ReceiptItem) -> ReceiptItem {
        guard let regex = fiscalSuffixRegex else { return item }
        let name = item.name
        let full = NSRange(name.startIndex..., in: name)
        guard let match = regex.firstMatch(in: name, options: [], range: full),
              let matchRange = Range(match.range, in: name) else { return item }
        let cleaned = String(name[..<matchRange.lowerBound])
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty else { return item }
        return ReceiptItem(
            name: cleaned,
            quantity: item.quantity,
            price: item.price,
            total: item.total,
            assignedParticipantIDs: item.assignedParticipantIDs,
            persistedID: item.persistedID,
            transactionID: item.transactionID,
            syncID: item.syncID,
            position: item.position,
            lastModified: item.lastModified
        )
    }

    /// Mirrors the backend's `sanitizeDiscountSemantics`: enforces the
    /// invariant "a receipt where every line is negative cannot be all
    /// discount". Two cases handled:
    ///
    ///   • single item with negative total → flip to positive
    ///   • all items negative → flip every line
    ///
    /// We don't touch a multi-item receipt that has at least one positive
    /// line: there a negative item is a legitimate deduction (the prompt's
    /// keyword filter already classified it correctly upstream).
    private static func correctNonsensicalDiscounts(_ items: [ReceiptItem]) -> [ReceiptItem] {
        guard !items.isEmpty else { return items }
        if items.count == 1 {
            return items[0].lineTotal < 0 ? [flipSign(items[0])] : items
        }
        let allNegative = items.allSatisfy { $0.lineTotal < 0 }
        if allNegative {
            return items.map(flipSign)
        }
        return items
    }

    /// Returns the item with `total` and `price` flipped to their absolute
    /// values, preserving every persistence field. Used by the discount-
    /// sanity guard above.
    private static func flipSign(_ item: ReceiptItem) -> ReceiptItem {
        ReceiptItem(
            name: item.name,
            quantity: item.quantity,
            price: item.price.map(abs),
            total: item.total.map(abs),
            persistedID: item.persistedID,
            transactionID: item.transactionID,
            syncID: item.syncID,
            position: item.position,
            lastModified: item.lastModified
        )
    }

    /// Returns the item with its `total` and `price` forced negative so the
    /// downstream prune/sum maths treats it as a deduction.
    ///
    /// IMPORTANT: callers must only invoke this for lines whose amount is
    /// NOT positive (see the `.discount` branch in `postProcess`). A
    /// positively-priced line that merely contains a discount keyword in its
    /// name ("Super Deal", "Combo Menu") is a regular product, NOT a
    /// deduction — negating it here would break the receipt's totals. This
    /// helper exists for the genuinely sign-less case ("Discount 5,00" with
    /// no minus) and the already-negative case, where forcing the sign is
    /// safe and correct.
    private static func normalizeDiscount(_ item: ReceiptItem) -> ReceiptItem {
        let absTotal = abs(item.total ?? 0)
        let absPrice = abs(item.price ?? 0)
        // If both are zero (e.g., model gave only a name) we still keep the
        // item but with zero values — the user can fix it in review.
        return ReceiptItem(
            name: item.name,
            quantity: item.quantity,
            price: absPrice > 0 ? -absPrice : item.price,
            total: absTotal > 0 ? -absTotal : item.total,
            persistedID: item.persistedID,
            transactionID: item.transactionID,
            syncID: item.syncID,
            position: item.position,
            lastModified: item.lastModified
        )
    }

    /// Removes trailing lines that are not items: a grand total, a payment
    /// or a change line in a language the blacklist doesn't know. Such
    /// lines sit under the items and carry printed amounts, so taking them
    /// out leaves the items adding up to the printed total.
    ///
    /// A line is only ever removed on that evidence — one of the last
    /// `prunableTailLines` positive lines, and the rest adds up to the
    /// total to the cent afterwards (or within the usual tolerance when the
    /// removed line is as large as the whole receipt: a total or cash line
    /// on a receipt rounded for cash). When no trailing line explains the
    /// excess, everything stays and the review screen shows the mismatch.
    ///
    /// This used to drop, one after another, whichever item's price was
    /// closest to the excess, as long as the gap shrank. An excess is far
    /// more often a misread price, a unit price taken for a line total or a
    /// discount the model didn't carry than a stray line, and then it
    /// deleted bought items to make the sum fit — the "one item is missing
    /// from a simple receipt" reports, often with no mismatch left to warn
    /// about it.
    ///
    /// Discount lines (negative `lineTotal`) are never candidates —
    /// removing one would *raise* the sum.
    static func pruneOverstuffedItems(
        _ items: [ReceiptItem],
        grandTotal: Double?
    ) -> [ReceiptItem] {
        guard let grand = grandTotal, grand > 0 else { return items }
        let sum = items.reduce(0.0) { $0 + $1.lineTotal }
        let slack = tolerance(for: grand)
        guard sum - grand > slack else { return items }
        // When the items' sum dramatically exceeds the grand total (more
        // than 3×), the likely root cause is the LLM misreading the
        // receipt's total — a 43-item Serbian grocery shop summing to
        // 11500 RSD observed as `grand_total: 1243.86` because Gemini
        // parsed "11.243,86" as "1.243,86". Nothing is removed against a
        // total like that; the user sees the mismatch in the editor and
        // can fix the total.
        if sum > grand * 3 {
            #if DEBUG
            print(
                "[HybridReceiptParser.pruneOverstuffedItems] " +
                "skipping prune: items_sum \(sum) " +
                "exceeds 3× grand_total (\(grand)) — total likely " +
                "misread by the LLM"
            )
            #endif
            return items
        }
        let tail = Array(items.indices.filter { items[$0].lineTotal > 0 }.suffix(prunableTailLines))
        // Fewest lines first; then the closest fit; then the later lines.
        var best: (drop: [Int], gap: Double)?
        for mask in 1..<(1 << tail.count) {
            let drop = tail.enumerated().filter { mask & (1 << $0.offset) != 0 }.map(\.element)
            let removed = drop.reduce(0.0) { $0 + items[$1].lineTotal }
            let gap = abs(sum - removed - grand)
            let dropsTotalSizedLine = drop.contains { items[$0].lineTotal >= grand - slack }
            guard gap <= centEpsilon || (dropsTotalSizedLine && gap <= slack) else { continue }
            if let current = best {
                if drop.count != current.drop.count {
                    guard drop.count < current.drop.count else { continue }
                } else if abs(gap - current.gap) > centEpsilon {
                    guard gap < current.gap else { continue }
                } else {
                    guard drop[0] > current.drop[0] else { continue }
                }
            }
            best = (drop, gap)
        }
        guard let best else { return items }
        let dropped = Set(best.drop)
        return items.enumerated().filter { !dropped.contains($0.offset) }.map(\.element)
    }

    /// How many of the last positive lines `pruneOverstuffedItems` looks
    /// at: a total and the payment lines under it, with room to spare.
    private static let prunableTailLines = 4
}

// MARK: - Convenience

extension HybridReceiptParser.CloudParseConfig {
    /// Pulls the URL from `AISettings`, the categories from the supplied
    /// store, and the locale from `Locale.current`. Returns `nil` when cloud
    /// is disabled or unconfigured — callers pass that `nil` straight into
    /// `parse(image:cloudConfig:)` for the local-only path.
    @MainActor
    static func current(categoryStore: CategoryStore) -> HybridReceiptParser.CloudParseConfig? {
        guard let url = AISettings.shared.resolvedBackendURL else { return nil }
        // Send only the reserved category set (General + 18 defaults).
        // The LLM picks from this stable baseline so receipt scans
        // never auto-tag transactions with the user's niche custom
        // categories; the user's "most frequent" default logic still
        // takes over for the manual flow.
        let categories = categoryStore.reservedCategories.map {
            CategoryHint(name: $0.title, emoji: $0.emoji)
        }
        return HybridReceiptParser.CloudParseConfig(
            backendURL: url,
            categories: categories,
            localeIdentifier: Locale.current.identifier
        )
    }
}
