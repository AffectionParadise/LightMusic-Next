import { responseBytes } from '../../services/media/remote'
import { arrangeVoices, parseLyric, type Line } from '../../core/lyrics'
import { textFormat } from '../../services/lyrics/sourceLyrics'
import { decodeLyrics } from '../../services/lyrics/decodeLyrics'
import type { ConnectionOptions, ServiceState } from '../../shared/connections'

export type StageSong = {
  title: string; artist: string; album: string; duration: number; lines: Line[]
  clipStartMs?: number
  offset?: number
}
type Data = Record<string, unknown>
function record(v: unknown): Data {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Data) : {}
}
function text(v: unknown, max = 512) {
  return typeof v === 'string' ? v.slice(0, max) : ''
}
function seconds(v: unknown) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 604800 ? v : 0
}
const blank = (): StageSong => ({ title: '', artist: '', album: '', lines: [], duration: 0 })
// Stage accepts in-memory text only. Do not pass arbitrary format hints
// through to the archive, score or binary caption readers.
const stageFormats = new Set([
  'lrc', 'awlrc', 'fia', 'qrc', 'yrc', 'vtt', 'ttml', 'amll', 'json', 'alrc', 'eslrc', 'elrc', 'spl', 'lys', 'lyl', 'lqe'
])
async function lines(raw: unknown, sub: unknown, hint: unknown) {
  const lyric = text(raw, 524288)
  if (!lyric.trim() || lyric.split('\n').length > 5000) throw Error()
  const requested = typeof hint === 'string' ? hint.trim().toLowerCase() : ''
  const type = stageFormats.has(requested) ? requested : textFormat(lyric)
  const format = stageFormats.has(type) ? type : 'lrc'
  const result = await decodeLyrics(Buffer.from(lyric), format)
  const data = parseLyric(
    result.lyric, text(sub, 262144) || result.translation, result.roman, result.voices, result.kana
  )
  if (!data.length || data.length > 5000) throw Error()
  return data
}
function capLines(data: Data, basis: ConnectionOptions['basis']): Line[] {
  if (!Array.isArray(data.lyrics)) throw Error()
  const details = new Map<number, Data>()
  if (Array.isArray(data.lyrics_detailed))
    for (const v of data.lyrics_detailed) {
      const item = record(v)
      details.set(Number(item.lyric_index), item)
    }
  const parsed = data.lyrics.slice(0, 5000).map((v, i) => {
    const l = record(v)
    const words = details.get(Number(l.index ?? i))?.words ?? record(l.text_detailed).words
    return {
      time: timestamp(l[basis] ?? l.timestamp),
      text: text(l.text, 4096),
      sub: text(l.sub_text, 4096),
      words: Array.isArray(words)
        ? words.slice(0, 512).map((v) => {
            const w = record(v),
              startTime = seconds(w[basis] ?? w.timestamp)
            return { text: text(w.text), startTime, endTime: startTime + seconds(w.duration) }
          })
        : []
    }
  })
  return arrangeVoices(parsed)
}
function timestamp(t: unknown) {
  return typeof t === 'number' && Number.isFinite(t) && t >= 0 && t <= 604800 ? t : -1
}

