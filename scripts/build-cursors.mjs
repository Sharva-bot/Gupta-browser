import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const OUT_DIR = path.resolve('src/renderer/pages')
const SIL_DIR = path.resolve('scripts/cursor-silhouettes')
const SIZE = 32

// Palette per style. Ink = black fill / white outline; Snow = white fill /
// black outline; Sunrise = gold fill / dark outline.
const STYLES = {
  ink: { fill: '#1a1a1e', stroke: '#ffffff' },
  snow: { fill: '#ffffff', stroke: '#202024' },
  sunrise: { fill: '#f5b52e', stroke: '#2b1d05' },
}

// State -> silhouette file + cursor hotspot (x, y) in 32x32 space.
const STATES = [
  { state: 'default', file: 'Cursor-Default.svg', hotspot: [4, 2] },
  { state: 'pointer', file: 'Cursor-Pointer.svg', hotspot: [13, 2] },
  { state: 'text', file: 'Cursor-Text.svg', hotspot: [12, 16] },
  { state: 'crosshair', file: 'Cursor-Crosshair.svg', hotspot: [16, 16] },
  { state: 'grab', file: 'Cursor-Grab.svg', hotspot: [11, 14] },
  { state: 'grabbing', file: 'Cursor-Grabbing.svg', hotspot: [12, 13] },
  { state: 'col-resize', file: 'Cursor-Col-Resize.svg', hotspot: [16, 16] },
  { state: 'row-resize', file: 'Cursor-Row-Resize.svg', hotspot: [16, 16] },
  { state: 'wait', file: 'Cursor-Wait.svg', hotspot: [16, 16] },
  { state: 'not-allowed', file: 'Cursor-Not-Allowed.svg', hotspot: [16, 16] },
]

const HALO = 1.6 // how far the outline extends beyond the silhouette

// Halo pass: recolor everything to the outline color, inflate existing
// strokes, and stroke fill-only shapes so the whole silhouette grows outward
// by ~HALO px before the colored top pass is laid over it.
function haloPass(inner, color) {
  return inner
    .split('#000000')
    .join(color)
    .replace(/<(\w+)([^>]*?)\/>/g, (m, tag, attrs) => {
      let a = attrs
      if (/stroke-width="/.test(a)) {
        a = a.replace(/stroke-width="([\d.]+)"/g, (x, n) =>
          `stroke-width="${(Number.parseFloat(n) + HALO).toFixed(2)}"`,
        )
      } else if (/stroke="/.test(a)) {
        a = `${a} stroke-width="${(HALO * 2).toFixed(2)}"`
      } else {
        a = `${a} stroke="${color}" stroke-width="${(HALO * 2).toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"`
      }
      return `<${tag}${a}/>`
    })
}

async function svgFor(styleKey, entry) {
  const style = STYLES[styleKey]
  let base = await readFile(path.join(SIL_DIR, entry.file), 'utf8')
  // Strip comments.
  base = base.replace(/<!--[\s\S]*?-->/g, '')
  const inner = base.match(/<svg[^>]*>([\s\S]*)<\/svg>/)[1]

  // Bottom pass: halo; top pass: colored silhouette.
  const halo = haloPass(inner, style.stroke)
  const top = inner.split('#000000').join(style.fill)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">${halo}${top}</svg>`
}

await mkdir(OUT_DIR, { recursive: true })

let written = 0
for (const styleKey of Object.keys(STYLES)) {
  for (const entry of STATES) {
    const browser = await sharp(
      Buffer.from(await svgFor(styleKey, entry)),
    )
      .resize(SIZE, SIZE)
      .png()
      .toBuffer()
    await writeFile(
      path.join(OUT_DIR, `cursor-${styleKey}-${entry.state}.png`),
      browser,
    )
    written += 1
  }
}

console.log(`wrote ${written} cursor PNGs to ${OUT_DIR}`)
