/** Pixel confetti from a point of the page: a shower by default, or a few bits for a small pop. */
export function burst(x: number, y: number, colors = ["#f18a4d", "#cfbdf5", "#6e46b4", "#ffd166", "#5fc48f"], count = 90): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  const ratio = Math.min(devicePixelRatio, 2);
  canvas.width = innerWidth * ratio;
  canvas.height = innerHeight * ratio;
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99";
  document.body.append(canvas);
  const context = canvas.getContext("2d");
  if (!context) return canvas.remove();
  context.scale(ratio, ratio);

  // A few bits fly every way and not far; a shower goes up and falls.
  const small = count < 40;
  const bits = Array.from({ length: count }, () => {
    const angle = small ? Math.random() * Math.PI * 2 : -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const speed = small ? 160 + Math.random() * 240 : 260 + Math.random() * 520;
    return {
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      // Whole multiples of one size, like the pixels of the cats.
      size: 5 * (1 + Math.floor(Math.random() * 2)), color: colors[Math.floor(Math.random() * colors.length)]!, life: small ? 0.45 + Math.random() * 0.3 : 1.1 + Math.random() * 0.7,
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
      bit.vy += 1100 * dt;
      bit.vx *= 1 - 1.6 * dt;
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