// Stage input is a separate display clock. It never seeks, replaces or pauses the audio queue.
export class StageInput {
  song?: StageSong
  players: string[] = []
  status: ServiceState = 'off'
  private anchor = 0
  private at = 0
  paused = true
  private version = 0
  private socket?: WebSocket
  private retry?: ReturnType<typeof setTimeout>
  private timeout?: ReturnType<typeof setTimeout>
  private controller?: AbortController
  private epoch = 0
  get position() {
    const t = this.at + (this.paused ? 0 : (performance.now() - this.anchor) / 1000)
    return this.song?.duration ? Math.min(t, this.song.duration) : t
  }
  private clock(at: number, paused: boolean) {
    this.at = seconds(at)
    this.anchor = performance.now()
    this.paused = paused
  }
  clear() {
    this.version++
    this.song = undefined
    this.clock(0, true)
  }
  async receive(path: string, value: unknown) {
    const d = record(value)
    if (d.paused !== undefined && typeof d.paused !== 'boolean') throw Error()
    for (const n of [d.positionMs, d.durationMs])
      if (n !== undefined && (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 604800000))
        throw Error()
    if (path === '/stage/lyrics/clock') {
      if (!this.song || d.positionMs === undefined) throw Error()
      this.clock(Number(d.positionMs) / 1000, d.paused === undefined ? this.paused : d.paused === true)
      return
    }
    const { clipStartMs, offset } = d
    if (clipStartMs !== undefined && (typeof clipStartMs !== 'number' ||
      !Number.isSafeInteger(clipStartMs) || clipStartMs < 0 || clipStartMs > 604800000)) throw Error()
    if (offset !== undefined && (typeof offset !== 'number' ||
      !Number.isSafeInteger(offset) || Math.abs(offset) > 604800000)) throw Error()
    const source = record(d.lyricSource)
    const title = text(d.title)
    const raw = source.lrcContent ?? source.textContent ?? d.lyricsText
    if (!raw && (!title || d.lyricSource !== undefined)) throw Error()
    const version = ++this.version
    const parsed = raw
      ? await lines(
          raw,
          source.tLrcContent ?? source.translationContent,
          source.formatHint ?? d.lyricsFormat
        )
      : []
    if (version !== this.version) throw Error()
    this.song = {
      title,
      artist: text(d.artist),
      album: text(d.album),
      duration: seconds(Number(d.durationMs) / 1000),
      ...(clipStartMs !== undefined && { clipStartMs }),
      ...(offset !== undefined && { offset }),
      lines: parsed
    }
    this.clock(Number(d.positionMs ?? 0) / 1000, d.paused === true)
  }
  async ingest(cfg: ConnectionOptions, packet: unknown) {
    const p = record(packet),
      d = record(p.data)
    if (cfg.source === 'now') {
      switch (p.event) {
        case 'Track': {
          const title = text(d.title),
            artist = text(d.author)
          if (this.song?.title === title && this.song.artist === artist) return
          this.clear()
          if (title || artist) {
            this.song = { ...blank(), title, artist, album: text(d.album), duration: seconds(d.duration) }
            this.clock(0, false)
          }
          break
        }
        case 'Lyric': {
          const id = ++this.version
          const parsed =
            d.lrc || d.karaokeLyric
              ? await lines(d.lrc || d.karaokeLyric, d.translatedLyric, d.lrc ? 'lrc' : 'yrc')
              : []
          if (id === this.version) this.song = { ...(this.song ?? blank()), lines: parsed }
          break
        }
        case 'PlayerProgress':
          this.clock(Number(d.progress) / 1000, this.paused)
          break
        case 'PlayerProgressReplay':
          this.clock(0, false)
          break
        case 'PlayerPauseState':
          this.clock(
            d.seekbarCurrentPosition === undefined
              ? this.position
              : Number(d.seekbarCurrentPosition) / 1000,
            d.isPaused === true
          )
          break
      }
    } else if (cfg.source === 'cap') {
      if (cfg.player && p.player && cfg.player !== p.player) return
      const state = this.song ?? blank()
      switch (p.type) {
        case 'player_clear':
        case 'player_switch':
          if (!cfg.sticky || d.to) this.clear()
          else this.clock(this.position, true)
          break
        case 'status_update':
          this.clock(this.position, d.status !== 'playing')
          break
        case 'song_info_update': {
          const title = text(d.name) || text(d.title)
          if (title !== state.title) this.clock(0, this.paused)
          this.song = { ...(title === state.title ? state : blank()), title, artist: text(d.singer) }
          break
        }
        case 'all_lyrics':
          this.song = {
            ...state,
            title: state.title || text(d.title),
            duration: seconds(d.duration),
            lines: capLines(d, cfg.basis)
          }
          this.clock(seconds(d.position ?? d.play_time), this.paused)
          break
        case 'lyric_update':
        case 'playback_pause':
        case 'playback_resume':
          this.clock(
            seconds(d.position ?? this.position),
            p.type === 'lyric_update' ? this.paused : p.type === 'playback_pause'
          )
          break
      }
    }
  }
  stop() {
    this.epoch++
    this.controller?.abort()
    clearTimeout(this.retry)
    clearTimeout(this.timeout)
    this.socket?.close()
    this.socket = undefined
    this.status = 'off'
    this.players = []
    this.clear()
  }
  start(cfg: ConnectionOptions) {
    this.stop()
    if (!cfg.stage || cfg.source === 'api') return
    const epoch = this.epoch,
      cap = cfg.source === 'cap'
    const host = '127.0.0.1:' + (cap ? cfg.capPort : cfg.nowPort)
    if (cap) {
      const controller = (this.controller = new AbortController())
      void fetch('http://' + host + '/service-status', {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2500)]),
        redirect: 'error'
      })
        .then(async (res) => {
          if (!res.ok || !res.body) return
          const content = (await responseBytes(res, 32768)).toString('utf8')
          const players = record(record(JSON.parse(content)).data).player_support
          if (this.epoch === epoch && Array.isArray(players))
            this.players = players
              .filter((v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v))
              .slice(0, 100)
        })
        .catch(() => {})
    }
    const retry = () => {
      if (epoch !== this.epoch) return
      clearTimeout(this.timeout)
      this.status = 'failed'
      if (cap && cfg.sticky) this.clock(this.position, true)
      else this.clear()
      this.retry = setTimeout(connect, 4000)
    }
    const connect = () => {
      if (epoch !== this.epoch) return
      this.status = 'starting'
      let ws: WebSocket
      try {
        ws = this.socket = new WebSocket(
          'ws://' + host + (cap ? (cfg.player ? '/' + cfg.player : '') + '/ws' : '/api/ws/lyric')
        )
      } catch {
        retry()
        return
      }
      this.timeout = setTimeout(() => ws.close(), 5500)
      ws.onopen = () => {
        if (epoch === this.epoch) {
          clearTimeout(this.timeout)
          this.status = 'active'
        }
      }
      ws.onclose = retry
      ws.onerror = () => ws.close()
      ws.onmessage = ({ data }) => {
        if (epoch !== this.epoch || typeof data !== 'string' || data.length > 2_000_000) return
        try {
          void this.ingest(cfg, JSON.parse(data)).catch(() => {})
        } catch {
          /* Ignore unrelated messages. */
        }
      }
    }
    connect()
  }
}
