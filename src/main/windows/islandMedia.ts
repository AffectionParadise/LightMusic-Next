import { parseLyric, type Line } from '../../core/lyrics'
import { rasterMime } from '../../shared/picture'
import type { IslandAction, IslandClock, IslandMedia, IslandPlayer, IslandState } from '../../shared/island'
import type { LyricsData } from '../../services/lyrics/lyricFormats'
import { windowsMedia, type MediaReport, type MediaTrack } from '../integrations/windowsMedia'
import { artistNames, displayText } from '../../shared/displayText'
import { creditAt, creditLabels, type VisitCredit } from '../../shared/trackCredits'

export type LyricsLookup = (
  track: MediaTrack,
  online: boolean,
  preferred: string,
  signal: AbortSignal
) => Promise<LyricsData | undefined>

export function provider(name: string) {
  if (/cloudmusic|netease.*music|网易云音乐/i.test(name)) return 'NC'
  if (/qq[ ._-]*(?:music|音乐)/i.test(name)) return 'QQ'
  return 'auto'
}
function playerLabel({ id, name }: IslandPlayer): IslandPlayer {
  const source = provider(name)
  if (/^Microsoft\.ZuneMusic_.+!Microsoft\.ZuneMusic$/i.test(name)) return { id, name: 'Windows Media Player' }
  const label = name
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\.exe$/i, '')
    .slice(0, 64)
  return { id, name: source === 'NC' ? '网易云音乐' : source === 'QQ' ? 'QQ 音乐' : label || 'Windows' }
}

// SMTC exposes one unstructured string. Keep punctuation in names such as
// AC/DC and R&B, and only treat ambiguous punctuation as a separator in
// Chinese bylines. No ID from the internal queue is valid for a Windows track.
function mediaLabels(track: MediaTrack, player: IslandPlayer) {
  const raw = track.artist.replace(/\\+u(002f|003b|3001|ff0f|ff1b|ff06)/gi, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16)))
  const names = artistNames(raw).flatMap(part => part
    .split(/[;；／]|(?<=\p{Script=Han})\s*[&＆,，]|[&＆,，]\s*(?=\p{Script=Han})/u)
    .map(name => name.trim()).filter(Boolean)).slice(0, 30)
  const site = provider(player.name)
  return {
    title: displayText(track.title) || player.name,
    album: displayText(track.album),
    artist: names.join(' / '),
    credits: names.map(name => ({ name })),
    source: site === 'auto' ? undefined : site
  }
}
function artwork(text: string) {
  const bytes = Buffer.from(text, 'base64')
  const mime = rasterMime(bytes)
  if (mime && bytes.length <= 2097152) return 'data:' + mime + ';base64,' + bytes.toString('base64')
}

type Anchor = { at: number; position: number; rate: number; duration: number }
export function position(anchor: Anchor, now: number) {
  return Math.min(
    anchor.duration,
    Math.max(0, anchor.position + (Math.max(0, now - anchor.at) * anchor.rate) / 1000)
  )
}
export function timeline(track: MediaTrack, now: number, previous?: Anchor): Anchor {
  const { duration, updated, playing, rate } = track
  // Some apps only publish a new timestamp on seek. Don't count time paused
  // when their transport status changes without a fresh position sample.
  const speed = playing ? (rate > 0 && rate <= 16 ? rate : 1) : 0
  if (previous && previous.at >= updated && previous.duration === duration) {
    if (previous.rate === speed) return previous
    return { at: now, position: position(previous, now), rate: speed, duration }
  }
  const at = updated > 0 && updated <= now && now - updated < 86400000 ? updated : now
  return { at, position: track.position, rate: speed, duration }
}

