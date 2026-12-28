import { Unzip, UnzipInflate, zipSync, strToU8, strFromU8 } from 'fflate'
import { readablePair, songPair } from '../shared/foliaColors'
import type { FoliaPair } from '../shared/foliaAi'
import { z } from 'zod'
const color = z.string().regex(/^#[a-f0-9]{6}([a-f0-9]{2})?$/i)
const manifest = z.object({
  version: z.literal(2),
  folia: z.unknown().transform(value => {
    const pair = songPair(value)
    return pair && readablePair(pair) ? pair : undefined
  }).optional(),
  nameKey: z.string().trim().min(1).max(100),
  background: color,
  image: z.enum(['', 'background.png']),
  mode: z.enum(['LIGHT', 'DARK', 'AUTO']),
  colors: z.record(z.string(), color),
  opacity: z.number().min(0).max(1).optional()
})
export type Theme = {
  folia?: FoliaPair
  id: string
  zh: string
  en: string
  mode: string
  background: string
  image: string
  colors: { textPrimary: string; accent: string; lyricHighlight?: string; spectrum?: string }
  opacity?: number
  category?: string
  recommendedFor?: readonly string[]
  contrastLevel?: string
  dynamicBackground?: boolean
  imagePosition?: string
}
const maxImage = 32 * 1024 * 1024
export function readTheme(data: Uint8Array, id: string) {
  if (data.length > maxImage + 131072) throw Error('size')
  const entries = new Map<string, Uint8Array>(),
    seen = new Set<string>()
  const unzip = new Unzip((f) => {
    const max = f.name === 'theme.json' ? 65536 : f.name === 'background.png' ? maxImage : 0
    if (!max || seen.has(f.name) || (f.originalSize ?? 0) > max) throw Error('entry')
    seen.add(f.name)
    let size = 0
    const parts: Uint8Array[] = []
    f.ondata = (err, bytes, end) => {
      if (err) throw err
      size += bytes.length
      if (size > max) throw Error('size')
      parts.push(bytes)
      if (end) entries.set(f.name, Buffer.concat(parts))
    }
    f.start()
  })
  unzip.register(UnzipInflate)
  for (let i = 0; i < data.length; i += 4096)
    unzip.push(data.subarray(i, i + 4096), i + 4096 >= data.length)
  if (seen.size !== entries.size || !entries.has('theme.json')) throw Error('missing manifest')
  const v = manifest.parse(JSON.parse(strFromU8(entries.get('theme.json')!)))
  const image = entries.get('background.png')
  if (
    !!image !== !!v.image ||
    (image &&
      (!Buffer.from(image.subarray(0, 8)).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
        image.length < 24 ||
        Buffer.from(image).readUInt32BE(16) * Buffer.from(image).readUInt32BE(20) > 35000000))
  )
    throw Error('image')
  const theme: Theme = {
    id,
    ...(v.folia && { folia: v.folia }),
    zh: v.nameKey,
    en: v.nameKey,
    mode: v.mode,
    background: v.background,
    image: image ? id + '.png' : '',
    opacity: v.opacity,
    colors: {
      ...v.colors,
      textPrimary: v.colors.textPrimary || (v.mode === 'LIGHT' ? '#151A23' : '#ffffff'),
      accent: v.colors.accent || '#83b9ff'
    }
  }
  return { theme, image }
}
export function writeTheme(theme: Theme, png?: Uint8Array) {
  const v = manifest.parse({
    version: 2,
    nameKey: theme.zh,
    folia: theme.folia,
    background: theme.background,
    mode: theme.mode,
    colors: theme.colors,
    image: png ? 'background.png' : '',
    opacity: theme.opacity ?? 0.42
  })
  const files: Record<string, Uint8Array> = {
    'theme.json': strToU8(JSON.stringify({ ...v, id: theme.id }))
  }
  if (png) files['background.png'] = png
  return zipSync(files, { level: 0 })
}
