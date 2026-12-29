// What each coin is called and how it is drawn. Fetched by coins.ts when
// the list of coins is first looked at: it is long, and few need it.

import type { PixelArt } from "@nonbank/core";
import { COIN_NAMES } from "@nonbank/core/coins";
import type { CoinBook } from "./coins.ts";

/** Rows of squares: "." is none, "X" is the colour of the mark, "o" its second tone, and other letters are colours of their own (see `INK`). */
type Glyph = readonly string[];

/**
 * The marks of the coins people know by sight, drawn after their logos in
 * the squares of the cats: a coin of sixteen squares has room for the gist
 * of a logo, not for its curves. A name, then the rows as they look.
 */
const MARKS = `
bitcoin
..X..X..
XXXXXXX.
.XX...XX
.XX...XX
.XXXXXX.
.XX...XX
.XX...XX
.XX...XX
XXXXXXX.
..X..X..

ether
....Xo....
...XXoo...
...XXoo...
..XXXooo..
..XXXooo..
.XXXXoooo.
XXXXXooooo
..XXXooo..
X...Xo...o
.XX....oo.
...XXoo...
....Xo....

tether
XXXXXXXXXX
XXXXXXXXXX
....XX....
.XXXXXXXX.
XX..XX..XX
.XXXXXXXX.
....XX....
....XX....
....XX....
....XX....

dollar
..XX....XX..
.X...XX...X.
X...XXXX...X
X..XX......X
X...XXX....X
X....XXX...X
X......XX..X
X...XXXX...X
.X...XX...X.
..XX....XX..

euro
..XX....XX..
.X...XXX..X.
X...XX..X..X
X..XXXXX...X
X...XX.....X
X...XX.....X
X..XXXXX...X
X...XX..X..X
.X...XXX..X.
..XX....XX..

monerium
....XXXX..
...XX..XX.
..XX......
XXXXXXX...
..XX......
XXXXXXX...
..XX......
...XX..XX.
....XXXX..

global
....XXXX....
..XXXXXXXX..
.XXXXXX...X.
.XXXXX....X.
XXXXX.....XX
XXXX........
XXXX...XXXXX
XXX....XXXXX
.XX...XXXXX.
.XX..XXXXXX.
..XXXXXXXX..
....XXXX....

gram
..XXXXXXXX..
.XXXXXX..XX.
XXXXXX....XX
XXXXXX....XX
.XXXXXX..XX.
..XXXXXXXX..
...XXXXXX...
....XXXX....
.....XX.....

solana
.ggggggggg
ggggggggg.
..........
bbbbbbbbb.
.bbbbbbbbb
..........
.ppppppppp
ppppppppp.

bnb
....XX....
...XXXX...
..XX..XX..
.X..XX..X.
XX.XXXX.XX
XX.XXXX.XX
.X..XX..X.
..XX..XX..
...XXXX...
....XX....

xrp
XX......XX
.XX....XX.
..XX..XX..
...XXXX...
...XXXX...
..XX..XX..
.XX....XX.
XX......XX

tron
XXX.......
X..XXXX...
.X....XXXX
.X...X..X.
..X..X..X.
..X..X.X..
...X.XX...
...XXX....
....XX....
....X.....

doge
.XXXXX..
.XXXXXX.
.XX..XXX
.XX...XX
XXXXX.XX
XXXXX.XX
.XX...XX
.XX..XXX
.XXXXXX.
.XXXXX..

litecoin
..XX....
..XX....
..XX....
..XX.X..
..XXX...
.XXX....
X.XX....
..XX....
..XXXXXX
..XXXXXX

cardano
.....XX.....
............
X..XX..XX..X
...XX..XX...
............
.XX......XX.
.XX......XX.
............
...XX..XX...
X..XX..XX..X
............
.....XX.....

dai
.XXXXXX...
.XX..XXXX.
.XX....XX.
XXXXXXXXXX
.XX....XX.
XXXXXXXXXX
.XX..XXXX.
.XXXXXX...

link
....XX....
..XXXXXX..
XXXX..XXXX
XX......XX
XX......XX
XX......XX
XX......XX
XXXX..XXXX
..XXXXXX..
....XX....

avalanche
....XX....
...XXXX...
...XXXX...
..XXXX....
..XXXX.X..
.XXXX.XXX.
.XXXX.XXX.
XXXXX.XXXX

polkadot
...XXXX...
...XXXX...
XX......XX
XX......XX
..........
..........
XX......XX
XX......XX
...XXXX...
...XXXX...

sui
...XX...
..XXXX..
..X..X..
.XX..XX.
.X.XX.X.
XX...XXX
X..XX..X
XX....XX
.XXXXXX.
..XXXX..

polygon
.......XXXX.
......XX..XX
.XXXX.XX..XX
XX..XXXX..XX
XX..XX.XXXX.
XX..XX......
.XXXX.......

zcash
...XX...
XXXXXXXX
XXXXXXXX
.....XX.
...XXX..
..XXX...
.XX.....
XXXXXXXX
XXXXXXXX
...XX...

infinity
.nnn....bbb.
nn.nn..bb.bb
n...mmpp...b
n...mmpp...b
nn.nn..bb.bb
.nnn....bbb.

frog
.XXX..XXX.
.XkX..XkX.
.XXX..XXX.
..........
..........
.rrrrrrrr.
..rrrrrr..

notcoin
....XX....
...XXXX...
..XXXXXX..
..X.XX.X..
.XX.XX.XX.
.X..XX..X.
XX..XX..XX
XXXXXXXXXX

hedera
XX..XX
XX..XX
XXXXXX
XX..XX
XXXXXX
XX..XX
XX..XX
XX..XX

optimism
.XX..XXX.
X..X.X..X
X..X.X..X
X..X.XXX.
X..X.X...
.XX..X...

aave
..XXXXXX..
.XXXXXXXX.
XXX....XXX
XX......XX
..XX..XX..
..XX..XX..

tezos
..XX....
XXXXXXX.
..XX.XX.
....XX..
...XXXX.
......XX
.XX...XX
..XXXXX.
`;

