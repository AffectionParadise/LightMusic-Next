import { createHash } from 'node:crypto'
import { open } from 'node:fs/promises'
import { matchNetEase } from '../../services/catalogue/neteaseDetails'
import type { MatchStatus } from '../../shared/netease'
import { trackChanged } from '../../core/queueTransfer'
import { setTimeout as delay } from 'node:timers/promises'
import { rankSources, knownArtist } from '../../core/match'
import { picture } from '../../shared/picture'
import { matchFields, type LocalMatch, type MatchProgress } from '../../shared/localLibrary'
import type { Local, Prefs } from '../../shared/model'
import { ask } from '../decision'
import { publicInfo, type Library } from './library'

type Search = (query: string, source: string, page: number, signal: AbortSignal) => Promise<Local[]>
type Fields = Pick<Prefs, (typeof matchFields)[number]>
type Candidate = {
  track: Local
  reference: NonNullable<ReturnType<typeof matchReference>>
  source: string
  artist: string
  duration: number
  fields: LocalMatch
}
const normalized = (input: string) => input.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()

// Never relax the automatic match threshold. Only a credit discrepancy with
// otherwise exact evidence is worth a separate, explicit decision.
function reviewCandidate(t: Local, ref: Candidate['reference'], hit: Local, source: string, prefs: Fields): Candidate | undefined {
  if (hit.video || hit.source !== source || !ref.album.trim() || !knownArtist(hit.artist) ||
      !cleanText(hit.artist) || normalized(hit.artist) === normalized(ref.artist) ||
      normalized(hit.title) !== normalized(ref.title) || normalized(hit.album) !== normalized(ref.album) ||
      !(hit.duration > 0) || Math.abs(hit.duration - ref.duration) > 1) return
  const fields = additions(t, hit, prefs)
  if (!Object.keys(fields).length) return
  return { track: t, reference: ref, source, artist: hit.artist, duration: hit.duration, fields }
}

