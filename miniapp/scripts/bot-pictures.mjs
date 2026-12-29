// The pictures of the bot, all drawn here from two scenes and one balloon:
//
//   CHROMIUM=/path/to/chrome node scripts/bot-pictures.mjs [part of a name…]      (needs ffmpeg)
//
//   public/bot/hello.mp4          over the bot's first message; Telegram fetches it from our site (packages/server/src/bot.ts)
//   public/bot/night.png          over an invitation to the app: the other scene (bot-night.mjs). And what stands in
//   public/bot/{app,group}.png    the list of invitations before one is sent (packages/server/src/inline.ts)
//   ../backend/scripts/bot.jpg    the bot's picture: the balloon of the iPhone app's icon, set by backend/scripts/bot.mjs
//   ../docs/bot/link.{gif,png}    the night once more, for a link to the app. Only @BotFather takes this one and what
//   ../docs/bot/description.gif   follows (docs/telegram-bots.md): the first scene for the empty chat, the same as a
//   ../docs/bot/description.png   still picture, and the icon of the screen Telegram shows while the app opens
//   ../docs/bot/loading.svg
//   public/bot/link.mp4           the two that move, as the bot sends them to its owner, who forwards them to @BotFather:
//   public/bot/description.mp4    from a phone or a Mac a GIF gets there as a video or in another size (bot.ts)
//
// They are kept in the repository: run it again when the picture changes.

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { pixelCat } from "../../packages/core/src/cat.ts";
import { FIRE_COLORS, FIRE_SIZE, FLAMES, LOGS, LOGS_AT } from "../../packages/core/src/fire.ts";
import { mix, night } from "./bot-night.mjs";

const file = (path) => fileURLToPath(new URL(path, import.meta.url));
for (const folder of ["../public/bot/", "../../docs/bot/"]) mkdirSync(file(folder), { recursive: true });
/** All of them, or only those asked for. */
const parts = process.argv.slice(2);
const wanted = (target) => parts.length === 0 || parts.some((part) => target.includes(part));

// The balloon of the icon: eight squares by eight, and the light on it.

const BALLOON = "M2 0h4v1h-4zM1 1h6v1h-6zM0 2h8v3h-8zM1 5h6v1h-6zM2 6h4v1h-4zM3 7h2v1h-2z";
const LIGHT = "M2 1h1v1h-1zM1 2h1v1h-1z";
const [ORANGE, PEACH, NIGHT] = ["#f69d5f", "#ffc2a1", "#241a14"];

// The scene: friends on the seesaw throw each other a coin. Whoever has it is
// down, and throws it back. After six seconds all is as it was: it goes round.

const [WIDE, TALL, LONG] = [640, 360, 6];

/** A cat in squares, with what moves apart from the rest. */
function cat(id) {
  const { grid, fur } = pixelCat(id);
  const part = (take) => grid.flatMap((row, y) => row.map((pixel, x) => (pixel && take(pixel) ? `<path fill="${take(pixel)}" d="M${x} ${y}h1v1h-1z"/>` : ""))).join("");
  return `<g class="tail">${part((p) => p.part === "tail" && p.color)}</g>${part((p) => p.part !== "tail" && (p.part === "eye" ? fur : p.color))}<g class="eyes">${part((p) => p.part === "eye" && p.color)}</g>`;
}
/** Who sits where: from the middle of the beam, in pixels. The two at its ends throw the coin. */
const SEATS = [["u82", -216], ["u27", -120], ["u114", 120], ["u45", 216]];
const ME = "u39";