/**
 * The letters the other coins are marked with: six squares wide and eight
 * tall, the upright strokes two squares thick, as heavy as the squares of
 * the cats. M and W take eight squares: their middle has to fit between two
 * strokes. Laid out as they look, nine to a band, under the line that names
 * them.
 */
const LETTERS = `
ABCDEFGHI
.XXXX. XXXXX. .XXXX. XXXX.. XXXXXX XXXXXX .XXXX. XX..XX XXXXXX
XX..XX XX..XX XX..XX XX.XX. XX.... XX.... XX..XX XX..XX ..XX..
XX..XX XX..XX XX.... XX..XX XX.... XX.... XX.... XX..XX ..XX..
XX..XX XXXXX. XX.... XX..XX XXXXX. XXXXX. XX.... XXXXXX ..XX..
XXXXXX XX..XX XX.... XX..XX XX.... XX.... XX.XXX XX..XX ..XX..
XX..XX XX..XX XX.... XX..XX XX.... XX.... XX..XX XX..XX ..XX..
XX..XX XX..XX XX..XX XX.XX. XX.... XX.... XX..XX XX..XX ..XX..
XX..XX XXXXX. .XXXX. XXXX.. XXXXXX XX.... .XXXX. XX..XX XXXXXX

JKLMNOPQR
..XXXX XX..XX XX.... XX....XX XX..XX .XXXX. XXXXX. .XXXX. XXXXX.
....XX XX.XX. XX.... XXX..XXX XXX.XX XX..XX XX..XX XX..XX XX..XX
....XX XXXX.. XX.... XXXXXXXX XXX.XX XX..XX XX..XX XX..XX XX..XX
....XX XXX... XX.... XX.XX.XX XXXXXX XX..XX XX..XX XX..XX XXXXX.
....XX XXXX.. XX.... XX.XX.XX XX.XXX XX..XX XXXXX. XX..XX XXXX..
XX..XX XX.XX. XX.... XX....XX XX.XXX XX..XX XX.... XX.XXX XX.XX.
XX..XX XX..XX XX.... XX....XX XX..XX XX..XX XX.... XX..XX XX..XX
.XXXX. XX..XX XXXXXX XX....XX XX..XX .XXXX. XX.... .XXXXX XX..XX

STUVWXYZ0
.XXXX. XXXXXX XX..XX XX..XX XX....XX XX..XX XX..XX XXXXXX .XXXX.
XX..XX ..XX.. XX..XX XX..XX XX....XX XX..XX XX..XX ....XX XX..XX
XX.... ..XX.. XX..XX XX..XX XX....XX .XXXX. XX..XX ...XX. XX.XXX
.XXX.. ..XX.. XX..XX XX..XX XX.XX.XX ..XX.. .XXXX. ..XX.. XXXXXX
...XX. ..XX.. XX..XX XX..XX XX.XX.XX ..XX.. ..XX.. .XX... XXX.XX
....XX ..XX.. XX..XX .XXXX. XXXXXXXX .XXXX. ..XX.. XX.... XX..XX
XX..XX ..XX.. XX..XX .XXXX. XXX..XXX XX..XX ..XX.. XX.... XX..XX
.XXXX. ..XX.. .XXXX. ..XX.. XX....XX XX..XX ..XX.. XXXXXX .XXXX.

123456789
..XX.. .XXXX. .XXXX. ...XX. XXXXXX .XXXX. XXXXXX .XXXX. .XXXX.
.XXX.. XX..XX XX..XX ..XXX. XX.... XX..XX ....XX XX..XX XX..XX
XXXX.. ....XX ....XX .XXXX. XX.... XX.... ...XX. XX..XX XX..XX
..XX.. ...XX. ..XXX. XX.XX. XXXXX. XXXXX. ...XX. .XXXX. XX..XX
..XX.. ..XX.. ....XX XXXXXX ....XX XX..XX ..XX.. XX..XX .XXXXX
..XX.. .XX... ....XX ...XX. ....XX XX..XX ..XX.. XX..XX ....XX
..XX.. XX.... XX..XX ...XX. XX..XX XX..XX ..XX.. XX..XX XX..XX
XXXXXX XXXXXX .XXXX. ...XX. .XXXX. .XXXX. ..XX.. .XXXX. .XXXX.
`;

