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
  signal: AbortSignal,
  onLocalCover: (cover: string) => void
) => Promise<(LyricsData & { localCover?: string; onlineMatch?: boolean }) | undefined>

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
  // Validate before splitting and whitespace cleanup. Only the punctuation
  // escapes we display are allowed in an otherwise path-free search term.
  const unsafe = [track.title, raw].some(field =>
    /[\\:\r\n]|^\s*\/|(?:^|\s)\.\.?\//.test(field.replace(/\\+u(?:002[267f]|003[ce]|00a0)/gi, ' ')))
  const names = artistNames(raw).flatMap(part => part
    .split(/[;；／]|(?<=\p{Script=Han})\s*[&＆,，]|[&＆,，]\s*(?=\p{Script=Han})/u)
    .map(name => name.trim()).filter(Boolean)).slice(0, 30)
  const site = provider(player.name)
  const title = displayText(track.title)
  return {
    unsafe: unsafe || !title,
    title: title || player.name,
    album: displayText(track.album),
    artist: names.join(' / '),
    credits: names.map(name => ({ name })),
    source: site === 'auto' ? undefined : site
  }
}
// SMTC can turn embedded artwork into a Windows bitmap. Accept only complete,
// bounded RGB/bitfield thumbnails here, without changing the network allowlist.
function bitmap(bytes: Buffer) {
  if (bytes.length < 54 || bytes.readUInt16LE(0) !== 0x4d42) return false
  const header = bytes.readUInt32LE(14), offset = bytes.readUInt32LE(10)
  const width = bytes.readInt32LE(18), height = Math.abs(bytes.readInt32LE(22))
  const depth = bytes.readUInt16LE(28), compression = bytes.readUInt32LE(30)
  if (![40, 108, 124].includes(header) || bytes.readUInt16LE(26) !== 1 ||
      ![24, 32].includes(depth) || !(compression === 0 || (compression === 3 && depth === 32)) ||
      width < 1 || !height || width > 4096 || height > 4096) return false
  const masks = compression === 3 && header === 40 ? 12 : 0
  if (offset < 14 + header + masks || offset + Math.ceil(width * depth / 32) * 4 * height !== bytes.length)
    return false
  // PotPlayer omits the 40-byte DIB header from bfSize. Correct just that
  // variant, only after checking every row is present in the actual stream.
  const size = bytes.readUInt32LE(2)
  if (size === bytes.length) return true
  if (header !== 40 || offset !== 54 || size !== bytes.length - header) return false
  bytes.writeUInt32LE(bytes.length, 2)
  return true
}
function artwork(text: string) {
  const bytes = Buffer.from(text, 'base64')
  if (bytes.length > 2097152) return
  const mime = rasterMime(bytes) || (bitmap(bytes) && 'image/bmp')
  if (mime) return 'data:' + mime + ';base64,' + bytes.toString('base64')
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
  let pickerSession: number | undefined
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
  let localCover: string | undefined, sharedCover: string | undefined
  // Only a confirmed duration identifies a recording. A player name or
  // album alone is insufficient when artwork and credits arrive separately.
  type Recording = { id: number; image?: string; online?: { lines: Line[]; until: number } }
  const recent = new Map<string, Recording>()
  let recording: Recording | undefined
  function identify(song: MediaTrack, player: IslandPlayer, duration: number) {
    if (!song.title || !song.artist || !duration) return
    const key = JSON.stringify([player.id, player.name, song.title, song.artist, song.album, duration])
    const entry = recent.get(key) ?? { id: player.id }
    recent.delete(key)
    recent.set(key, entry)
    if (recent.size > 4) recent.delete(recent.keys().next().value!)
    return entry
  }
  let labels: ReturnType<typeof mediaLabels> | undefined
  let visit = 0
  // Keep each live player's raw sample and effective clock together. Pinning
  // another player must not undo a seek or count time spent paused.
  const samples = new Map<number, { track: MediaTrack; waiting: boolean; anchor: Anchor }>()
  let lines: Line[] = []
  let job: AbortController | undefined
  let ticker: NodeJS.Timeout | undefined, notice: NodeJS.Timeout | undefined
  let closed = false
  function time() {
    return anchor ? position(anchor, Date.now()) : 0
  }
  function clearTrack() {
    // A source selection can be sent from the connecting card just as its
    // first track arrives. Only the picker may use that trackless session.
    pickerSession = track ? undefined : session
    job?.abort()
    job = undefined
    clearInterval(ticker)
    clearTimeout(notice)
    ticker = undefined
    track = anchor = cover = localCover = sharedCover = recording = undefined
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
    if (!track || !labels?.artist || labels.unsafe || !anchor?.duration || !media.player) return
    const song = { ...track, title: labels.title, artist: labels.artist, album: labels.album },
      preferred = provider(media.player.name)
    // A quick return should not pick a different provider's timing. Still
    // recheck the local library in case a sidecar or cover has been added.
    const entry = recording
    const last = entry?.online
    const cached = media.online && last && last.until > Date.now() ? last.lines : undefined
    if (cached) lines = cached
    const request = (job = new AbortController())
    const { signal } = request
    const timer = setTimeout(() => {
      void lookup(song, media.online && !cached, preferred, signal, (image) => {
        if (signal.aborted || localCover === image) return
        localCover = image
        if (!cover) changed()
      })
        .then((data) => {
          if (signal.aborted) return
          localCover = data?.localCover
          if (data?.lyric) {
            const parsed = parseLyric(data.lyric, data.translation, data.roman, data.voices, data.kana)
            if (parsed.length && (!cached || parsed.some(line => line.time >= 0))) {
              lines = parsed
              if (entry) entry.online = data.onlineMatch && parsed.length <= 500
                ? { lines: parsed, until: Date.now() + 90000 } : undefined
            }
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
    for (const id of samples.keys()) {
      if (!media.players.some(p => p.id === id)) samples.delete(id)
    }
    for (const [key, entry] of recent) {
      if (!samples.has(entry.id)) recent.delete(key)
    }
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
    const sample = samples.get(next.id), prior = sample?.track
    const sameSong = !!prior && prior.title === next.title && prior.artist === next.artist &&
      (!prior.album || !next.album || prior.album === next.album)
    const fresh = !track || track.id !== next.id || track.revision !== next.revision ||
      !sameSong || track.album !== next.album || media.player?.name !== selected.name
    // Title, artwork and timeline are independent SMTC updates. Never reuse the
    // prior song's running clock while the new position is still outstanding.
    const unchanged = !!prior && prior.updated === next.updated &&
      prior.position === next.position && prior.duration === next.duration
    const waitingForTimeline = unchanged && (sample?.waiting || !sameSong)
    // Windows Media Player can accept a paused seek without publishing the
    // new timestamp until Play. A fresh sample always wins over our target.
    const seek = !next.playing && !waitingForTimeline ? report.acceptedSeek : undefined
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
    const previous = seek === undefined && sameSong && (unchanged || next.updated < prior.updated)
      ? sample?.anchor : undefined
    anchor = timeline({ ...next, duration, position: seek ?? next.position }, Date.now(), previous)
    samples.set(next.id, { track: next, waiting: waitingForTimeline, anchor })
    if (fresh || anchor.duration !== sample?.anchor.duration) recording = identify(next, selected, duration)
    track = next
    if (report.fallbackCover && report.cover) {
      sharedCover = artwork(report.cover)
    } else if (report.cover !== undefined) {
      sharedCover = undefined
      cover = report.cover ? artwork(report.cover) : undefined
      if (recording) recording.image = cover
    } else if (recording && cover && !sample?.anchor.duration) {
      recording.image = cover
    }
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
    accepts(action: IslandAction, token: unknown) {
      return !closed && (token === session ||
        (action === 'source' && pickerSession !== undefined && token === pickerSession))
    },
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
          cover: cover || localCover || recording?.image || sharedCover
        },
        available: !!track?.toggle,
        liked: false,
        loadingLyrics: !!job && !lines.length,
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
        if (!media.online) for (const entry of recent.values()) entry.online = undefined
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
      samples.clear()
      recent.clear()
      clearTrack()
      connection.close()
    }
  }
}
