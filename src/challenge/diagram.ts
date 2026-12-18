import type { Frame } from '../resonance/physics';

export const WIDTH = 640,
  HEIGHT = 320;
const scale = 200; // pixels per metre
const origin = WIDTH / 2,
  top = 72;
const paper = 0xf8f8f2,
  ink = 0x27403d;

// Rasterize in RGB so the browser and the offline pack share identical pixels.
// A disc is a zero-length round-capped line. Edges blend over one pixel.
function drawing() {
  const pixels = new Uint8Array(WIDTH * HEIGHT * 3);
  for (let i = 0; i < pixels.length; i += 3) {
    pixels[i] = paper >> 16;
    pixels[i + 1] = (paper >> 8) & 255;
    pixels[i + 2] = paper & 255;
  }
  function line(ax: number, ay: number, bx: number, by: number, width: number, color: number) {
    const dx = bx - ax,
      dy = by - ay;
    const length2 = dx * dx + dy * dy || 1;
    const r = width / 2 + 0.5;
    const left = Math.max(0, Math.floor(Math.min(ax, bx) - r));
    const right = Math.min(WIDTH, Math.ceil(Math.max(ax, bx) + r));
    const start = Math.max(0, Math.floor(Math.min(ay, by) - r));
    const end = Math.min(HEIGHT, Math.ceil(Math.max(ay, by) + r));
    for (let y = start; y < end; y++) {
      for (let x = left; x < right; x++) {
        const u = x + 0.5 - ax,
          v = y + 0.5 - ay;
        const t = Math.max(0, Math.min(1, (u * dx + v * dy) / length2));
        const d = Math.sqrt((u - t * dx) ** 2 + (v - t * dy) ** 2);
        const alpha = Math.min(1, r - d);
        if (alpha <= 0) continue;
        const offset = 3 * (y * WIDTH + x);
        for (let c = 0; c < 3; c++) {
          const base = pixels[offset + c],
            value = (color >> (16 - 8 * c)) & 255;
          pixels[offset + c] = Math.round(base + alpha * (value - base));
        }
      }
    }
  }
  function disc(x: number, y: number, r: number, color: number) {
    line(x, y, x, y, 2 * r, color);
  }
  return { pixels, line, disc };
}

type Coordinates = Pick<Frame, 'x1' | 'y1' | 'x2' | 'y2'>;

export function pose(frame: Coordinates, gap: number, target: 1 | 2): Uint8Array {
  const { pixels, line, disc } = drawing();
  // Fixed ruler with minor ticks at 5 cm and major ticks at 25 cm.
  line(30, 268, WIDTH - 30, 268, 1.5, 0xa8b8ae);
  for (let i = -29; i <= 29; i++) {
    const x = origin + i * 10;
    const major = i % 5 === 0;
    line(x, 268, x, major ? 281 : 274, major ? 2 : 1.5, major ? 0x698078 : 0xb9c6be);
  }
  for (const bob of [1, 2]) {
    const pivot = origin + ((bob === 1 ? -1 : 1) * gap * scale) / 2;
    const x = origin + (bob === 1 ? frame.x1 : frame.x2) * scale;
    const y = top - (bob === 1 ? frame.y1 : frame.y2) * scale;
    const marked = bob === target;
    const color = marked ? 0xdf602c : 0x176b5d;
    for (let h = top + 12; h < 262; h += 12) line(pivot, h, pivot, h + 5, 2, 0xa8b8ae);
    for (let i = -3; i <= 3; i++) {
      const start = pivot + i * 9;
      line(start, top - 13, start + 6, top - 21, 2, 0x9bada4);
    }
    line(pivot - 32, top - 12, pivot + 32, top - 12, 4, ink);
    line(pivot, top - 12, pivot, top, 6, ink);
    if (marked) {
      disc(x, y, 23, color);
      disc(x, y, 21, paper);
    }
    line(pivot, top, x, y, 6, marked ? 0xb9643f : 0x428777);
    disc(pivot, top, 9, ink);
    disc(pivot, top, 5.5, paper);
    disc(pivot, top, 2.5, ink);
    disc(x, y, 16, color);
    disc(x - 4.5, y - 5, 3, marked ? 0xffb58d : 0x87c9b8);
  }
  return pixels;
}