const blocks = (text: string) => text.trim().split("\n\n").map((block) => block.split("\n"));

/** Every mark and every letter, by its name. */
const GLYPHS: ReadonlyMap<string, Glyph> = new Map([
  ...blocks(MARKS).map(([name = "", ...rows]): [string, Glyph] => [name, rows]),
  ...blocks(LETTERS).flatMap(([names = "", ...rows]) => [...names].map((letter, at): [string, Glyph] => [letter, rows.map((row) => row.split(" ")[at] ?? "")])),
]);

/** A coin is sixteen squares across: its rim, its face, and the light on the upper left of the face. */
const SIDE = 16;
const RIM = "M5 0h6v1h2v1h1v1h1v2h1v6h-1v2h-1v1h-1v1h-2v1h-6v-1h-2v-1h-1v-1h-1v-2h-1v-6h1v-2h1v-1h1v-1h2z";
const FACE = "M5 1h6v1h2v1h1v2h1v6h-1v2h-1v1h-2v1h-6v-1h-2v-1h-1v-2h-1v-6h1v-2h1v-1h2z";
const LIGHT = "M5 1h4v1h-4zM3 2h2v1h-2zM2 3h1v2h-1zM1 5h1v2h-1z";

/** The colours of a mark that are its own on every coin: the three bars of Solana, the two loops of the infinity, the eyes and the lips of a frog. */
const INK: Readonly<Record<string, string>> = {
  k: "#17131c", g: "#19f39c", b: "#3aa0e8", p: "#8a4be0", n: "#f26a2e", m: "#dc2a7b", r: "#a2422d",
};

