import { describe, expect, it } from "vitest";
import { type CloudArt, type CloudTone, PERCH, cloudOf } from "../src/lib/cloud.ts";

/** The squares of a cloud, read back from its paths, a letter for each tone. No square is painted twice. */
function squares(arts: readonly CloudArt[], wide: number, tall: number): string[] {
  const grid = Array.from({ length: tall }, () => new Array<string>(wide).fill("."));
  for (const art of arts) for (const [tone, path] of Object.entries(art) as [CloudTone, string][]) {
    for (const [, x, y, run] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < Number(run); i += 1) {
      expect(grid[Number(y)]![Number(x) + i], `${x} ${y}`).toBe(".");
      grid[Number(y)]![Number(x) + i] = tone[0]!;
    }
  }
  return grid.map((row) => row.join(""));
}

describe("a cloud out of puffs", () => {
  it("is lit from above and from the left, and its foot is in the shade", () => {
    expect(squares(cloudOf({ wide: 12, tall: 8, layers: [[[6, 4, 6, 4]]] }), 12, 8)).toEqual([
      "...llllll...",
      ".llbbbbbbll.",
      "lbbbbbbbbbbl",
      "lbbbbbbbbbbb",
      "lbbbbbbbbbbb",
      "sssbbbbbbsss",
      ".ssssssssss.",
      "...ssssss...",
    ]);
  });

  it("has a puff roll before it with a light of its own and shade behind it, as a piece of its own", () => {
    const [behind, before] = cloudOf({ wide: 12, tall: 8, layers: [[[6, 4, 6, 4]], [[6, 6, 3, 2]]] });
    expect(squares([before], 12, 8)).toEqual([
      "............",
      "............",
      "............",
      "............",
      "....llll....",
      "...lbbbbl...",
      "...ssssss...",
      "....ssss....",
    ]);
    expect(squares([behind], 12, 8)).toEqual([
      "...llllll...",
      ".llbbbbbbll.",
      "lbbbddddbbbl",
      "lbbddddddbbb",
      "lbbd....dbbb",
      "sss......sss",
      ".ss......ss.",
      "...s....s...",
    ]);
  });

  it("no sky is seen through the one the cat stands in", () => {
    const grid = squares(cloudOf(PERCH), PERCH.wide, PERCH.tall).map((row) => [...row]);
    // The sky comes in from the edges, wherever it can get.
    const open = grid.flatMap((row, y) => row.flatMap((_, x) => (x === 0 || y === 0 || x === PERCH.wide - 1 || y === PERCH.tall - 1 ? [[x, y] as const] : [])));
    while (open.length > 0) {
      const [x, y] = open.pop()!;
      if (grid[y]?.[x] !== ".") continue;
      grid[y]![x] = " ";
      open.push([x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]);
    }
    expect(grid.flat().includes(".")).toBe(false);
  });
});