/** The name in squares, as on the picture the app opens with (index.html). */
const NAME = "M.5 0v5m3 0v-5M1 1.5h1m0 1h1M6 .5h2m0 4h-2M5.5 1v3m3 0v-3M10.5 0v5m3 0v-5M11 1.5h1m0 1h1M17.5 0v5M18 .5h2m-2 2h2m-2 2h2M20.5 1v1m0 1v1M22.5 1v4m3 0v-4M23 .5h2m-2 2h2M27.5 0v5m3 0v-5M28 1.5h1m0 1h1M32.5 0v5M35 .5h1m-2 1h1m-2 1h1m0 1h1m0 1h1";
const CLOUDS = ["M3 0h4v1h-4zM1 1h9v1h-9zM0 2h12v1h-12z", "M2 0h3v1h-3zM7 0h4v1h-4zM1 1h12v1h-12zM0 2h15v1h-15z"];
/** From the left: where it is at first, how high, how large its squares are. A row of them moves by one place in the six seconds. */
const FAR = [0, 180, 360, 540].map((x, i) => `<path transform="translate(${x} ${[128, 26, 150, 96][i]}) scale(5)" d="${CLOUDS[i % 2]}"/>`).join("");
const NEAR = [0, 360].map((x, i) => `<path transform="translate(${x} ${[18, 118][i]}) scale(8)" d="${CLOUDS[1]}"/>`).join("");
/** The bank the cat stands on, in squares of eight. */
const BANK = [[0, 1], [40, 2], [104, 1], [144, 0], [176, 1], [216, 2], [264, 3], [376, 2], [432, 1], [480, 2], [528, 1], [576, 2], [616, 1]]
  .map(([x, up], i, all) => `<path d="M${x} ${336 - up * 8}H${all[i + 1]?.[0] ?? WIDE}V360H${x}z"/>`).join("");

/** The sky of the first page in bands: a picture of 256 colours has no other. */
const SKY = Array.from({ length: 18 }, (_, i) => {
  const at = (i + 0.5) / 18;
  return `<path fill="${at < 0.46 ? mix("#cfbdf5", "#bda7ee", at / 0.46) : mix("#bda7ee", "#d6c8f8", (at - 0.46) / 0.54)}" d="M0 ${i * 20}h640v20h-640z"/>`;
}).join("");

const COIN = `<path fill="#c9652b" d="M3 0h5v1h2v2h1v5h-1v2h-2v1h-5v-1h-2v-2h-1v-5h1v-2h2z"/><path fill="#ffb547" d="M3 1h5v1h1v1h1v5h-1v1h-1v1h-5v-1h-1v-1h-1v-5h1v-1h1z"/><path fill="#ffd98a" d="M3 1h4v1h-3v1h-1v1h-1v-2h1z"/><path fill="#c9652b" d="M4 4h1v1h-1zM6 4h1v1h-1zM5 6h1v1h-1z"/>`;

const scene = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE}" height="${TALL}" viewBox="0 0 ${WIDE} ${TALL}" style="display:block" shape-rendering="crispEdges">
  ${SKY}
  <g fill="#e1d5fb"><g id="far" opacity=".55"><g transform="translate(-180)">${FAR}</g><g transform="translate(540)">${FAR}</g></g><g id="near" opacity=".8"><g transform="translate(-360)">${NEAR}</g><g transform="translate(360)">${NEAR}</g></g></g>
  <g id="sign" transform="translate(133 0)">
    <g id="balloon"><path fill="${ORANGE}" transform="scale(8)" d="${BALLOON}"/><path fill="${PEACH}" transform="scale(8)" d="${LIGHT}"/>
      <g fill="#57417f"><path id="knot" d="M28 64h4v10h-4z"/><path id="string" d="M32 74h4v10h-4z"/><path id="end" d="M28 84h4v10h-4z"/></g></g>
    <path fill="none" stroke="#2f1b56" transform="translate(86 42) scale(8)" d="${NAME}"/>
  </g>
  <g fill="#e1d5fb">${BANK}</g>
  <g id="beam" shape-rendering="geometricPrecision"><rect x="-280" y="-18" width="560" height="18" rx="5" fill="#f18a4d"/><path fill="#c9652b" d="M-280 -6h560v1a5 5 0 0 1 -5 5h-550a5 5 0 0 1 -5 -5z"/></g>
  <g id="me">${cat(ME)}</g>
  ${SEATS.map(([id], i) => `<g id="seat${i}">${cat(id)}</g>`).join("")}
  <g id="coin">${COIN}</g>
  <g id="sparks">${Array.from({ length: 12 }, (_, i) => `<path fill="${["#f69d5f", "#ffd98a", "#ffffff", "#7a4fd0", "#7cc36a", "#f06fa0"][i % 6]}" d="M-5 -5h10v10h-10z"/>`).join("")}</g>