const WHITE = "#ffffff";

/**
 * The coins with a look of their own: the colour of the face as hue,
 * fullness and light, then the mark, one of `MARKS` or a letter other than
 * the one the code gives, then the colour of the mark where it is not
 * white ("k" is the dark of the face, as on gold), and the second tone of
 * a mark that has two. The rest get a hue of their own from their code, and
 * their letter.
 */
const KNOWN: Readonly<Record<string, readonly [hue: number, full: number, light: number, mark?: string, ink?: string, soft?: string]>> = {
  BTC: [33, 93, 54, "bitcoin"], ETH: [228, 16, 92, "ether", "#8c8c96", "#33333c"], USDT: [162, 62, 39, "tether"], USDC: [211, 68, 47, "dollar"],
  GRAM: [205, 89, 56, "gram"], SOL: [258, 30, 10, "solana"], BNB: [42, 92, 48, "bnb"], XRP: [210, 12, 14, "xrp"], TRX: [350, 100, 47, "tron"],
  DOGE: [45, 55, 52, "doge"], LTC: [217, 50, 41, "litecoin"], ADA: [222, 30, 94, "cardano", "#0033ad"],
  DAI: [40, 92, 57, "dai"], EURC: [211, 68, 47, "euro"], USDe: [0, 0, 10, "dollar"], XAUT: [43, 62, 50, "tether"], PAXG: [47, 80, 45],
  PYUSD: [0, 0, 10], FDUSD: [0, 0, 10], TUSD: [223, 100, 55], USDP: [162, 100, 26], EURe: [201, 100, 40, "monerium"], USDG: [84, 48, 17, "global", "#c8e46e"],
  LINK: [224, 71, 51, "link"], AVAX: [357, 77, 58, "avalanche"], DOT: [0, 0, 10, "polkadot"], SUI: [211, 100, 65, "sui"], POL: [266, 100, 50, "polygon"],
  BCH: [89, 55, 50, "bitcoin"], WBTC: [30, 20, 95, "bitcoin", "#f09242"], ETC: [120, 20, 9, "ether", "#3ab83a", "#127a1c"], ZEC: [40, 85, 55, "zcash"],
  ICP: [250, 25, 95, "infinity"], PEPE: [112, 38, 41, "frog"], NOT: [0, 0, 10, "notcoin"], HBAR: [0, 0, 10, "hedera"], OP: [356, 100, 51, "optimism"],
  AAVE: [241, 100, 79, "aave"], XTZ: [215, 100, 50, "tezos"], XMR: [24, 100, 50, "M"],
  NEAR: [158, 100, 46, undefined, "k"], UNI: [331, 100, 94, undefined, "#ff007a"], TAO: [0, 0, 96, undefined, "#17131c"], KAS: [171, 44, 61, undefined, "k"],
  HYPE: [170, 60, 10, undefined, "#97fce4"], ALGO: [215, 40, 10, undefined, "#2fd3c8"], SEI: [36, 60, 90, undefined, "#a3282a"],
  APT: [0, 0, 10], XLM: [0, 0, 10], WLD: [0, 0, 10], ENA: [0, 0, 10], IMX: [0, 0, 10], QNT: [0, 0, 10], IOTA: [0, 0, 10], KSM: [0, 0, 10], AR: [0, 0, 10],
  ONDO: [0, 0, 10], RENDER: [0, 0, 10], DOGS: [0, 0, 10], EGLD: [0, 0, 10], TIA: [270, 20, 10],
  ARB: [212, 37, 21], SHIB: [18, 92, 50], DASH: [204, 100, 45], ATOM: [234, 22, 23], FIL: [206, 100, 50], VET: [247, 66, 59], INJ: [245, 100, 61],
  MKR: [171, 36, 48], LDO: [15, 85, 78, undefined, "k"], CRV: [225, 60, 45], SNX: [191, 100, 45], COMP: [163, 100, 38], GRT: [252, 82, 60],
  SAND: [197, 100, 47], MANA: [349, 100, 59], AXS: [216, 100, 42], CHZ: [350, 99, 40], BONK: [32, 100, 50], FLOKI: [35, 90, 50], TRUMP: [45, 70, 45],
  KCS: [167, 67, 41], CRO: [217, 100, 23], NEO: [159, 100, 40], FLOW: [155, 100, 40], KAVA: [2, 100, 62], ROSE: [204, 100, 48], ENJ: [250, 56, 62],
  DYDX: [241, 100, 70], STX: [245, 100, 64], THETA: [195, 79, 48], ENS: [216, 100, 62], BAT: [19, 100, 50], NEXO: [221, 71, 35], TWT: [211, 57, 47],
  YFI: [212, 100, 45], SUSHI: [332, 94, 62], ZIL: [179, 47, 45], HNT: [238, 100, 64], CAKE: [185, 74, 45], JUP: [164, 60, 22], PYTH: [260, 58, 54],
  RUNE: [150, 100, 36], CELO: [61, 100, 66, undefined, "k"], PENGU: [213, 100, 78, undefined, "k"], WIF: [24, 45, 58], HMSTR: [36, 100, 50],
  CATI: [40, 100, 60, undefined, "k"],
};

