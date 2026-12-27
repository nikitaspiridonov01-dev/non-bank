import { describe, expect, it } from "vitest";
import { type CloudArt, PERCH, cloudOf } from "../src/lib/cloud.ts";

const LETTERS: Record<keyof CloudArt, string> = { light: "l", body: "b", shade: "s", before: "p" };

/** The squares of a cloud, read back from its paths, a letter for each tone. No square is painted twice. */
function squares(art: CloudArt, wide: number, tall: number): string[] {
  const grid = Array.from({ length: tall }, () => new Array<string>(wide).fill("."));
  for (const [part, path] of Object.entries(art) as [keyof CloudArt, string][]) {
    for (const [, x, y, run] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < Number(run); i += 1) {
      expect(grid[Number(y)]![Number(x) + i], `${x} ${y}`).toBe(".");
      grid[Number(y)]![Number(x) + i] = LETTERS[part];
    }
  }
  return grid.map((row) => row.join(""));
}

describe("a cloud out of puffs", () => {
  it("is lit along its top and in the shade at its flat foot, one puff of which is a piece of its own", () => {
    expect(squares(cloudOf({ wide: 14, tall: 7, body: [[5, 4, 5, 4], [10, 5, 4, 3]], shade: [[7, 8, 7, 3]], before: [7, 8, 2, 4] }), 14, 7)).toEqual([
      "...llll.......",
      ".llbbbbll.....",
      "lbbbbbbbblll..",
      "bbbbbbbbbbbbl.",
      "bbbbbbppbbbbbl",
      "bbbssppppssbbb",
      ".ssssppppssss.",
    ]);
  });

  const grid = squares(cloudOf(PERCH), PERCH.wide, PERCH.tall);

  it("no sky is seen through the one the cat stands in", () => {
    const seen = grid.map((row) => [...row]);
    // The sky comes in from the edges, wherever it can get.
    const open = seen.flatMap((row, y) => row.flatMap((_, x) => (x === 0 || y === 0 || x === PERCH.wide - 1 || y === PERCH.tall - 1 ? [[x, y] as const] : [])));
    while (open.length > 0) {
      const [x, y] = open.pop()!;
      if (seen[y]?.[x] !== ".") continue;
      seen[y]![x] = " ";
      open.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]);
    }
    expect(seen.flat().includes(".")).toBe(false);
  });

  it("is of one tone where what either side comes to is written on it", () => {
    // Ten squares to either side of the middle belong to the cat. The words begin there, the longest of them twenty squares wide, and under them stands the sum, which can be longer.
    for (const [rows, wide] of [[[3, 4, 5], 20], [[6, 7, 8, 9, 10, 11], 24]] as const) {
      for (const y of rows) expect([grid[y]!.slice(32 - wide, 32), grid[y]!.slice(52, 52 + wide)], `row ${y}`).toEqual(["b".repeat(wide), "b".repeat(wide)]);
    }
  });
});
