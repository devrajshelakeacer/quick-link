import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([signature, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderIcon(size, maskable) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.68 : 1.0;
  const offset = (size * (1 - scale)) / 2;
  const toWorld = (v) => ((v - offset) / (size * scale)) * 512;
  const halfStroke = 20;

  // Obsidian background #111110, Signal Orange #FF4F17, Bone #F2F1EC
  const bg = [0x11, 0x11, 0x10];
  const fgTop = [0xff, 0x4f, 0x17];
  const fgBot = [0xf2, 0xf1, 0xec];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const wx = toWorld(x + 0.5);
      const wy = toWorld(y + 0.5);

      const dTop = Math.min(
        distToSegment(wx, wy, 112, 184, 376, 184),
        distToSegment(wx, wy, 376, 184, 312, 120)
      );
      const dBot = Math.min(
        distToSegment(wx, wy, 400, 328, 136, 328),
        distToSegment(wx, wy, 136, 328, 200, 392)
      );

      let r = bg[0];
      let g = bg[1];
      let b = bg[2];

      const aTop = Math.max(0, Math.min(1, (halfStroke + 1.5 - dTop) / 2.5));
      if (aTop > 0) {
        r = Math.round(r * (1 - aTop) + fgTop[0] * aTop);
        g = Math.round(g * (1 - aTop) + fgTop[1] * aTop);
        b = Math.round(b * (1 - aTop) + fgTop[2] * aTop);
      }

      const aBot = Math.max(0, Math.min(1, (halfStroke + 1.5 - dBot) / 2.5));
      if (aBot > 0) {
        r = Math.round(r * (1 - aBot) + fgBot[0] * aBot);
        g = Math.round(g * (1 - aBot) + fgBot[1] * aBot);
        b = Math.round(b * (1 - aBot) + fgBot[2] * aBot);
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

const outDir = path.resolve('public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIcon(180, false));
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
console.log('Regenerated Swiss obsidian + Signal Orange PWA icons.');
