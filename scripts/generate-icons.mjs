// Generates crisp PWA & Apple touch PNG icons + copies icon.svg with zero native C++ dependencies.
// Usage: npm run icons
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBytes, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function sdfRoundedRect(px, py, x, y, w, h, r) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const qx = Math.abs(px - cx) - (w / 2 - r);
  const qy = Math.abs(py - cy) - (h / 2 - r);
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function sdfCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}

function blendPixel(buf, idx, r, g, b, alpha) {
  if (alpha <= 0) return;
  const a = Math.min(1, Math.max(0, alpha));
  const dstA = buf[idx + 3] / 255;
  const outA = a + dstA * (1 - a);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * a + buf[idx] * dstA * (1 - a)) / outA);
  buf[idx + 1] = Math.round((g * a + buf[idx + 1] * dstA * (1 - a)) / outA);
  buf[idx + 2] = Math.round((b * a + buf[idx + 2] * dstA * (1 - a)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function renderCadenceIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4, 0);
  const scale = size / 512;
  const aa = 1.1 / scale;

  const shapes = [
    // Bar 1
    { kind: "rrect", x: 136, y: 244, w: 44, h: 124, r: 22, color: [246, 245, 241], opacity: 0.72 },
    // Bar 2
    { kind: "rrect", x: 206, y: 196, w: 44, h: 172, r: 22, color: [246, 245, 241], opacity: 0.86 },
    // Bar 3
    { kind: "rrect", x: 276, y: 148, w: 44, h: 220, r: 22, color: [246, 245, 241], opacity: 1.0 },
    // Accent dot + bar 4
    { kind: "circle", cx: 364, cy: 170, r: 24, color: [184, 216, 200], opacity: 1.0 },
    { kind: "rrect", x: 342, y: 216, w: 44, h: 152, r: 22, color: [184, 216, 200], opacity: 1.0 },
  ];

  for (let py = 0; py < size; py += 1) {
    const vy = (py + 0.5) / scale;
    for (let px = 0; px < size; px += 1) {
      const vx = (px + 0.5) / scale;
      const idx = (py * size + px) * 4;

      // Background (#1D3B2F)
      if (maskable) {
        rgba[idx] = 29;
        rgba[idx + 1] = 59;
        rgba[idx + 2] = 47;
        rgba[idx + 3] = 255;
      } else {
        const bgDist = sdfRoundedRect(vx, vy, 0, 0, 512, 512, 112);
        const bgCov = Math.min(1, Math.max(0, 0.5 - bgDist / (2 * aa)));
        blendPixel(rgba, idx, 29, 59, 47, bgCov);
      }

      for (const s of shapes) {
        const dist =
          s.kind === "circle"
            ? sdfCircle(vx, vy, s.cx, s.cy, s.r)
            : sdfRoundedRect(vx, vy, s.x, s.y, s.w, s.h, s.r);
        if (dist < aa) {
          const cov = Math.min(1, Math.max(0, 0.5 - dist / (2 * aa)));
          blendPixel(rgba, idx, s.color[0], s.color[1], s.color[2], cov * s.opacity);
        }
      }
    }
  }

  return encodeRgbaPng(size, size, rgba);
}

await mkdir("public/icons", { recursive: true });

const outputs = [
  { path: "public/icons/icon-192.png", size: 192, maskable: false },
  { path: "public/icons/icon-512.png", size: 512, maskable: false },
  { path: "public/icons/maskable-512.png", size: 512, maskable: true },
  { path: "src/app/apple-icon.png", size: 180, maskable: true },
];

for (const item of outputs) {
  const buf = renderCadenceIcon(item.size, item.maskable);
  await writeFile(item.path, buf);
  console.log(`wrote ${item.path} (${buf.length} bytes)`);
}

await copyFile(new URL("./icon.svg", import.meta.url), "src/app/icon.svg");
console.log("wrote src/app/icon.svg");
