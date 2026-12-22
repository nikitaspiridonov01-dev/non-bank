import { BAND_SHARPENING } from "@nonbank/core/receipt";

const { contrast, radius, amount } = BAND_SHARPENING;
const REACH = Math.ceil(radius * 2);
const KERNEL = gaussian(radius, REACH);

/**
 * Contrast and an unsharp mask, in place, on RGBA pixels: every pixel moves
 * away from the average around it, so thin strokes stand out. The average is
 * taken of the brightness alone: print has no color to sharpen.
 */
export function sharpen(pixels: Uint8ClampedArray, width: number, height: number): void {
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) {
    const p = i * 4;
    pixels[p] = stretch(pixels[p]!);
    pixels[p + 1] = stretch(pixels[p + 1]!);
    pixels[p + 2] = stretch(pixels[p + 2]!);
    light[i] = 0.299 * pixels[p]! + 0.587 * pixels[p + 1]! + 0.114 * pixels[p + 2]!;
  }
  const blurred = blur(blur(light, width, height, 1, width), width, height, width, height);
  for (let i = 0; i < light.length; i++) {
    const p = i * 4;
    const push = amount * (light[i]! - blurred[i]!);
    pixels[p]! += push;
    pixels[p + 1]! += push;
    pixels[p + 2]! += push;
  }
}

const stretch = (value: number) => (value - 128) * contrast + 128;

/** One direction of the blur: `step` is 1 along rows and the width along columns, `length` the pixels in that direction. */
function blur(from: Float32Array, width: number, height: number, step: number, length: number): Float32Array {
  const to = new Float32Array(from.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const place = step === 1 ? x : y;
      let sum = KERNEL[0]! * from[i]!;
      for (let k = 1; k <= REACH; k++) {
        // Past the edge the picture goes on as its last pixel.
        sum += KERNEL[k]! * (from[i - step * Math.min(k, place)]! + from[i + step * Math.min(k, length - 1 - place)]!);
      }
      to[i] = sum;
    }
  }
  return to;
}

/** The middle and one side of a bell curve that adds up to one. */
function gaussian(sigma: number, reach: number): Float32Array {
  const side = Float32Array.from({ length: reach + 1 }, (_, k) => Math.exp(-(k * k) / (2 * sigma * sigma)));
  const sum = side.reduce((acc, value, k) => acc + (k === 0 ? value : 2 * value), 0);
  return side.map((value) => value / sum);
}
