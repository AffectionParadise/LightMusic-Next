import { createHash } from 'node:crypto'
import type { Local } from '../../shared/model'
import type { AudioLevel } from '../../shared/quality'
import { hasPlaybackBlock, hasPreviewFlag, offFlag, setFlag } from '../../shared/access'

type Row = Record<string, unknown>
const record = (v: unknown): Row => v && typeof v === 'object' && !Array.isArray(v) ? v as Row : {}
const label = (x: unknown) => typeof x === 'string' && !/(?:https?:|file:|[a-z]:[\\/]|token=|cookie=)/i.test(x)
  ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) : ''

// 独立曲库与平台映射共用档位顺序。部分扩展仅声明音质名称，取流时仍须传回其原始拼写。
const names = new Map([
  ['standard', '128k'], ['high', '320k'], ['lossless', 'flac'], ['super', 'flac24bit'], ['hires', 'flac24bit']
])

export function pluginTier(type: string) {
  return names.get(type) ?? type
}

export function sourceTier(quality: AudioLevel, choices: string[]) {
  const rank = ['24k', '64k', '96k', '128k', '192k', '320k', 'flac', 'flac24bit', 'hires']
  const limit = quality === 999000 ? 6 : typeof quality === 'number' ? rank.indexOf(quality / 1000 + 'k') : 8
  const valid = rank.flatMap((key, index) => {
    const type = choices.includes(key) ? key : choices.find(choice => pluginTier(choice) === key)
    return type ? [{ type, index }] : []
  })
  return valid.filter(item => item.index <= limit).at(-1)?.type || valid[0]?.type || '128k'
}

// 目录行可含临时链接。只有纯文本与插件、曲目标识的摘要可进入状态或曲库。
export function catalogTracks(script: string, rows: Row[], format?: string) {
  const unique = new Map<string, { track: Local; entity: Row }>()
  for (const entity of rows) {
    const ref = record(entity.ref)
    const data = record(ref.data)
    const id = ref.id ?? entity.id
    if (!(typeof id === 'number' && Number.isSafeInteger(id)) &&
      !(typeof id === 'string' && id.trim() && id.length <= 512)) continue
    if (ref.kind && ref.kind !== 'track' || entity.type && !['music', 'track', 'song'].includes(String(entity.type))) continue
    const title = label(entity.title || entity.name || data.title)
    if (!title) continue
    const fields = [entity, ref, data, record(entity.providerData), record(entity.metadata),
      ...Object.values(record(entity._src)).map(record)]
    const restricted = fields.some(x => hasPlaybackBlock(x) || hasPreviewFlag(x) ||
      [x.restricted, x.__isPaid, x.isPaid, x.vip, x.isPay, x.is_pay, x.paid, x.loginRequired, x.needLogin,
        x.drm, x.previewOnly, x.trial].some(setFlag) || x.freeTrialInfo || x.trialInfo || offFlag(x.playable))
    const rawDuration = Number(entity.duration || data.duration || record(entity.metadata).duration)
    const duration = format === 'MyGo' ? rawDuration / 1000 : rawDuration
    const names = Array.isArray(entity.artists)
      ? entity.artists.slice(0, 20).map(x => label(record(x).name)).filter(Boolean).join(' / ') : ''
    const artist = label(entity.artist || data.artist || names || entity.subtitle)
    const key = 'lx-' + createHash('sha256').update(JSON.stringify([script, ref.providerId, entity.platform, id])).digest('hex')
    const previous = unique.get(key)
    if (previous) {
      if (restricted || previous.track.title !== title || previous.track.artist !== artist) previous.track.restricted = true
      continue
    }
    unique.set(key, {
      entity,
      track: {
        id: key, title, artist, album: label(record(entity.album).name || entity.album || data.album),
        duration: duration > 0 && duration <= 86400 ? duration : 0,
        noDownload: true, restricted: !!restricted, format: 'LX', source: 'LX', remote: { plugin: script }
      }
    })
  }
  return unique
}

export type CatalogRequest = { kind: 'search'; query: string } | {
  kind: 'entity'; info: { type: string; entity: Row }
}
