import { createHash } from 'node:crypto'
import { open, stat } from 'node:fs/promises'
import { z } from 'zod'
import { matchNetEase } from '../../services/catalogue/neteaseDetails'
import type { MatchSelection, MatchStatus } from '../../shared/netease'
import { selectedLocalLyrics } from '../../services/lyrics/songLyrics'
import type { LyricsData } from '../../services/lyrics/lyricFormats'
import { trackChanged } from '../../core/queueTransfer'
import { setTimeout as delay } from 'node:timers/promises'
import { matchFields, type LocalMatch, type MatchProgress } from '../../shared/localLibrary'
import type { Local, Prefs } from '../../shared/model'
import { ask } from '../decision'
import { publicInfo, type Library } from './library'
import { MatchRate } from './matchRate'
import { fillGroups } from '../../shared/fillOrder'
import { channels, songChannels, type SourceId } from '../../shared/sources'
import { matchReference, wantsMatch, additions, selectFields, matchSignature, type Candidate } from './metadataCandidates'

export { matchReference, wantsMatch, additions }

type Search = (query: string, source: string, page: number, signal: AbortSignal) => Promise<Local[]>

// 个别来源在额外查询封面时不能及时中断。超时后允许下一来源继续，迟到的响应不再参与本次匹配。
async function lookup(search: Search, query: string, source: SourceId, signal: AbortSignal) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(5500)])
  let cancel!: () => void
  const expired = new Promise<void>(resolve => { cancel = resolve })
  deadline.addEventListener('abort', cancel, { once: true })
  try {
    deadline.throwIfAborted()
    const result = await Promise.race([search(query, source, 1, deadline), expired])
    if (!deadline.aborted && Array.isArray(result)) return result
  } catch {
    // 仅当整组都没有返回有效响应时才计入失败退避。
  } finally {
    deadline.removeEventListener('abort', cancel)
  }
}