</svg>`;

/** Runs in the page: everything where it is at that second. */
function show(seconds) {
  const [TURN, THROW, LAND, TILT, PIVOT] = [3, 0.6, 1.4, 6.5, 226];
  const SEATS = [-216, -120, 120, 216];
  const at = seconds % TURN;
  const back = Math.floor(seconds / TURN) % 2 === 1;
  const soft = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
  /** How the beam stands in the half in which the coin goes to the right. -1: the left end is down. */
  const lean = (at) => (at < THROW ? -1 : at < LAND ? -1 + 0.7 * soft((at - THROW) / (LAND - THROW)) : 1 - 1.3 * Math.exp(-3.4 * (at - LAND)) * Math.cos(8.5 * (at - LAND)));
  const angle = (at) => (TILT * (back ? -lean(at) : lean(at)) * Math.PI) / 180;
  const hop = (from, long, high) => { const k = (at - from) / long; return k <= 0 || k >= 1 ? 0 : 4 * high * k * (1 - k); };
  const press = (from, long, deep) => { const k = (at - from) / long; return k <= 0 || k >= 1 ? 0 : deep * Math.sin(Math.PI * k); };
  const put = (id, transform) => document.getElementById(id).setAttribute("transform", transform);

  const [thrower, catcher] = back ? [3, 0] : [0, 3];
  const sink = press(LAND, 0.24, 7);
  /** Where a cat's feet are, and how much it is pressed together. */
  const seat = (i, at) => {
    const a = angle(at);
    const y = PIVOT - 18 * Math.cos(a) + SEATS[i] * Math.sin(a);
    const x = 320 + SEATS[i] * Math.cos(a) + 18 * Math.sin(a);
    return { x, y };
  };
  const pose = (i) => {
    const { x, y } = seat(i, at);
    const other = i !== catcher && Math.sign(SEATS[i]) !== Math.sign(SEATS[catcher]);
    const up = i === thrower ? hop(THROW, 0.42, 26) + hop(LAND + 0.06, 0.4, 16) : other ? hop(LAND + 0.08, 0.38, 14) : i === catcher ? 0 : hop(LAND + 0.3, 0.3, 6);
    const low = i === thrower ? press(THROW - 0.3, 0.34, 0.2) : i === catcher ? press(LAND - 0.02, 0.26, 0.24) : 0;
    return { x: Math.round(x), y: Math.round(y + sink - up), low };
  };
  const draw = (id, size, { x, y, low }, wag, blink) => {
    const cell = size / 10;
    put(id, `translate(${x - (size / 2) * (1 + low * 0.5)} ${y - size * 0.9 * (1 - low)}) scale(${cell * (1 + low * 0.5)} ${cell * (1 - low)})`);
    const group = document.getElementById(id);
    group.querySelector(".tail").setAttribute("transform", wag ? "translate(0 -1)" : "");
    group.querySelector(".eyes").setAttribute("opacity", blink ? 0 : 1);
  };
  const during = (...spans) => spans.some(([from, to]) => seconds >= from && seconds < to);
  const poses = SEATS.map((_, i) => pose(i));
  draw("seat0", 80, poses[0], during([2.1, 2.3], [2.5, 2.7]), during([2.6, 2.72]));
  draw("seat1", 80, poses[1], during([3.7, 3.9]), during([1.9, 2.02], [4.9, 5.02]));
  draw("seat2", 80, poses[2], during([0.9, 1.1], [1.25, 1.45]), during([0.4, 0.52], [3.3, 3.42]));
  draw("seat3", 80, poses[3], during([5.1, 5.3], [5.5, 5.7]), during([5.55, 5.67]));
  draw("me", 120, { x: 320, y: 340, low: sink / 108 }, during([1.7, 1.95], [2.2, 2.45], [4.7, 4.95]), during([2.35, 2.47], [5.35, 5.47]));
  put("beam", `translate(320 ${PIVOT + sink + 6}) rotate(${(angle(at) * 180) / Math.PI})`);

  // The coin is on the head of whoever has it, and turns over as it flies.
  const head = ({ x, y, low }) => ({ x, y: y - 72 * (1 - low) - 12 });
  const from = head({ ...seat(thrower, THROW), low: 0 }), to = head({ ...seat(catcher, LAND), low: 0 });
  const k = (at - THROW) / (LAND - THROW);
  const coin = k <= 0 ? head(poses[thrower]) : k >= 1 ? head(poses[catcher]) : { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k - 4 * 26 * k * (1 - k) };
  const turned = k <= 0 || k >= 1 ? 1 : Math.max(0.18, Math.abs(Math.cos(k * Math.PI * 3)));
  put("coin", `translate(${Math.round(coin.x) - 18 * turned} ${Math.round(coin.y) - 18}) scale(${(36 / 11) * turned} ${36 / 11})`);

  const age = at - LAND;
  [...document.getElementById("sparks").children].forEach((spark, i) => {
    const way = -Math.PI * (0.08 + (0.84 * i) / 11), speed = 130 + ((i * 53) % 80);
    const size = age < 0 || age > 0.75 ? 0 : 1 - age / 0.75;
    spark.setAttribute("transform", `translate(${Math.round(to.x + Math.cos(way) * speed * age)} ${Math.round(to.y + Math.sin(way) * speed * age + 190 * age * age)}) scale(${size})`);
  });

  const up = Math.round(18 + 4 * Math.sin((seconds / TURN) * 2 * Math.PI));
  put("balloon", `translate(0 ${up})`);
  const sway = Math.sin(((seconds - 0.4) / TURN) * 2 * Math.PI) > 0;
  put("string", `translate(${sway ? 0 : -8})`);
  put("far", `translate(${Math.round((seconds / 6) * 180)})`);
  put("near", `translate(${Math.round((seconds / 6) * 360)})`);
}

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: "chrome" });
/** A page of that size with nothing on it but the picture. */
const drawn = async (width, height, body, deviceScaleFactor = 1) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  await page.setContent(`<body style="margin:0">${body}</body>`);
  return page;
};
/** The two scenes: what is on the page at first, and how it is made to show another second. Both last LONG. */
const SEESAW = { body: scene, turn: (page, seconds) => page.evaluate(show, seconds) };
const FLIGHT = { body: night(0), turn: (page, seconds) => page.evaluate((body) => { document.body.innerHTML = body; }, night(seconds)) };
/** Films a scene, so many pictures a second and points to a pixel, into a file. */
const film = async ({ body, turn }, rate, points, args, target) => {
  if (!wanted(target)) return;
  const page = await drawn(WIDE, TALL, body, points);
  const ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(rate), "-i", "-", ...args, file(target)], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((resolve, reject) => ffmpeg.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${code}`)))));
  for (let i = 0; i < LONG * rate; i += 1) {
    await turn(page, i / rate);
    ffmpeg.stdin.write(await page.screenshot());
  }
  ffmpeg.stdin.end();
  await done;
};

