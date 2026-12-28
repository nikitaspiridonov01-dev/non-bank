import { type SplitLine, categoryByTitle, isCurrency, localDay, toMinor } from "@nonbank/core";
import {
  type ParsedReceipt, type ScanOperations, ReceiptReadError, boughtOf, decodeResponse, itemKind, lineTotal, requestFields, scanPhotos,
} from "@nonbank/core/receipt";
import type { Scan, ScanHints, Scanned } from "../data/store.ts";
import { type Picture, downscaled, jpeg, openPhoto, tallBands } from "./picture.ts";

/** Sends the form of `/v1/parse-receipt` and adds who is asking. */
export type Upload = (form: FormData) => Promise<Response>;

/**
 * Reads photos of one receipt; see packages/core/src/receipt/scan.ts for how.
 * `wait`: after how many seconds `upload` gives up, for the server to know
 * how long it may look for a model that answers.
 */
export function scanner(upload: Upload, wait?: number): Scan {
  return async (photos, hints) => {
    const operations: ScanOperations<Picture> = {
      read: async (picture, { band, part, exclude, maxSide }) => {
        const form = new FormData();
        const fields = requestFields({
          band, part, exclude, wait, locale: navigator.language, today: today(),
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

    const opened = await Promise.allSettled(photos.map(openPhoto));
    const pictures = opened.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    // One unreadable photo of three still leaves a receipt worth looking at.
    if (pictures.length === 0) throw opened.find((result) => result.status === "rejected")?.reason;
    return toLines((await scanPhotos(pictures, operations)).receipt, hints);
  };
}

/** The day it is on this phone. */
const today = () => localDay(Date.now() / 1000);

export function toLines(receipt: ParsedReceipt, { currency: fallback, categories }: ScanHints): Scanned {
  const read = receipt.currency?.trim().toUpperCase();
  const currency = isCurrency(read) ? read : fallback;
  return {
    store: receipt.storeName?.trim() || null,
    currency,
    category: categoryByTitle(receipt.suggestedCategory ?? "", categories) ?? null,
    total: receipt.totalAmount === null ? null : toMinor(receipt.totalAmount, currency),
    bought: boughtOf(receipt.date, today()),
    lines: receipt.items.map((item): SplitLine => ({
      id: item.id, name: item.name.trim(), amount: toMinor(lineTotal(item), currency), kind: itemKind(item), assignees: [],
      ...(item.quantity !== null && item.quantity !== 1 && item.quantity > 0 ? { quantity: item.quantity } : {}),
    })),
  };
}
