import type { FontStrokesGlyph } from '../../third-party/folia/inference/src/services/fontStrokes/fontStrokesOutline'

export type GlyphInput = { img: Float32Array; key: string; a: number; bx: number; by: number }
export type Paths = [number, number][][]
export type StrokeResult = { key: string; paths: Paths; glyph?: FontStrokesGlyph }
export function penPaths(pens: Float32Array[], owner: Int8Array, { a, bx, by }: Pick<GlyphInput, 'a' | 'bx' | 'by'>): Paths {
  if (owner.length !== 65536 || !Number.isFinite(a) || a <= 0) return []
  const present = new Set(owner)
  const paths: Paths = []
  for (const [i, pen] of pens.entries()) {
    if (!present.has(i) || pen.length < 4 || pen.length % 2 || pen.length > 4096) continue
    const points: [number, number][] = []
    for (let j = 0; j < pen.length; j += 2) {
      const x = ((pen[j] + 1) * 128 - bx) / a, y = ((pen[j + 1] + 1) * 128 - by) / a
      if (![x, y].every(n => Number.isFinite(n) && n >= -0.5 && n <= 1.5)) return []
      points.push([x, y])
    }
    paths.push(points)
  }
  return paths
}
