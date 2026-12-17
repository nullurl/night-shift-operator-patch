// Night Shift Operator: a retro-futuristic mission patch, drawn pixel by
// pixel in code and written as a 1024x1024 PNG. No image assets, no deps:
// the PNG encoder below is hand-rolled on top of node:zlib.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const SIZE = 1024; // final edge length, per the kit gate
const SS = 2; // supersampling factor, box-averaged down for clean edges
const W = SIZE * SS;

type RGB = [number, number, number];
const INK: RGB = [13, 18, 38]; // deep space navy
const FIELD: RGB = [23, 34, 77]; // patch field blue
const CREAM: RGB = [246, 234, 201]; // screen-print cream
const ORANGE: RGB = [228, 87, 46]; // mission orange
const AMBER: RGB = [244, 183, 49]; // signal amber
const TEAL: RGB = [20, 102, 107]; // uniform teal
const FACE: RGB = [16, 23, 54]; // face plate

const buf = new Uint8Array(W * W * 3);

function put(x: number, y: number, c: RGB): void {
  const xi = Math.round(x * SS);
  const yi = Math.round(y * SS);
  if (xi < 0 || yi < 0 || xi >= W || yi >= W) return;
  const i = (yi * W + xi) * 3;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}

// Scan a design-space bounding box, painting where `inside` holds.
function paint(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  c: RGB,
  inside: (x: number, y: number) => boolean,
): void {
  for (let py = Math.max(0, Math.floor(y0 * SS)); py <= Math.min(W - 1, Math.ceil(y1 * SS)); py++) {
    for (let px = Math.max(0, Math.floor(x0 * SS)); px <= Math.min(W - 1, Math.ceil(x1 * SS)); px++) {
      if (inside(px / SS, py / SS)) {
        const i = (py * W + px) * 3;
        buf[i] = c[0];
        buf[i + 1] = c[1];
        buf[i + 2] = c[2];
      }
    }
  }
}

function fillAll(c: RGB): void {
  for (let i = 0; i < W * W; i++) {
    buf[i * 3] = c[0];
    buf[i * 3 + 1] = c[1];
    buf[i * 3 + 2] = c[2];
  }
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  paint(cx - r, cy - r, cx + r, cy + r, c, (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);
}

function ring(cx: number, cy: number, r: number, width: number, c: RGB): void {
  const outer = r + width / 2;
  paint(cx - outer, cy - outer, cx + outer, cy + outer, c, (x, y) => {
    const d = Math.hypot(x - cx, y - cy);
    return d >= r - width / 2 && d <= r + width / 2;
  });
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  paint(x, y, x + w, y + h, c, () => true);
}

function roundRect(cx: number, cy: number, w: number, h: number, r: number, c: RGB): void {
  paint(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, c, (x, y) => {
    const dx = Math.max(Math.abs(x - cx) - (w / 2 - r), 0);
    const dy = Math.max(Math.abs(y - cy) - (h / 2 - r), 0);
    return dx * dx + dy * dy <= r * r;
  });
}

function line(x1: number, y1: number, x2: number, y2: number, width: number, c: RGB): void {
  const pad = width / 2 + 1;
  paint(Math.min(x1, x2) - pad, Math.min(y1, y2) - pad, Math.max(x1, x2) + pad, Math.max(y1, y2) + pad, c, (x, y) => {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((x - x1) * vx + (y - y1) * vy) / (vx * vx + vy * vy)));
    return Math.hypot(x - (x1 + t * vx), y - (y1 + t * vy)) <= width / 2;
  });
}

function poly(points: Array<[number, number]>, c: RGB): void {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  paint(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), c, (x, y) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

function star(cx: number, cy: number, rOuter: number, rInner: number, c: RGB): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  poly(pts, c);
}

// Tilted orbit ellipse; `lowerOnly` keeps the arc that passes in front.
function orbit(cx: number, cy: number, a: number, b: number, rot: number, width: number, c: RGB, lowerOnly = false): void {
  const reach = a + width;
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  paint(cx - reach, cy - reach, cx + reach, cy + reach, c, (x, y) => {
    if (lowerOnly && y < cy + 40) return false;
    const dx = x - cx;
    const dy = y - cy;
    const u = dx * cos - dy * sin;
    const v = dx * sin + dy * cos;
    const scaled = Math.hypot(u / a, v / b);
    return Math.abs(scaled - 1) * b <= width / 2;
  });
}

// 5x7 bitmap glyphs for exactly the letters the patch spells.
const GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function textWidth(s: string, scale: number, spacing: number): number {
  return s.length * (5 * scale + spacing) - spacing;
}

function drawText(s: string, cx: number, top: number, scale: number, spacing: number, c: RGB): void {
  let x = cx - textWidth(s, scale, spacing) / 2;
  for (const ch of s) {
    const glyph = GLYPHS[ch];
    if (!glyph) throw new Error(`no glyph for ${JSON.stringify(ch)}`);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] === "1") rect(x + col * scale, top + row * scale, scale, scale, c);
      }
    }
    x += 5 * scale + spacing;
  }
}

// Deterministic starfield (seeded LCG, same patch every run).
function starfield(): void {
  let seed = 20261217;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 90; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 120 + rand() * 268;
    const x = 512 + radius * Math.cos(angle);
    const y = 512 + radius * Math.sin(angle);
    if (x > 300 && x < 724 && y > 250 && y < 750) continue; // keep the emblem clear
    const r = 2.5 + rand() * 4;
    circle(x, y, r, rand() > 0.35 ? CREAM : AMBER);
  }
}