export function matchReference(t: Local) {
  if (!t.path || t.video || t.missing || !t.duration || t.source || t.remote) return
  let artist = t.artist.trim() || t.localMatch?.artist || ''
  let title = (t.tagTitle || t.localMatch?.title || t.title).trim()
  // Only resolve an absent artist when the file already supplies a clear
  // artist - title pair. A title alone is too ambiguous to send or match.
  const parts = t.title.match(/^(.{1,80}?)\s+[-–—]\s+(.{1,150})$/)
  if (!t.tagTitle && parts && (!artist || artist === parts[1])) {
    artist = parts[1]
    title = parts[2]
  }
  if (
    !title ||
    !knownArtist(artist) ||
    /[\\:\r\n]|(?:^|\s)\.\.?\//.test(title + artist) ||
    title.length + artist.length > 180
  )
    return
  return { title, artist, album: t.album, id: t.id, duration: t.duration, format: t.format }
}
export function wantsMatch(t: Local, p: Fields) {
  const m = t.localMatch
  return !!(
    (p.fillTitle && !t.tagTitle && !m?.title) ||
    (p.fillArtist && !t.artist && !m?.artist) ||
    (p.fillAlbum && !t.album && !m?.album) ||
    (p.fillCover && !t.cover && !m?.cover)
  )
}
function cleanText(value: string) {
  return typeof value === 'string' && value.length <= 255 && !/[\r\n\0]/.test(value) ? value.trim() : ''
}
export function additions(track: Local, hit: Local, p: Fields) {
  const m: LocalMatch = {}
  if (p.fillTitle && !track.tagTitle && !track.localMatch?.title && cleanText(hit.title))
    m.title = hit.title.trim()
  if (p.fillArtist && !track.artist && !track.localMatch?.artist && cleanText(hit.artist))
    m.artist = hit.artist.trim()
  if (p.fillAlbum && !track.album && !track.localMatch?.album && cleanText(hit.album))
    m.album = hit.album.trim()
  const cover = picture(hit.remote?.albumThumbUrl)
  if (p.fillCover && !track.cover && !track.localMatch?.cover && cover && !/[?#]/.test(cover))
    m.cover = cover
  return m
}

export class MetadataFill {
  progress: MatchProgress = { state: 'idle', total: 0, done: 0, updated: 0, failed: 0 }
  private task?: AbortController
  private confirming = false
  private readonly pending = new Map<string, Candidate>()
  private reviewing?: AbortController
  private totals?: {
    ids: string[]
    length: number
    fields: string
    revision: number
    tracks: number
    eligible: number
    filled: number
  }
  constructor(
    private lib: Library,
    private search: Search,
    private refresh: () => void
  ) {}
  private tracks() {
    const ids = this.lib.s.lists.find((list) => list.id === 'local')?.ids ?? []
    return [...new Set(ids)].map((id) => this.lib.data[id]).filter((t) => t?.path && !t.video)
  }
  private eligible(t: Local) {
    return wantsMatch(t, this.lib.s.prefs) && !!matchReference(t)
  }
  overview() {
    // The settings view polls watcher status. Do not walk a large library
    // for every heartbeat, or for every song in a running match.
    const ids = this.lib.s.lists.find((list) => list.id === 'local')?.ids ?? []
    const fields = matchFields.map((key) => Number(this.lib.s.prefs[key])).join('')
    const previous = this.totals
    if (
      !previous ||
      ids !== previous.ids ||
      previous.length !== ids.length ||
      fields !== previous.fields ||
      previous.revision !== this.lib.tracksRevision
    ) {
      const tracks = this.tracks()
      this.totals = {
        ids,
        length: ids.length,
        fields,
        revision: this.lib.tracksRevision,
        tracks: tracks.length,
        eligible: tracks.filter((t) => this.eligible(t)).length,
        filled: tracks.filter((t) => t.localMatch).length
      }
    }
    const { tracks, eligible, filled } = this.totals!
    return { tracks, eligible, filled, matching: this.progress }
  }
  invalidate() {
    this.totals = undefined
  }
  stop() {
    this.invalidate()
    this.reviewing?.abort()
    this.pending.clear()
    delete this.progress.pendingReview
    this.task?.abort()
    this.task = undefined
    delete this.progress.resumeAt
    if (this.progress.state === 'running') this.progress.state = 'stopped'
  }
  async review() {
    if (this.task || this.confirming || !this.pending.size) return ''
    const s = this.lib.s
    const tr = (zh: string, en: string) => s.prefs.language === 'en' ? en : zh
    const abort = this.reviewing = new AbortController()
    this.confirming = true
    let accepted = 0, stale = 0
    const labels = { title: tr('歌名', 'Title'), artist: tr('歌手', 'Artist'), album: tr('专辑', 'Album'), cover: tr('封面', 'Cover') }
    try {
      for (const [id, candidate] of this.pending) {
        const { track, reference, artist, duration, source, fields } = candidate
        const keys = Object.keys(fields) as (keyof LocalMatch)[]
        const valid = () => this.lib.data[id] === track &&
          s.lists.find(l => l.id === 'local')?.ids.includes(id) &&
          JSON.stringify(matchReference(track)) === JSON.stringify(reference) &&
          keys.every(k => !track.localMatch?.[k] && !(k === 'title' ? track.tagTitle : track[k]))
        const answer = valid() ? await ask({
          kind: 'settings',
          title: tr('歌手不同，是否补全？', 'Different artist. Apply this match?'),
          description: tr('仅补全缺失项，保留文件和原始标签。', 'Only fill these missing fields. Files and original tags stay unchanged.') +
            ' ' + keys.map(k => labels[k]).join(' · '),
          items: [
            { title: reference.title, detail: reference.artist + ' · ' + reference.album + ' · ' + reference.duration + ' s', badge: tr('本地', 'Local') },
            { title: reference.title, detail: artist + ' · ' + reference.album + ' · ' + duration + ' s', badge: source === 'NC' ? tr('网易云', 'NetEase') : tr('QQ 音乐', 'QQ Music') }
          ],
          confirm: tr('采用', 'Apply'), alternate: tr('跳过此首', 'Skip track'), cancel: tr('稍后复核', 'Review later')
        }, abort.signal) : undefined
        if (abort.signal.aborted || answer === 'cancel') break
        this.pending.delete(id)
        if (answer === 'alternate') continue
        if (answer !== 'confirm' || !valid()) {
          stale++
          continue
        }
        track.localMatch = { ...track.localMatch, ...fields }
        s.tracks[id] = publicInfo(track)
        trackChanged(s, id)
        this.progress.updated++
        accepted++
      }
    } finally {
      this.progress.pendingReview = this.pending.size
      this.confirming = false
      this.reviewing = undefined
      this.invalidate()
      this.refresh()
    }
    return tr('已采用 ', 'Applied ') + accepted + (stale ? tr(' · 曲目已变化，跳过 ', ' · Changed tracks skipped ') + stale : '')
  }
  async matchOne(t: Local, signal: AbortSignal, current: () => boolean): Promise<MatchStatus> {
    const ref = matchReference(t)
    const prefs = { fillTitle: true, fillArtist: true, fillAlbum: true, fillCover: true }
    if (!ref || !t.path || /[\\/]/.test(ref.title + ref.artist) || this.confirming || this.task || !wantsMatch(t, prefs) || !this.tracks().includes(t)) return 'ineligible'
    const en = this.lib.s.prefs.language === 'en'
    this.confirming = true
    try {
      const ok = await ask({
        kind: 'settings',
        title: en ? 'Match this track with NetEase?' : '用网易云匹配这首歌？',
        description: en
          ? 'Send the title, artist, album, duration and file MD5 to NetEase once. Fill missing library fields only. The file stays on this device. Restore additions in Local library settings.'
          : '仅本次将歌名、歌手、专辑、时长和文件 MD5 摘要发送给网易云。只补全曲库缺失项，不上传或改写文件。可在本地曲库设置还原。',
        items: [{title: ref.title, detail: ref.artist}],
        confirm: en ? 'Match once' : '仅匹配本次'
      }, signal)
      if (ok !== 'confirm' || !current()) return 'cancelled'
      const file = await open(t.path, 'r')
      const hash = createHash('md5')
      try {
        const before = await file.stat()
        if (!before.isFile() || !before.size || before.size > 512 * 1024 * 1024) return 'ineligible'
        for await (const chunk of file.createReadStream({autoClose: false, signal, end: before.size - 1})) hash.update(chunk)
        const after = await file.stat()
        if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) return 'cancelled'
      } finally {
        await file.close()
      }
      if (!current()) return 'cancelled'
      const results = await matchNetEase(ref, hash.digest('hex'), AbortSignal.any([signal, AbortSignal.timeout(8000)]))
      const hit = rankSources(ref, results)[0]
      if (!hit || hit.score < 6) return 'unmatched'
      const next = additions(t, hit.t, prefs)
      if (!Object.keys(next).length) return 'unmatched'
      if (!current() || !this.tracks().includes(t)) return 'cancelled'
      t.localMatch = { ...t.localMatch, ...next }
      this.lib.s.tracks[t.id] = publicInfo(t)
      trackChanged(this.lib.s, t.id)
      this.invalidate()
      this.refresh()
      return 'updated'
    } finally {
      this.confirming = false
    }
  }
  async request(restore: boolean, selected?: Set<string>, fields?: (keyof LocalMatch)[]) {
    if (this.task || this.confirming) return ''
    const s = this.lib.s,
      en = s.prefs.language === 'en'
    const prefs = { ...s.prefs }
    if (fields) {
      prefs.fillTitle = fields.includes('title')
      prefs.fillArtist = fields.includes('artist')
      prefs.fillAlbum = fields.includes('album')
      prefs.fillCover = fields.includes('cover')
    }
    const rows = this.tracks().filter((t) => {
      if (selected && !selected.has(t.id)) return false
      if (restore) return t.localMatch && (!fields || fields.some((k) => t.localMatch?.[k]))
      return wantsMatch(t, prefs) && !!matchReference(t)
    })
    if (!rows.length) return en ? 'No matching tracks.' : '没有符合条件的曲目。'
    this.confirming = true
    try {
      const ok = await ask({
        kind: 'settings',
        danger: restore,
        title: restore
          ? en
            ? 'Restore local information?'
            : '还原本地信息？'
          : en
            ? 'Look up missing information?'
            : '联网补全缺失信息？',
        description: restore
          ? en
            ? 'Remove online additions for ' +
              rows.length +
              ' tracks. Your files and tags will stay unchanged.'
            : '移除 ' + rows.length + ' 首歌曲的在线补全信息，保留原文件与标签。'
          : en
            ? 'Send titles and artists for ' +
              rows.length +
              ' tracks to music providers. Only missing fields in this library will change.'
            : '将 ' +
              rows.length +
              ' 首歌曲的歌名和歌手发送给在线音乐服务。仅补全曲库中的缺失项，不改写文件。',
        items: rows.slice(0, 8).map((t) => ({ title: t.title, detail: t.artist })),
        confirm: restore ? (en ? 'Restore' : '还原') : en ? 'Start' : '开始补全'
      })
      if (ok !== 'confirm' || (!fields && matchFields.some((k) => prefs[k] !== s.prefs[k]))) return ''
      this.pending.clear()
      if (restore) {
        const current = new Set(s.lists.find((list) => list.id === 'local')?.ids)
        let n = 0
        for (const t of rows)
          if (current.has(t.id) && this.lib.data[t.id] === t && t.localMatch) {
            if (fields) for (const key of fields) delete t.localMatch[key]
            if (!fields || !Object.keys(t.localMatch).length) delete t.localMatch
            s.tracks[t.id] = publicInfo(t)
            trackChanged(s, t.id)
            n++
          }
        this.invalidate()
        this.progress = { state: 'idle', total: 0, done: 0, updated: 0, failed: 0 }
        this.refresh()
        return en ? 'Restored tracks · ' + n : '已还原 ' + n + ' 首歌曲'
      }
      this.task = new AbortController()
      void this.run(rows, prefs, this.task.signal)
      return ''
    } finally {
      this.confirming = false
    }
  }
  private async run(rows: Local[], prefs: Prefs, signal: AbortSignal) {
    const progress: MatchProgress = { state: 'running', total: rows.length, done: 0, updated: 0, failed: 0 }
    this.progress = progress
    const started = performance.now()
    let published = started,
      publishedCount = 0,
      failures = 0
    let members = this.lib.s.lists.find((list) => list.id === 'local')?.ids
    let included = new Set(members)
    const present = (id: string) => {
      const ids = this.lib.s.lists.find((list) => list.id === 'local')?.ids
      if (ids !== members || ids?.length !== included.size) {
        members = ids
        included = new Set(ids)
      }
      return included.has(id)
    }
    for (const t of rows) {
      if (signal.aborted) return
      const failedBefore = progress.failed
      const ref = matchReference(t)
      const current = () => !signal.aborted && this.lib.data[t.id] === t && present(t.id)
      if (ref && current()) {
        try {
          const query = ref.title + ' ' + ref.artist
          let responded = false
          let near: Candidate | undefined
          for (const source of ['QQ', 'NC']) {
            const deadline = AbortSignal.any([signal, AbortSignal.timeout(5500)])
            const results = await this.search(query, source, 1, deadline).catch(() => null)
            if (!current()) break
            if (!results || deadline.aborted) continue
            responded = true
            const match = rankSources(ref, results)[0]
            if (!match || match.score < 6) {
              for (const hit of results) {
                const candidate = reviewCandidate(t, ref, hit, source, prefs)
                if (candidate && (!near || Math.abs(candidate.duration - ref.duration) < Math.abs(near.duration - ref.duration)))
                  near = candidate
              }
              continue
            }
            near = undefined
            const next = additions(t, match.t, prefs)
            if (!Object.keys(next).length) continue
            t.localMatch = { ...t.localMatch, ...next }
            this.lib.s.tracks[t.id] = publicInfo(t)
            trackChanged(this.lib.s, t.id)
            progress.updated++
            break
          }
          if (near && current()) this.pending.set(t.id, near)
          if (!responded && !signal.aborted) progress.failed++
        } catch {
          if (!signal.aborted) progress.failed++
        }
      }
      if (signal.aborted) return
      progress.done++
      const now = performance.now()
      if (now - started >= 1000) progress.rate = Math.round((progress.done * 600000) / (now - started)) / 10
      if (progress.updated !== publishedCount && now - published > 2000) {
        this.refresh()
        published = now
        publishedCount = progress.updated
      }
      if (progress.done === rows.length) break
      // Empty results are valid. Back off only when both providers failed.
      failures = progress.failed > failedBefore ? failures + 1 : 0
      const pause = failures >= 3 ? 30000 : 500
      if (failures >= 3) {
        progress.resumeAt = Date.now() + pause
        failures = 0
      }
      await delay(pause, undefined, { signal }).catch(() => {})
      delete progress.resumeAt
    }
    if (!signal.aborted) {
      this.invalidate()
      progress.pendingReview = this.pending.size
      progress.state = 'done'
      this.task = undefined
      this.refresh()
    }
  }
}