/** The scene as it is at that second. */
const still = async ({ body, turn }, seconds, points, target) => {
  if (!wanted(target)) return;
  const page = await drawn(WIDE, TALL, body, points);
  await turn(page, seconds);
  await page.screenshot({ path: file(target) });
};
/** A square picture of 192 pixels, drawn in squares: `ground` behind, and the paths over it moved and made larger as a whole. */
const small = async (ground, body, target) => {
  if (!wanted(target)) return;
  const page = await drawn(192, 192, `<svg width="192" height="192" viewBox="0 0 192 192" style="display:block" shape-rendering="crispEdges">${ground}${body}</svg>`);
  await page.screenshot({ path: file(target) });
};
/** The fire of a group's page in the evening, with the light around it. */
const FIRE = [...LOGS.map((row, y) => [row, y + LOGS_AT]), ...FLAMES[0].map((row, y) => [row, y])]
  .flatMap(([row, y]) => [...row].map((letter, x) => (letter === "." ? "" : `<path fill="${FIRE_COLORS[letter]}" d="M${x} ${y}h1v1h-1z"/>`))).join("");
const EVENING = `<path fill="#4b2a34" d="M0 0h192v192h-192z"/><path fill="#6b3a38" d="M48 12h96v12h24v24h12v96h-12v24h-24v12h-96v-12h-24v-24h-12v-96h12v-24h24z"/>`
  + `<path fill="#8f4c3b" d="M60 36h72v12h24v24h12v60h-12v24h-24v12h-72v-12h-24v-24h-12v-60h12v-24h24z"/>`;
