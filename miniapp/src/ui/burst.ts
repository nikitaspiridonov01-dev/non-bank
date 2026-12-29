/** How they fall, and how much of their speed sideways the air takes, each second. */
const [FALL, AIR] = [1100, 1.6];
/** The way of a bit is told the browser at so many points: between them it goes straight on. */
const POINTS = 9;

/**
 * A few bits fly every way and not far. The browser moves them by itself:
 * something was chosen when they fly, and the page is busy with what
 * follows from that.
 */
function pop(x: number, y: number, colors: readonly string[], count: number): void {
  const around = document.createElement("div");
  around.style.cssText = `position:fixed;left:${x}px;top:${y}px;pointer-events:none;z-index:99`;
  document.body.append(around);
  for (let i = 0; i < count; i += 1) {
    const [angle, speed, life, bit] = [Math.random() * Math.PI * 2, 160 + Math.random() * 240, 0.45 + Math.random() * 0.3, document.createElement("i")];
    const size = 5 * (1 + Math.floor(Math.random() * 2));
    bit.style.cssText = `position:absolute;width:${size}px;height:${size}px;background:${colors[Math.floor(Math.random() * colors.length)]}`;
    around.append(bit);
    const way = Array.from({ length: POINTS }, (_, k) => {
      const t = (life * k) / (POINTS - 1);
      const [dx, dy] = [(Math.cos(angle) * speed * (1 - Math.exp(-AIR * t))) / AIR, Math.sin(angle) * speed * t + (FALL * t * t) / 2];
      return { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`, opacity: Math.min(1, (life - t) * 3) };
    });
    bit.animate(way, { duration: life * 1000, fill: "forwards" });
  }
  setTimeout(() => around.remove(), 800);
}

/** Pixel confetti from a point of the page: a shower by default, or a few bits for a small pop. */
export function burst(x: number, y: number, colors = ["#f18a4d", "#cfbdf5", "#6e46b4", "#ffd166", "#5fc48f"], count = 90): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (count < 40) return pop(x, y, colors, count);
  const canvas = document.createElement("canvas");
  const ratio = Math.min(devicePixelRatio, 2);
  canvas.width = innerWidth * ratio;
  canvas.height = innerHeight * ratio;
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99";
  document.body.append(canvas);
  const context = canvas.getContext("2d");
  if (!context) return canvas.remove();
  context.scale(ratio, ratio);

  // It goes up and falls.
  const bits = Array.from({ length: count }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const speed = 260 + Math.random() * 520;
    return {
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      // Whole multiples of one size, like the pixels of the cats.
      size: 5 * (1 + Math.floor(Math.random() * 2)), color: colors[Math.floor(Math.random() * colors.length)]!, life: 1.1 + Math.random() * 0.7,
    };
  });
  let before = performance.now();
  let age = 0;
  const step = (now: number) => {
    const dt = Math.min((now - before) / 1000, 0.05);
    before = now;
    age += dt;
    context.clearRect(0, 0, innerWidth, innerHeight);
    let alive = false;
    for (const bit of bits) {
      if (age > bit.life) continue;
      alive = true;
      bit.vy += FALL * dt;
      bit.vx *= 1 - AIR * dt;
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      context.globalAlpha = Math.min(1, (bit.life - age) * 3);
      context.fillStyle = bit.color;
      context.fillRect(Math.round(bit.x / 2) * 2, Math.round(bit.y / 2) * 2, bit.size, bit.size);
    }
    if (alive) requestAnimationFrame(step);
    else canvas.remove();
  };
  requestAnimationFrame(step);
}