/** A number of a code, the same every time: neighbours in the alphabet are far apart in it. */
function hue(code: string): number {
  let sum = 7;
  for (const letter of code) sum = (sum * 31 + letter.charCodeAt(0)) % 360;
  return sum;
}

/**
 * The letter a coin is told by. Its first, but for the coins that are named
 * after the money they follow: of "USDT" and "USDC" it is the last letter
 * that tells them apart.
 */
export function coinLetter(code: string): string {
  const letter = (/^(?:USD|EUR)(.)$/.exec(code)?.[1] ?? code[0] ?? "").toUpperCase();
  return GLYPHS.has(letter) ? letter : "";
}

/** A glyph in the middle of the coin: a path for each of its colours, a run of squares in a row being one stroke of the pen. */
function inked(glyph: Glyph, ink: string, soft: string): [color: string, path: string][] {
  const [left, top] = [Math.floor((SIDE - (glyph[0]?.length ?? 0)) / 2), Math.floor((SIDE - glyph.length) / 2)];
  const paths = new Map<string, string>();
  glyph.forEach((row, y) => {
    for (const run of row.matchAll(/([^.])\1*/g)) {
      const color = run[1] === "X" ? ink : run[1] === "o" ? soft : INK[run[1]!] ?? ink;
      paths.set(color, `${paths.get(color) ?? ""}M${left + run.index} ${top + y}h${run[0].length}v1h-${run[0].length}z`);
    }
  });
  return [...paths];
}

const made = new Map<string, PixelArt>();

function art(code: string): PixelArt {
  let coin = made.get(code);
  if (!coin) {
    const [h, full, light, mark, ink = WHITE, soft] = KNOWN[code] ?? [hue(code), 55, 50];
    const shade = (l: number) => `hsl(${h}, ${full}%, ${l}%)`;
    // A dark coin has a rim lighter than itself: a darker one would be lost on a dark page.
    const dark = light < 30;
    // The mark is white, or dark where white would not be read, or of the colour of its logo.
    const pen = ink === "k" ? shade(Math.min(light, 60) - 42) : ink;
    coin = {
      size: SIDE,
      shapes: [[shade(dark ? light + 24 : light - 20), RIM], [shade(light), FACE], [shade(dark ? light + 10 : Math.min(light + 20, 100)), LIGHT],
        // The second tone of a white mark is the white let through a little.
        ...inked(GLYPHS.get(mark ?? "") ?? GLYPHS.get(coinLetter(code)) ?? [], pen, soft ?? (pen === WHITE ? "#ffffff9e" : pen))],
    };
    made.set(code, coin);
  }
  return coin;
}

export const BOOK: CoinBook = {
  name: (code) => COIN_NAMES[code] ?? code,
  art,
};