function drawPatch(): void {
  fillAll(INK);
  // Halftone dots outside the patch, mid-century print flavour.
  for (let y = 32; y < SIZE; y += 64) {
    for (let x = 32; x < SIZE; x += 64) {
      if (Math.hypot(x - 512, y - 512) > 492) circle(x, y, 5, [30, 40, 84]);
    }
  }
  // Patch body: cream rim, orange band, navy field, stitched inner ring.
  circle(512, 512, 478, CREAM);
  circle(512, 512, 448, ORANGE);
  circle(512, 512, 416, FIELD);
  for (let deg = 0; deg < 360; deg += 6) {
    const a = (deg * Math.PI) / 180;
    circle(512 + 390 * Math.cos(a), 512 + 390 * Math.sin(a), 5, CREAM);
  }
  starfield();

  // Crescent moon, upper left.
  circle(268, 292, 84, CREAM);
  circle(314, 266, 74, FIELD);
  star(352, 356, 20, 8, AMBER);

  // Little satellite, upper right.
  rect(716, 226, 58, 34, TEAL);
  rect(790, 226, 58, 34, TEAL);
  roundRect(782, 243, 44, 52, 10, AMBER);
  line(782, 217, 782, 186, 7, CREAM);
  circle(782, 178, 10, ORANGE);

  // Orbit ring behind the operator.
  orbit(512, 452, 332, 118, -0.32, 11, AMBER);

  // Shoulders and torso.
  rect(474, 606, 76, 52, ORANGE); // neck
  poly([[402, 654], [622, 654], [666, 738], [358, 738]], TEAL);
  poly([[462, 654], [562, 654], [512, 706]], CREAM); // collar V
  circle(512, 716, 25, AMBER); // chest lamp
  circle(512, 716, 14, FACE);
  circle(512, 716, 6, CREAM);

  // Ear dials.
  for (const ex of [328, 696]) {
    circle(ex, 462, 44, ORANGE);
    circle(ex, 462, 26, CREAM);
    circle(ex, 462, 11, FACE);
  }

  // Antenna with a star tip.
  line(512, 296, 512, 222, 14, CREAM);
  star(512, 192, 36, 15, AMBER);

  // Head and face plate.
  roundRect(512, 452, 356, 330, 88, CREAM);
  roundRect(512, 336, 196, 46, 23, ORANGE); // forehead plate
  for (const dx of [-56, 0, 56]) circle(512 + dx, 336, 10, FACE);
  roundRect(512, 474, 276, 220, 66, FACE);

  // Glowing eyes, calm brows, speaker-grille mouth, cheek lights.
  line(418, 414, 486, 419, 13, CREAM);
  line(606, 414, 538, 419, 13, CREAM);
  for (const ex of [452, 572]) {
    circle(ex, 458, 31, AMBER);
    circle(ex - 9, 447, 9, CREAM);
  }
  for (let i = 0; i < 5; i++) {
    roundRect(472 + i * 20, 544, 10, 38, 5, CREAM);
  }
  circle(404, 522, 12, ORANGE);
  circle(620, 522, 12, ORANGE);

  // Front arc of the orbit, crossing the torso, with a small planet on it.
  orbit(512, 452, 332, 118, -0.32, 11, AMBER, true);
  circle(232, 588, 19, ORANGE);
  circle(225, 581, 6, CREAM);

  // Ribbon banner with the first line, second line beneath it.
  poly([[214, 760], [254, 744], [254, 812], [214, 796], [232, 778]], [178, 62, 32]);
  poly([[810, 760], [770, 744], [770, 812], [810, 796], [792, 778]], [178, 62, 32]);
  rect(254, 744, 516, 68, ORANGE);
  drawText("NIGHT SHIFT", 512, 756, 7, 12, CREAM);
  drawText("OPERATOR", 512, 832, 6, 14, CREAM);
  star(316, 853, 15, 6, AMBER);
  star(708, 853, 15, 6, AMBER);
}

// --- PNG encoding (RGBA, filter 0, zlib) --------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(): Buffer {
  // Box-average the supersampled buffer down to SIZE x SIZE RGBA.
  const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
  for (let y = 0; y < SIZE; y++) {
    const rowStart = y * (1 + SIZE * 4);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < SIZE; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = ((y * SS + dy) * W + (x * SS + dx)) * 3;
          r += buf[i];
          g += buf[i + 1];
          b += buf[i + 2];
        }
      }
      const o = rowStart + 1 + x * 4;
      raw[o] = Math.round(r / (SS * SS));
      raw[o + 1] = Math.round(g / (SS * SS));
      raw[o + 2] = Math.round(b / (SS * SS));
      raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

drawPatch();
const png = encodePng();

// Guards: exact lettering, gate size limits, PNG signature.
const lettering = ["NIGHT SHIFT", "OPERATOR"];
if (lettering.join(" ") !== "NIGHT SHIFT OPERATOR") throw new Error("lettering drifted");
for (const s of lettering) {
  for (const ch of s) if (!GLYPHS[ch]) throw new Error(`missing glyph ${ch}`);
}
if (png.length > 1048576) throw new Error(`png too large: ${png.length} bytes`);
if (png[0] !== 0x89 || png[1] !== 0x50) throw new Error("not a PNG");

let outPath = "/output/entry.png";
try {
  mkdirSync("/output", { recursive: true });
  writeFileSync(outPath, png);
} catch {
  mkdirSync("./output", { recursive: true });
  outPath = "./output/entry.png";
  writeFileSync(outPath, png);
}
console.log(`wrote ${outPath}: ${SIZE}x${SIZE} PNG, ${png.length} bytes, lettering "NIGHT SHIFT OPERATOR"`);
