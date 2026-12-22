// Pixel-cat avatars as SVG. The generator is shared with the Mini App; it
// draws the same cat as the iPhone app for the same id, so the avatar on a
// share page is the one people know from the app.

import { CAT_SIZE, pixelCat } from "../../packages/core/src/cat.ts";

/// Build an SVG string for a friend ID. `size` is the rendered pixel
/// size (the SVG itself is unitless; the caller decides the px size in
/// CSS / the `width` attribute we emit).
export function pixelCatSVG(id: string, size: number, blackAndWhite = false): string {
  const cat = pixelCat(id, blackAndWhite);
  const cellSize = size / CAT_SIZE;
  const cornerRadius = size * 0.18;

  const bgRect = `<rect width="${size}" height="${size}" rx="${cornerRadius}" ry="${cornerRadius}" fill="${cat.background}" />`;

  const cellRects: string[] = [];
  cat.grid.forEach((row, y) => row.forEach((pixel, x) => {
    if (!pixel) return;
    // `Math.ceil(cellSize)` matches the Swift Canvas which fills with
    // ceil(cell) — without it, sub-pixel gaps appear between cells
    // because integer-aligned rects don't quite tile a fractional
    // cell width.
    const w = Math.ceil(cellSize);
    cellRects.push(
      `<rect x="${(x * cellSize).toFixed(2)}" y="${(y * cellSize).toFixed(2)}" width="${w}" height="${w}" fill="${pixel.color}" />`,
    );
  }));

  // The clip-path handles rounded corners on the cells when they spill
  // over the rounded background edge. SVG `<clipPath>` is the
  // equivalent of the Swift `context.clip(to: bgPath)`.
  const clip = `r${djb2(id) & 0xFFFFFF}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">
<defs><clipPath id="${clip}"><rect width="${size}" height="${size}" rx="${cornerRadius}" ry="${cornerRadius}" /></clipPath></defs>
${bgRect}
<g clip-path="url(#${clip})">${cellRects.join("")}</g>
</svg>`;
}

/// Tells the clip paths of several cats on one page apart.
function djb2(text: string): number {
  let hash = 5381;
  for (const char of text) hash = (Math.imul(31, hash) + char.codePointAt(0)!) | 0;
  return Math.abs(hash);
}
