import { expect, it } from "vitest";
import { type Cat, pixelCat } from "../src/index.ts";

/** One letter per color in order of appearance, dots for the background. */
function draw({ grid }: Cat): { picture: string; colors: string[] } {
  const colors: string[] = [];
  const picture = grid.map((row) => row.map((pixel) => {
    if (!pixel) return ".";
    if (!colors.includes(pixel.color)) colors.push(pixel.color);
    return "abcdefgh"[colors.indexOf(pixel.color)];
  }).join("")).join("\n");
  return { picture, colors };
}

it("draws the cat the iPhone app draws for the same id", () => {
  expect(draw(pixelCat("amber-lynx-7K2D"))).toMatchInlineSnapshot(`
    {
      "colors": [
        "#5962e3",
        "#1f29b7",
        "#82f882",
        "#e3b787",
        "#e5ccdd",
      ],
      "picture": "..aa..aa..
    ..aa..aa..
    ..aaaaaa..
    ..abaaba..
    .baaccaab.
    ..dddddd..
    ..aaeeaaa.
    ..aeeeeaaa
    ...aaaa..a
    ..........",
    }
  `);
  expect(pixelCat("amber-lynx-7K2D").background).toMatchInlineSnapshot(`"#231d15"`);
});

it("knows the parts that move, and keeps shades of grey for people who haven't joined", () => {
  const parts = (cat: Cat, part: string) => cat.grid.flat().filter((pixel) => pixel?.part === part).length;
  for (const id of ["u1001", "u1002", "p0000000a", "brave-otter-91XQ", ""]) {
    const cat = pixelCat(id);
    expect(parts(cat, "tail")).toBe(4);
    expect([2, 4]).toContain(parts(cat, "eye"));
    expect([2, 4]).toContain(parts(cat, "whisker"));
    for (const pixel of pixelCat(id, true).grid.flat()) {
      if (pixel) expect(pixel.color).toMatch(/^#(..)\1\1$/);
    }
  }
  expect(pixelCat("u1001")).toEqual(pixelCat("u1001"));
  expect(pixelCat("u1001")).not.toEqual(pixelCat("u1002"));
});
