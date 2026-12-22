import { type SplitLine, categoryByTitle, isCurrency, toMinor } from "@nonbank/core";
import {
  type ParsedReceipt, type ScanOperations, type ScanResult, ReceiptReadError, decodeResponse, itemKind, lineTotal, mergePhotos, requestFields, scanReceipt,
} from "@nonbank/core/receipt";
import type { Scan, ScanHints, Scanned } from "../data/store.ts";
import { type Picture, downscaled, jpeg, openPhoto, tallBands } from "./picture.ts";

/** Sends the form of `/v1/parse-receipt` and adds who is asking. */
export type Upload = (form: FormData) => Promise<Response>;

/** Reads photos of one receipt; see packages/core/src/receipt/scan.ts for how. */
export function scanner(upload: Upload): Scan {
  return async (photos, hints) => {
    const operations: ScanOperations<Picture> = {
      read: async (picture, { band, exclude, maxSide }) => {
        const form = new FormData();
        const fields = requestFields({
          band, exclude, locale: navigator.language,
          categories: hints.categories.map(({ title, emoji }) => ({ name: title, emoji })),
        });
        for (const [name, value] of Object.entries(fields)) form.set(name, value);
        form.set("image", await jpeg(picture, maxSide), "receipt.jpg");
        const response = await upload(form).catch((cause: unknown) => {
          throw new ReceiptReadError("network", { cause });
        });
        return decodeResponse(response.status, await response.text());
      },
      tallBands,
      // Finding the receipt in a wide photo is still to come; until then such a photo is read whole.
      framed: () => null,
      downscaled,
    };

    const results: ScanResult[] = [];
    let failure: unknown = null;
    for (const photo of photos) {
      try {
        results.push(await scanReceipt(await openPhoto(photo), operations, { wholeReceipt: photos.length === 1 }));
      } catch (error) {
        failure ??= error;
      }
    }
    // One unreadable photo of three still leaves a receipt worth looking at.
    if (results.length === 0) throw failure;
    return toLines(mergePhotos(results).receipt, hints);
  };
}

export function toLines(receipt: ParsedReceipt, { currency: fallback, categories }: ScanHints): Scanned {
  const read = receipt.currency?.trim().toUpperCase();
  const currency = isCurrency(read) ? read : fallback;
  return {
    store: receipt.storeName?.trim() || null,
    currency,
    category: categoryByTitle(receipt.suggestedCategory ?? "", categories) ?? null,
    total: receipt.totalAmount === null ? null : toMinor(receipt.totalAmount, currency),
    lines: receipt.items.map((item): SplitLine => ({
      id: item.id, name: item.name.trim(), amount: toMinor(lineTotal(item), currency), kind: itemKind(item), assignees: [],
      ...(item.quantity !== null && item.quantity !== 1 && item.quantity > 0 ? { quantity: item.quantity } : {}),
    })),
  };
}