let sequence = 0
// Negative generations never overlap LightMusic playback sessions. No data
// from a Windows session enters the queue, audio graph, history or main UI.
export function islandMedia(
  lookup: LyricsLookup,
  changed: () => void,
  tick: (clock: IslandClock) => void,
  connect = windowsMedia
) {
  let session = --sequence
  const media: IslandMedia = {
    pin: 0,
    players: [],
    status: 'connecting',
    online: false,
    previous: false,
    next: false,
    seek: false
  }
  let track: MediaTrack | undefined, anchor: Anchor | undefined, cover: string | undefined
  let labels: ReturnType<typeof mediaLabels> | undefined
  let visit = 0
  let waitingForTimeline = false
  let lines: Line[] = []
  let job: AbortController | undefined
  let ticker: NodeJS.Timeout | undefined, notice: NodeJS.Timeout | undefined
  let closed = false
  function time() {
    return anchor ? position(anchor, Date.now()) : 0
  }
  function clearTrack() {
    job?.abort()
    job = undefined
    clearInterval(ticker)
    clearTimeout(notice)
    ticker = undefined
    track = anchor = cover = undefined
    labels = undefined
    visit++
    lines = []
    session = --sequence
    media.previous = media.next = media.seek = false
  }
  function load() {
    job?.abort()
    job = undefined
    lines = []
    if (!track?.title || !track.artist || !anchor?.duration || !media.player) return
    const song = track,
      preferred = provider(media.player.name)
    const request = (job = new AbortController())
    const { signal } = request
    const timer = setTimeout(() => {
      void lookup(song, media.online, preferred, signal)
        .then((data) => {
          if (!signal.aborted && data?.lyric) {
            const parsed = parseLyric(data.lyric, data.translation, data.roman, data.voices, data.kana)
            if (parsed.length) lines = parsed
          }
        })
        .catch(() => {})
        .finally(() => {
          if (signal.aborted) return
          job = undefined
          changed()
        })
    }, 300)
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  }
  function receive(report?: MediaReport) {
    if (closed) return
    const next = report?.track
    const before = JSON.stringify(media)
    media.players = report?.players.map(playerLabel) || []
    const selected = media.players.find((p) => p.id === (media.pin || next?.id))
    const status = media.status
    if (!next || !selected || selected.id !== next.id) {
      const reset = !!track
      if (reset) clearTrack()
      media.player = media.pin ? selected || media.player : undefined
      media.status = report ? 'waiting' : 'unavailable'
      if (reset || JSON.stringify(media) !== before) changed()
      return
    }
    const changedSong = track?.title !== next.title || track?.artist !== next.artist
    const fresh = !track || track.id !== next.id || track.revision !== next.revision ||
      changedSong || track.album !== next.album || media.player?.name !== selected.name
    // Title, artwork and timeline are independent SMTC updates. Never reuse the
    // prior song's running clock while the new position is still outstanding.
    waitingForTimeline =
      track?.id === next.id &&
      (waitingForTimeline || changedSong) &&
      track.updated === next.updated &&
      track.position === next.position &&
      track.duration === next.duration
    const duration =
      !waitingForTimeline && next.duration > 0 && next.duration <= 86400 && next.updated > 0
        ? next.duration
        : 0
    const reload =
      fresh || !!anchor?.duration !== !!duration || Math.abs((anchor?.duration || 0) - duration) > 3
    const update =
      fresh ||
      track?.playing !== next.playing ||
      track?.toggle !== next.toggle ||
      anchor?.duration !== duration ||
      report.cover !== undefined
    if (fresh) {
      clearTrack()
      labels = mediaLabels(next, selected)
    }
    media.player = selected
    media.status = !fresh && status === 'rejected' ? 'rejected' : 'connected'
    if (report.accepted === false && !fresh) {
      media.status = 'rejected'
      clearTimeout(notice)
      notice = setTimeout(() => {
        media.status = 'connected'
        changed()
      }, 2400)
    }
    media.previous = next.previous
    media.next = next.next
    media.seek = next.seek && duration > 0
    const oldTime = time()
    anchor = timeline({ ...next, duration }, Date.now(), anchor)
    track = next
    if (report.cover !== undefined) cover = report.cover ? artwork(report.cover) : undefined
    if (reload) load()
    if (next.playing && duration) {
      ticker ??= setInterval(
        () => tick({ session, time: time(), duration: anchor!.duration, levels: [] }),
        100
      )
    } else {
      clearInterval(ticker)
      ticker = undefined
    }
    if (update || reload || before !== JSON.stringify(media) || (!next.playing && time() !== oldTime))
      changed()
  }

  const connection = connect(receive)
  return {
    get session() {
      return session
    },
    get unavailable() {
      return media.status === 'unavailable'
    },
    snapshot(base: IslandState): IslandState {
      return {
        ...base,
        // The local source may still be tuned to a station in the background.
        liveFm: false,
        songSections: undefined,
        session,
        playing: !!track?.playing,
        stopping: false,
        duration: anchor?.duration || 0,
        time: time(),
        media,
        track: labels && {
          title: labels.title,
          artist: labels.artist,
          album: labels.album,
          by: creditLabels(labels),
          video: false,
          cover
        },
        available: !!track?.toggle,
        liked: false,
        loadingLyrics: !!job,
        error: false,
        volume: 0,
        mute: false,
        lines
      }
    },
    visitArtist(slot: number, open: VisitCredit) {
      if (closed || !track || !labels || slot < 0) return
      const target = creditAt(labels, slot)
      if (!target) return
      // A click may arrive after Windows changed tracks but before our next
      // scheduled poll. Confirm against a read started after this click.
      const token = ++visit
      const expires = Date.now() + 2000
      connection.request({
        action: 'poll', pin: media.pin, revision: track.revision,
        verified() {
          if (closed || token !== visit || Date.now() > expires) return
          visit++
          open(target)
        }
      })
    },
    select(pin: number) {
      if (pin === media.pin) return
      const selected = media.players.find((p) => p.id === pin)
      if (pin && !selected) return
      clearTrack()
      media.pin = pin
      media.player = selected
      media.status = 'connecting'
      connection.request({ action: 'poll', pin, revision: 0 })
      changed()
    },
    act(action: IslandAction, value?: number) {
      if (action === 'online') {
        media.online = !media.online
        load()
        changed()
        return
      }
      if (!track) return
      if (action === 'seek') {
        if (
          !media.seek ||
          value === undefined ||
          !Number.isFinite(value) ||
          value < 0 ||
          value > anchor!.duration
        )
          return
      } else if (action !== 'toggle' && action !== 'previous' && action !== 'next') return
      if (action === 'previous' || action === 'next') visit++
      if (track[action])
        connection.request({ action, pin: media.pin, revision: track.revision, time: value })
    },
    close() {
      closed = true
      clearTrack()
      connection.close()
    }
  }
}
