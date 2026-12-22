// The pixels of a scan: cutting a photo, resizing it and making it a JPEG.

import {
  type Rect, type Size, BAND_MAX_SIDE, JPEG_STEPS, PHOTO_MAX_SIDE, ReceiptReadError, bandRects, fitWithin,
} from "@nonbank/core/receipt";
import { sharpen } from "./sharpen.ts";

/** A photo or a part of one. Nothing is drawn until it is uploaded. */
export interface Picture {
  readonly image: ImageBitmap;
  readonly area: Rect;
  /** The size to draw it in. */
  readonly size: Size;
  readonly sharp: boolean;
}

/** Turned the way the phone was held. */
export async function openPhoto(file: Blob): Promise<Picture> {
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (cause) {
    throw new ReceiptReadError("badImage", { cause });
  }
  const { width, height } = image;
  return { image, area: { x: 0, y: 0, width, height }, size: { width, height }, sharp: false };
}

/** A tall picture in overlapping bands, each cut at full width; null when it isn't tall. */
export function tallBands({ image, area }: Picture, scale: number): Picture[] | null {
  const rects = bandRects(area);
  return rects && rects.map((rect) => {
    const { width, height } = fitWithin(rect, BAND_MAX_SIDE);
    return {
      image, area: { ...rect, x: area.x + rect.x, y: area.y + rect.y },
      size: { width: Math.round(width * scale), height: Math.round(height * scale) }, sharp: true,
    };
  });
}

export function downscaled(picture: Picture): Picture {
  return { ...picture, size: fitWithin(picture.size) };
}

/** A JPEG small enough for the server, without the photo's place and camera in it. */
export async function jpeg({ image, area, size, sharp }: Picture, maxSide: number = PHOTO_MAX_SIDE): Promise<Blob> {
  const { width, height } = fitWithin(size, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext("2d", { willReadFrequently: sharp });
  if (!context) throw new ReceiptReadError("badImage");
  // Screenshots may be transparent, and JPEG would make that black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  if (sharp) {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    sharpen(pixels.data, canvas.width, canvas.height);
    context.putImageData(pixels, 0, 0);
  }
  try {
    for (const { quality, maxBytes } of JPEG_STEPS) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= maxBytes) return blob;
    }
  } finally {
    // Phones give a page little memory for canvases and free it late.
    canvas.width = canvas.height = 0;
  }
  throw new ReceiptReadError("badImage");
}
