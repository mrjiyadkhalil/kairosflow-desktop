// Generates valid PNG and Windows ICO icons for KairosFlow Desktop using pure Node.js (zlib)
// No external native image dependencies required!
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const buildDir = path.join(__dirname, '..', 'build');
if (!fs.existsSync(buildDir)) {
  fs.mkdirSync(buildDir, { recursive: true });
}

// Preserve committed custom brand icons (Option 8 Bold K Mark) unless --force is passed
const forceRegenerate = process.argv.includes('--force');
const requiredIcons = ['icon.png', 'icon.ico', 'tray-icon.png'].map((f) => path.join(buildDir, f));
if (!forceRegenerate && requiredIcons.every((p) => fs.existsSync(p) && fs.statSync(p).size > 0)) {
  console.log('Custom KairosFlow brand icons already present in build/ — preserving existing icons.');
  process.exit(0);
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createPng(size, drawPixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = drawPixel(x, y, size);
      const idx = rowStart + 1 + x * 4;
      raw[idx] = Math.max(0, Math.min(255, Math.round(r)));
      raw[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      raw[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      raw[idx + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Smooth anti-aliased KairosFlow Zen Amber emblem:
// Dark obsidian rounded square + luminous warm amber focus ring + central glowing dot/leaf arc
function drawKairosIcon(x, y, size) {
  const nx = (x + 0.5) / size - 0.5;
  const ny = (y + 0.5) / size - 0.5;
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);

  // Rounded square mask (radius ~ 0.22)
  const half = 0.46;
  const cornerR = 0.14;
  const dx = Math.max(ax - (half - cornerR), 0);
  const dy = Math.max(ay - (half - cornerR), 0);
  const distSq = Math.sqrt(dx * dx + dy * dy) - cornerR;
  const px = 1 / size;

  if (distSq > px) return [0, 0, 0, 0];
  const maskAlpha = distSq < -px ? 1 : 0.5 - distSq / (2 * px);

  // Background gradient: deep warm obsidian (#141210 to #211B16)
  const rDist = Math.sqrt(nx * nx + ny * ny);
  let r = 20 + (1 - Math.min(rDist * 2, 1)) * 24;
  let g = 18 + (1 - Math.min(rDist * 2, 1)) * 18;
  let b = 16 + (1 - Math.min(rDist * 2, 1)) * 12;

  // Subtle inner warm glow
  const glow = Math.exp(-rDist * rDist * 10) * 0.45;
  r += 217 * glow;
  g += 119 * glow;
  b += 46 * glow;

  // Outer Zen focus ring (radius 0.29, thickness 0.055)
  const ringDist = Math.abs(rDist - 0.285);
  const ringHalfThick = 0.032;
  // Leave a calm gap at top-right (angle around -0.7 rad) for a modern Zen "ensō" feel
  const angle = Math.atan2(ny, nx);
  const inGap = angle > -1.05 && angle < -0.55;
  if (!inGap && ringDist < ringHalfThick + px) {
    const t = ringDist < ringHalfThick - px ? 1 : 0.5 - (ringDist - ringHalfThick) / (2 * px);
    // Warm Amber gradient along ring (#F59E0B -> #EA580C)
    const grad = 0.5 + 0.5 * Math.cos(angle + 0.8);
    const rr = 245 * grad + 234 * (1 - grad);
    const gg = 158 * grad + 88 * (1 - grad);
    const bb = 11 * grad + 12 * (1 - grad);
    r = r * (1 - t) + rr * t;
    g = g * (1 - t) + gg * t;
    b = b * (1 - t) + bb * t;
  }

  // Center luminous amber sun/dot (radius 0.085)
  if (rDist < 0.085 + px) {
    const t = rDist < 0.085 - px ? 1 : 0.5 - (rDist - 0.085) / (2 * px);
    r = r * (1 - t) + 253 * t;
    g = g * (1 - t) + 211 * t;
    b = b * (1 - t) + 106 * t;
  }

  // Small accent dot in the ensō gap
  const dotX = 0.285 * Math.cos(-0.8);
  const dotY = 0.285 * Math.sin(-0.8);
  const dotDist = Math.sqrt((nx - dotX) ** 2 + (ny - dotY) ** 2);
  if (dotDist < 0.032 + px) {
    const t = dotDist < 0.032 - px ? 1 : 0.5 - (dotDist - 0.032) / (2 * px);
    r = r * (1 - t) + 251 * t;
    g = g * (1 - t) + 191 * t;
    b = b * (1 - t) + 36 * t;
  }

  return [r, g, b, maskAlpha * 255];
}

// Create ICO containing PNG-encoded frames (standard Vista+ / Windows 10/11 ICO format)
function createIco(pngBuffers, sizes) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = 1 (ICO)
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (let i = 0; i < count; i++) {
    const s = sizes[i];
    const buf = pngBuffers[i];
    const entry = Buffer.alloc(16);
    entry[0] = s >= 256 ? 0 : s;
    entry[1] = s >= 256 ? 0 : s;
    entry[2] = 0; // color palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers]);
}

const icon256 = createPng(256, drawKairosIcon);
const icon64 = createPng(64, drawKairosIcon);
const icon48 = createPng(48, drawKairosIcon);
const icon32 = createPng(32, drawKairosIcon);
const icon16 = createPng(16, drawKairosIcon);

fs.writeFileSync(path.join(buildDir, 'icon.png'), icon256);
fs.writeFileSync(path.join(buildDir, 'tray-icon.png'), icon32);
fs.writeFileSync(
  path.join(buildDir, 'icon.ico'),
  createIco([icon256, icon64, icon48, icon32, icon16], [256, 64, 48, 32, 16])
);

console.log('Generated build/icon.png, build/tray-icon.png, and build/icon.ico successfully.');
