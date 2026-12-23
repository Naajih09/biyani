/**
 * Generate Biyani PWA icons (PNG) at build time — no binary assets in
 * the repo and no image dependencies. Draws the brand mark (cream "B"
 * + mint dot on deep pine) with signed-distance shapes, then encodes
 * PNG with node:zlib. Runs after `vite build`, writing into dist/.
 *
 * Usage: node scripts/generate-icons.mjs [outDir]   (default: dist)
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const outDir = process.argv[2] || 'dist'
mkdirSync(join(outDir, 'icons'), { recursive: true })

/* ---------- PNG encoder ---------- */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0 // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/* ---------- Drawing (unit square coords, SDF anti-aliasing) ---------- */
const PINE = [5, 46, 34]
const EMERALD = [10, 124, 92]
const CREAM = [250, 250, 247]
const MINT = [143, 216, 184]

const clamp01 = (v) => Math.min(1, Math.max(0, v))
// coverage from a signed distance (negative = inside), ~1.5px feather
const cover = (dist, size) => clamp01(0.5 - dist * size * 0.66)

function sdRoundRect(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - (hw - r)
  const qy = Math.abs(y - cy) - (hh - r)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}
function sdRect(x, y, x0, y0, x1, y1) {
  return sdRoundRect(x, y, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, 0)
}
function sdCircle(x, y, cx, cy, r) {
  return Math.hypot(x - cx, y - cy) - r
}
function sdRing(x, y, cx, cy, r, thickness) {
  return Math.abs(Math.hypot(x - cx, y - cy) - r) - thickness / 2
}

/** Distance to the "B" glyph (stem + bars + two bowls), unit coords. */
function sdB(x, y) {
  const stem = sdRect(x, y, 0.335, 0.265, 0.425, 0.735)
  const topBar = sdRect(x, y, 0.335, 0.265, 0.56, 0.345)
  const midBar = sdRect(x, y, 0.335, 0.462, 0.575, 0.538)
  const botBar = sdRect(x, y, 0.335, 0.655, 0.585, 0.735)
  // Bowls: right half of each ring only (clip left of the stem edge).
  const clip = (d) => Math.max(d, 0.4 - x)
  const upper = clip(sdRing(x, y, 0.52, 0.385, 0.082, 0.08))
  const lower = clip(sdRing(x, y, 0.535, 0.615, 0.095, 0.08))
  return Math.min(stem, topBar, midBar, botBar, upper, lower)
}

function drawIcon(size, { maskable = false, opaque = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4)
  const glyphScale = maskable ? 0.8 : 1 // keep mark in maskable safe zone
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) / size
      const y = (py + 0.5) / size
      // Background: pine → emerald diagonal, rounded unless maskable/opaque.
      const t = clamp01((x + y) / 2)
      let r = PINE[0] + (EMERALD[0] - PINE[0]) * t * 0.55
      let g = PINE[1] + (EMERALD[1] - PINE[1]) * t * 0.55
      let b = PINE[2] + (EMERALD[2] - PINE[2]) * t * 0.55
      let a = 255
      if (!maskable && !opaque) {
        a = Math.round(255 * cover(sdRoundRect(x, y, 0.5, 0.5, 0.5, 0.5, 0.22), size))
      }
      // Glyph coords (scaled about centre for maskable).
      const gx = 0.5 + (x - 0.5) / glyphScale
      const gy = 0.5 + (y - 0.5) / glyphScale
      const bCover = cover(sdB(gx, gy) * glyphScale, size)
      r += (CREAM[0] - r) * bCover
      g += (CREAM[1] - g) * bCover
      b += (CREAM[2] - b) * bCover
      const dotCover = cover(sdCircle(gx, gy, 0.715, 0.7, 0.048) * glyphScale, size)
      r += (MINT[0] - r) * dotCover
      g += (MINT[1] - g) * dotCover
      b += (MINT[2] - b) * dotCover

      const i = (py * size + px) * 4
      rgba[i] = Math.round(r)
      rgba[i + 1] = Math.round(g)
      rgba[i + 2] = Math.round(b)
      rgba[i + 3] = a
    }
  }
  return encodePng(size, rgba)
}

const targets = [
  ['icons/icon-192.png', 192, {}],
  ['icons/icon-512.png', 512, {}],
  ['icons/maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, { opaque: true }],
  ['favicon-32.png', 32, {}],
]
for (const [name, size, opts] of targets) {
  writeFileSync(join(outDir, name), drawIcon(size, opts))
  console.log(`icon ${name} (${size}x${size})`)
}
