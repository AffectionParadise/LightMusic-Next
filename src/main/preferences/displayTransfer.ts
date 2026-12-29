import { open, lstat } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { type Prefs } from '../../shared/model'
import catalog from '../../shared/catalog.json'
import { migrateCardMaterial, update } from './preferences'

// 字段逐项准入。设置文件不得更改输出设备、本地路径、凭据、网络行为或可能删除数据的保留上限。
const groups = {
  appearance: [
    'theme',
    'appearanceMode',
    'cardMaterial',
    'cardTint',
    'barStyle',
    'barGlass',
    'followOS',
    'songThemeMode',
    'scratchHandle',
    'coverAccent',
    'blendCover',
    'compact',
    'readable',
    'showTabText',
    'showSongPlays',
    'reduce',
    'reduceListMotion',
    'remaining',
    'showSeekButtons',
    'showSongSections',
    'showSectionSeek',
    'showChorus',
    'autoDetectChorus',
    'chorusAudio',
    'preAnalyzeChorus',
    'showSheetButton',
    'miniLyric',
    'miniLyricSize',
    'corners',
    'shadow',
    'immersiveCover',
    'coverBounce',
    'coverTilt'
  ],
  lyrics: [
    'style',
    'fontSize',
    'lyricAlign',
    'regularLook',
    'wordByWord',
    'simulateLyrics',
    'translation',
    'romaji',
    'furigana',
    'traditionalLyric',
    'script',
    'deskSize',
    'deskAlign',
    'deskMode',
    'deskSimulate',
    'deskCountdown',
    'deskTitle',
    'deskBackground',
    'deskShade',
    'desktopIndependent',
    'desktopText',
    'desktopAccent',
    'subtitleSize',
    'highContrastCaptions',
    'foliaColor',
    'foliaRandom',
    'foliaDisplay',
    'lyricRenderScale',
    'lyricAntialias',
    'staticLyrics',
    'foliaAutoHide',
    'foliaProfiles',
    'tuneCharacter',
    'tuneScene',
    'tuneKeywordColors',
    'tuneKeywords'
  ],
  spectrum: [
    'spectrum',
    'spectrumType',
    'spectrumMax',
    'spectrumStep',
    'spectrumResponse',
    'spectrumGradient',
    'spectrumPeak',
    'spectrumAlpha',
    'spectrumColor'
  ]
} as const satisfies Record<string, readonly (keyof Prefs)[]>
export { groups as displayFields }
const format = 'LightMusic.display'
const maxBytes = 4 * 1024 * 1024
function builtIn(id: unknown) {
  return catalog.themes.some((theme) => theme.id === id)
}
export function exportDisplay(prefs: Prefs) {
  const settings = Object.fromEntries(
    Object.values(groups)
      .flat()
      .filter((k) => k !== 'theme' || builtIn(prefs.theme))
      .map((k) => [k, prefs[k]])
  )
  const json = JSON.stringify({ format, version: 1, settings })
  if (Buffer.byteLength(json) > maxBytes) throw Error('Display file too large')
  return json
}
export function displayChanges(json: string, current: Prefs) {
  if (Buffer.byteLength(json) > maxBytes) throw Error('Display file too large')
  const packet = JSON.parse(json)
  const settings = packet?.settings
  if (
    packet?.format !== format ||
    packet.version !== 1 ||
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings)
  )
    throw Error('Invalid display file')
  migrateCardMaterial(settings)
  const patch: Partial<Prefs> = {}
  const counts = { appearance: 0, lyrics: 0, spectrum: 0 }
  const candidate = { ...current }
  const fields = Object.values(groups)
    .flat()
    .filter((k) => Object.hasOwn(settings, k))
  if (!fields.length || (fields.includes('theme') && !builtIn(settings.theme)))
    throw Error('Invalid display settings')
  update(candidate, Object.fromEntries(fields.map((k) => [k, settings[k]])))
  for (const group of Object.keys(groups) as (keyof typeof groups)[]) {
    for (const key of groups[group]) {
      if (!Object.hasOwn(settings, key)) continue
      if (!isDeepStrictEqual(candidate[key], settings[key])) throw Error('Invalid display preference')
      if (isDeepStrictEqual(current[key], candidate[key])) continue
      Object.assign(patch, { [key]: candidate[key] })
      counts[group]++
    }
  }
  return { patch, counts }
}
export async function readDisplay(path:string) {
  return (await readPreferenceBytes(path)).toString('utf8')
}
export async function readPreferenceBytes(path: string) {
  const info = await lstat(path)
  if (!info.isFile() || info.size > maxBytes) throw Error('Invalid display file')
  const file = await open(path, 'r')
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size !== info.size || stat.ino !== info.ino || stat.dev !== info.dev)
      throw Error('Invalid display file')
    const buffer = Buffer.alloc(stat.size + 1)
    const { bytesRead } = await file.read(buffer)
    if (bytesRead !== stat.size) throw Error('Changed display file')
    return buffer.subarray(0,bytesRead)
  } finally {
    await file.close()
  }
}