// The balloon of the icon. On the iPhone it fills a square; Telegram cuts its pictures to a circle, so here it is a fifth smaller, with as much air
// over it as under it: it narrows downwards, so it stands a quarter of its square lower than the middle. Telegram keeps a picture in 640 and in 160
// pixels, and the edges of these squares fall on whole pixels in both.
const photo = async () => {
  if (!wanted("bot.jpg")) return;
  const page = await drawn(640, 640, `<svg width="640" height="640" viewBox="0 0 640 640" style="display:block;background:${NIGHT}" shape-rendering="crispEdges"><g transform="translate(144 156) scale(44)"><path fill="${ORANGE}" d="${BALLOON}"/><path fill="${PEACH}" d="${LIGHT}"/></g></svg>`);
  const ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-i", "-", "-pix_fmt", "yuvj444p", "-q:v", "2", file("../../backend/scripts/bot.jpg")], { stdio: ["pipe", "inherit", "inherit"] });
  ffmpeg.stdin.end(await page.screenshot());
  await new Promise((resolve) => ffmpeg.on("exit", resolve));
};
// One path in one colour, which Telegram gives it: the light is a hole, drawn the other way round so that any rule of filling leaves it empty.
writeFileSync(file("../../docs/bot/loading.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><path d="`
  + "M176 40h160v40h40v40h40v120h-40v40h-40v40h-40v40h-80v-40h-40v-40h-40v-40h-40v-120h40v-40h40zM176 80v40h40v-40zM136 120v40h40v-40z"
  + "M240 360h16v40h-16zM256 400h16v40h-16zM240 440h16v40h-16z"
  + `"/></svg>\n`);

/** Of a film to a picture that moves, with as few colours as it has. */
const MOVING = ["-vf", "split[a][b];[a]palettegen=stats_mode=full:max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle"];
/** Of a film without sound, which is what Telegram calls a GIF. */
const SILENT = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "slow", "-movflags", "+faststart", "-an"];
await Promise.all([
  still(SEESAW, 0.95, 1, "../../docs/bot/description.png"), still(FLIGHT, 0, 1, "../../docs/bot/link.png"), still(FLIGHT, 0, 2, "../public/bot/night.png"), photo(),
  small(`<path fill="${NIGHT}" d="M0 0h192v192h-192z"/>`, `<g transform="translate(44 47) scale(13)"><path fill="${ORANGE}" d="${BALLOON}"/><path fill="${PEACH}" d="${LIGHT}"/></g>`, "../public/bot/app.png"),
  small(EVENING, `<g transform="translate(${(192 - FIRE_SIZE * 10) / 2} 18) scale(10)">${FIRE}</g>`, "../public/bot/group.png"),
  film(SEESAW, 30, 2, [...SILENT, "-crf", "20"], "../public/bot/hello.mp4"),
  film(FLIGHT, 30, 1.5, [...SILENT, "-crf", "16"], "../public/bot/link.mp4"), film(SEESAW, 30, 1.5, [...SILENT, "-crf", "16"], "../public/bot/description.mp4"),
  film(SEESAW, 20, 1, MOVING, "../../docs/bot/description.gif"), film(FLIGHT, 20, 1, MOVING, "../../docs/bot/link.gif"),
]);
await browser.close();