export const matchSelection = z.strictObject({
  metadata: z.enum(['keep', 'online', 'imported']),
  cover: z.enum(['keep', 'online', 'embedded']),
  lyrics: z.enum(['keep', 'sidecar', 'embedded', 'online', 'automatic'])
})
const originalMatch: MatchSelection = { metadata: 'online', cover: 'online', lyrics: 'keep' }
export class MetadataFill {
  private rate?: MatchRate
  progress: MatchProgress = { state: 'idle', total: 0, done: 0, updated: 0, failed: 0 }
  private task?: AbortController
  private confirming = false
  private readonly pending = new Map<string, Candidate>()
  private decision?: AbortController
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
    // 设置页会轮询监听状态，避免每次心跳或逐曲匹配时遍历整个大型曲库。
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
    if (this.progress.state === 'running') this.progress.rate = this.rate?.read(performance.now())
    return { tracks, eligible, filled, matching: this.progress }
  }
  invalidate() {
    this.totals = undefined
  }
  stop() {
    this.invalidate()
    this.decision?.abort()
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
    const abort = this.decision = new AbortController()
    this.confirming = true
    let accepted = 0, stale = 0
    const labels = { title: tr('歌名', 'Title'), artist: tr('歌手', 'Artist'), album: tr('专辑', 'Album'), cover: tr('封面', 'Cover') }
    try {
      for (const [id, candidate] of this.pending) {
        const { track, reference, artist, album, duration, source, fields } = candidate
        const keys = Object.keys(fields) as (keyof LocalMatch)[]
        const valid = () => this.lib.data[id] === track &&
          s.lists.find(l => l.id === 'local')?.ids.includes(id) &&
          matchSignature(track) === candidate.signature &&
          keys.every(k => !track.localMatch?.[k] && !(k === 'title' ? track.tagTitle : track[k]))
        const answer = valid() ? await ask({
          kind: 'settings',
          title: tr('歌手不同，是否补全？', 'Different artist. Apply this match?'),
          description: tr('仅补全缺失项，保留文件和原始标签。', 'Only fill these missing fields. Files and original tags stay unchanged.') +
            ' ' + keys.map(k => labels[k]).join(' · '),
          items: [
            { title: reference.title, detail: reference.artist + ' · ' + (reference.album || tr('无专辑信息', 'Unknown album')) + ' · ' + reference.duration.toFixed(1) + ' s', badge: tr('本地', 'Local') },
            { title: reference.title, detail: artist + ' · ' + album + ' · ' + duration.toFixed(1) + ' s',
              badge: tr(channels[source], source === 'NC' ? 'NetEase' : source === 'QQ' ? 'QQ Music' : source) }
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
      this.decision = undefined
      this.invalidate()
      this.refresh()
    }
    return tr('已采用 ', 'Applied ') + accepted + (stale ? tr(' · 曲目已变化，跳过 ', ' · Changed tracks skipped ') + stale : '')
  }
  async matchOne(
    t: Local, signal: AbortSignal, current: () => boolean, choices: MatchSelection = originalMatch,
    lookup?: Parameters<typeof selectedLocalLyrics>[2], show?: (data?: LyricsData) => void
  ): Promise<MatchStatus> {
    const ref = matchReference(t)
    const { metadata, cover, lyrics } = choices
    const fill = metadata === 'online'
    const prefs = { fillTitle: fill, fillArtist: fill, fillAlbum: fill, fillCover: cover === 'online' }
    const settings = this.lib.s.prefs
    const lyricAllowed = () => settings.onlineLyrics && !settings.excludedLyrics?.split(',').includes('NC')
    if (lyrics === 'online' && !lyricAllowed()) return 'lyricsOff'
    const online = wantsMatch(t, prefs) || lyrics === 'online'
    const local = metadata === 'imported' || cover === 'embedded' || lyrics !== 'keep'
    if (!t.path || t.source || t.remote || t.video || t.missing || this.confirming || this.task ||
        !this.tracks().includes(t) || (!online && !local) ||
        (online && (!ref || /[\\/]/.test(ref.title + ref.artist)))) return 'ineligible'
    const en = settings.language === 'en'
    const before = { match: t.localMatch, source: t.localLyricChoice, id: t.localLyricMatchId }
    const signature = () => JSON.stringify([t.path, t.modified, t.bytes, t.missing, t.lyricKind, t.cover, t.localMatch,
      t.localLyricChoice, t.localLyricMatchId, matchReference(t)])
    const initial = signature()
    const live = () => current() && !signal.aborted && this.lib.data[t.id] === t && initial === signature()
    this.confirming = true
    try {
      const ok = await ask(online && ref ? {
        kind: 'settings',
        title: en ? 'Match this track with NetEase?' : '用网易云匹配这首歌？',
        description: en
          ? 'Send title, artist, album, duration and file MD5 to NetEase once. Online additions only fill empty fields. A selected online lyric reference is used on later plays when enabled. No audio upload or tag changes.'
          : '仅本次将歌名、歌手、专辑、时长和文件 MD5 摘要发送给网易云。在线资料和封面只补空缺。若选择在线歌词，后续播放时按联网设置取词。不上传音频或改写文件。',
        items: [{title: ref.title, detail: ref.artist}],
        confirm: en ? 'Match once' : '仅匹配本次'
      } : {
        kind: 'settings',
        title: en ? 'Apply local choices?' : '应用本地选择？',
        description: en ? 'Only the selected library fields change. Original tags and files are kept.'
          : '仅修改所选的曲库资料或来源偏好，保留原始标签和文件。',
        items: [{title: t.title, detail: t.artist}],
        confirm: en ? 'Apply' : '应用'
      }, signal)
      if (ok !== 'confirm' || !live()) return 'cancelled'
      let candidate: Local | undefined
      // 用户可同时还原原始标签并查找封面。只按此次操作后保留的专辑判断封面归属。
      const next = { ...t.localMatch }
      if (metadata === 'imported') {
        delete next.title
        delete next.artist
        delete next.album
      }
      if (cover === 'embedded') delete next.cover
      const original = await stat(t.path)
      if (!original.isFile()) return 'ineligible'
      if (online && ref) {
        if (!original.size || original.size > 512 * 1024 * 1024) return 'ineligible'
        const file = await open(t.path, 'r')
        const hash = createHash('md5')
        try {
          for await (const chunk of file.createReadStream({autoClose: false, signal, end: original.size - 1})) hash.update(chunk)
          const after = await file.stat()
          if (original.size !== after.size || original.mtimeMs !== after.mtimeMs || original.ino !== after.ino) return 'cancelled'
        } finally {
          await file.close()
        }
        if (!live()) return 'cancelled'
        const results = await matchNetEase(ref, hash.digest('hex'), AbortSignal.any([signal, AbortSignal.timeout(8000)]))
        if (!live()) return 'cancelled'
        candidate = selectFields({ ...t, localMatch: next }, ref, results, 'NC', prefs, next).best
        if (!candidate) return 'unmatched'
      }
      if (!live()) return 'cancelled'
      const match = Object.keys(next).length ? next : undefined
      const changed = JSON.stringify(before.match) !== JSON.stringify(match)
      const source = lyrics === 'automatic' || lyrics === 'keep' ? undefined : lyrics
      const id = source === 'online' && candidate && !candidate.restricted ? String(candidate.remote?.id ?? '') : undefined
      const data = source && await selectedLocalLyrics(
        { ...t, localLyricChoice: source, localLyricMatchId: id }, signal, lookup, lyricAllowed(), settings
      ).catch(() => undefined)
      const after = await stat(t.path)
      if (!live() || !this.tracks().includes(t) || original.size !== after.size || original.mtimeMs !== after.mtimeMs ||
        original.ino !== after.ino) return 'cancelled'
      if (lyrics === 'online' && !lyricAllowed()) return 'lyricsOff'
      const applyLyrics = lyrics === 'automatic' || !!data
      if (!changed && !applyLyrics) return source ? 'lyricsMissing' : 'unmatched'
      const apply = (fields?: LocalMatch, choice?: Local['localLyricChoice'], key?: string) => {
        if (fields) t.localMatch = fields
        else delete t.localMatch
        if (choice) t.localLyricChoice = choice
        else delete t.localLyricChoice
        if (key) t.localLyricMatchId = key
        else delete t.localLyricMatchId
      }
      apply(changed ? match : before.match, applyLyrics ? source : before.source, applyLyrics ? id : before.id)
      try {
        this.lib.save()
      } catch (error) {
        apply(before.match, before.source, before.id)
        throw error
      }
      this.lib.s.tracks[t.id] = publicInfo(t)
      trackChanged(this.lib.s, t.id)
      this.lib.tracksRevision++
      this.invalidate()
      if (applyLyrics) show?.(data)
      this.refresh()
      return source && !data ? 'partial' : 'updated'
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
    const { preferred, extended } = fillGroups(prefs.fillOrder)
    const names = (ids: typeof songChannels) => ids.map(id => en ? id : channels[id]).join(' → ')
    const offer = !restore && preferred.length > 0 && extended.length > 0
    if (!restore && !preferred.length) return en ? 'No song providers installed.' : '没有可用的歌曲音源。'
    const signatures = rows.map(matchSignature)
    const abort = this.decision = new AbortController()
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
              ' tracks to ' + names(preferred) + '. Only missing fields in this library will change.' +
              (offer ? ' Choose more sources to try ' + names(extended) + ' for missing fields in this batch only.' : '')
            : '将 ' +
              rows.length +
              ' 首歌曲的歌名和歌手发送给 ' + names(preferred) + '。仅补全曲库中的缺失项，不改写文件。' +
              (offer ? '选择更多音源时，本批次仍缺少的字段会继续依次查询 ' + names(extended) + '。' : ''),
        items: rows.slice(0, 8).map((t) => ({ title: t.title, detail: t.artist })),
        alternate: offer ? (en ? 'Use more sources' : '使用更多音源') : undefined,
        confirm: restore ? (en ? 'Restore' : '还原') : en ? 'Start' : '开始补全'
      }, abort.signal)
      if (abort.signal.aborted || (ok !== 'confirm' && !(offer && ok === 'alternate'))) return ''
      if (!restore && s.prefs.metadataIntervalMs !== prefs.metadataIntervalMs)
        return en ? 'Request pace changed. Confirm again.' : '请求节奏已变化，请重新确认。'
      if (!restore && s.prefs.fillOrder !== prefs.fillOrder) return en ? 'Provider order changed. Confirm again.' : '音源顺序已变化，请重新确认。'
      if (!fields && matchFields.some((k) => prefs[k] !== s.prefs[k])) return ''
      this.pending.clear()
      if (restore) {
        const current = new Set(s.lists.find((list) => list.id === 'local')?.ids)
        let n = 0
        for (const [index, t] of rows.entries())
          if (current.has(t.id) && this.lib.data[t.id] === t && t.localMatch && matchSignature(t) === signatures[index]) {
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
      void this.run(rows, signatures, prefs, this.task.signal, ok === 'alternate' ? [...preferred, ...extended] : preferred)
      return ''
    } finally {
      this.confirming = false
      this.decision = undefined
    }
  }
  private async run(rows: Local[], signatures: string[], prefs: Prefs, signal: AbortSignal, sources: SourceId[]) {
    const progress: MatchProgress = { state: 'running', total: rows.length, done: 0, updated: 0, failed: 0 }
    this.progress = progress
    const started = performance.now()
    const rate = (this.rate = new MatchRate(started))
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
    for (const [index, t] of rows.entries()) {
      if (signal.aborted) return
      const failedBefore = progress.failed
      const ref = matchReference(t)
      const current = () => !signal.aborted && this.lib.data[t.id] === t && present(t.id) && matchSignature(t) === signatures[index]
      if (ref && current()) {
        try {
          const query = ref.title + ' ' + ref.artist
          let responded = false
          let near: Candidate | undefined
          const selected: LocalMatch = {}
          for (const source of sources) {
            const results = await lookup(this.search, query, source, signal)
            if (!current()) break
            if (!results) continue
            responded = true
            const group = selectFields(t, ref, results, source, prefs, selected)
            if (group.complete) break
            near ??= group.near
          }
          // 每首歌只发布一次。停止、换文件或标签变化后，不写回半份旧结果。
          if (current()) {
            if (Object.keys(selected).length) {
              t.localMatch = { ...t.localMatch, ...selected }
              this.lib.s.tracks[t.id] = publicInfo(t)
              trackChanged(this.lib.s, t.id)
              progress.updated++
            } else if (near) this.pending.set(t.id, near)
          }
          if (!responded && !signal.aborted) progress.failed++
        } catch {
          if (!signal.aborted) progress.failed++
        }
      }
      if (signal.aborted) return
      progress.done++
      const now = performance.now()
      progress.rate = rate.finish(now)
      if (progress.updated !== publishedCount && now - published > 2000) {
        this.refresh()
        published = now
        publishedCount = progress.updated
      }
      if (progress.done === rows.length) break
      // 空结果有效，仅当所选来源全部失败才退避。
      failures = progress.failed > failedBefore ? failures + 1 : 0
      const pause = failures >= 3 ? 30000 : prefs.metadataIntervalMs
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
