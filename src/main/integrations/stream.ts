import { waitForStage } from '../playback/debugStage'
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname, join } from 'node:path'
import { privateMode } from '../../shared/playHistory'
import { active, type State } from '../../shared/model'
import type { ConnectionOptions, Endpoint, ServiceState } from '../../shared/connections'
import { resolvePalette } from '../../core/palette'
import { lyricFamily } from '../../shared/fonts'
import { fontThemes } from '../../shared/foliaFonts'
import { stagePresentation, stageTracks } from '../../shared/foliaPresentation'
import { applyLyricSegments } from '../../core/lyricSegmentation'
import type { Theme } from '../../core/theme'
import type { LyricSegmentRow } from '../../shared/lyricSegmentation'
import { combinedSubtitle, currentLine, lineEnd, timeline, vocalTracks, type Line } from '../../core/lyrics'
import { StageInput, type StageSong } from './stage'
import { StagePlayer } from './stagePlayer'
import page from './overlay.html?raw'

const local = '127.0.0.1'
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.fpx': 'application/octet-stream'
}
function reply(res: ServerResponse, status: number, object: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(object))
}
export function lyricSnapshot(song: StageSong, offset: number, config: ConnectionOptions) {
  if (!song.lines.length) return null
  const map = (line: Line, end: number) => ({
    text: line.text,
    startTime: line.time,
    endTime: Math.max(line.time, line.endTime ?? line.words.at(-1)?.endTime ?? end),
    words: config.words ? line.words : [],
    ...vocalTracks(line, config.translations, config.translations, false, config.words)
  })
  return {
    title: song.title,
    artist: song.artist,
    offset: Math.round(-offset * 1000) || 0,
    clipStartMs: song.clipStartMs ?? 0,
    wordByWord: config.words && song.lines.some((l) => l.words.length),
    lines: song.lines.map((line, index) => {
      const end = lineEnd(song.lines, index, song.duration, 0)
      return { ...map(line, end), backgroundVocals: line.backing?.map((l) => map(l, end)) }
    })
  }
}

export function stageConfig(song: StageSong, c: ConnectionOptions, s: State, binding?: Theme, rows?: LyricSegmentRow[], cover?:string) {
  const separate = c.obsPalette === 'custom' || c.obsPalette === 'cover'
  const accent = c.obsPalette==='cover' && !privateMode(s) && !s.privateTrack && cover && /^#[0-9a-f]{6}$/i.test(cover)
    ? cover : c.obsAccent
  const palette = binding?.folia && s.prefs.foliaColor !== 'original' ? resolvePalette(binding, s.prefs, s.dark) : undefined
  const p = s.prefs
  const mode = p.style
  // OBS executes in a separate browser. Do not expose font file IDs, bytes or private URLs.
  const fontKey = p.lyricFont === 'inherit' ? p.uiFont : p.lyricFont
  const family = fontKey.startsWith('file:') ? undefined : lyricFamily(p)
  const display = p.foliaDisplay
  const fonts = fontThemes(display.fonts)
  const imported = p.foliaColor === 'original' ? undefined : display.pair?.[s.dark ? 'dark' : 'light']
  const preferred = fonts.primary.fontFamilyStack ?? (family ? [family] : [])
  const fontFamilyStack = [...new Set([...preferred, 'Microsoft YaHei', 'Noto Sans CJK SC', 'sans-serif'])]
  const follow = c.secondary === 'stage'
  const tracks = stageTracks(p, song.lines)
  const preferredRow = tracks.roman ? 'romanization' : 'translation'
  const presentation = stagePresentation(display, preferredRow)
  const rowsToShow = (display.rows === 'auto' ? preferredRow : display.rows).split('+')
  const folia = c.layout === 'folia' && mode !== 'normal' && song.lines.some((l) => l.time >= 0)
  const sub = (l: Line, index: number) => {
    const reading = l.roman || l.providedRoman
    if (follow) {
      if (!display.subtitles) return
      let next = index
      const translation = tracks.explicit ? l.sub : combinedSubtitle(l, tracks.translated, tracks.splitTracks)
      const content: string[] = []
      for (const row of rowsToShow) {
        const text = row === 'current' ? l.text : row === 'next' ? song.lines[++next]?.text
          : row === 'translation' ? translation : tracks.explicit ? reading : l.roman
        if (text && (row === 'next' || !content.includes(text))) content.push(text)
      }
      return content.join('\n') || (display.upcoming ? song.lines[index+1]?.text : undefined)
    }
    return c.secondary === 'both' ? [reading, l.sub].filter(Boolean).join('\n') :
      c.secondary === 'translation' ? l.sub : c.secondary === 'roman' ? reading : undefined
  }
  const track = c.secondary === 'both' ? 'both' : c.secondary === 'roman' ? 'romanization' : 'translation'
  const choice = follow ? tracks.explicit ? 'both' : undefined
    : c.secondary === 'translation' || c.secondary === 'roman' || c.secondary === 'both' ? c.secondary : 'none'
  const timed = folia
    ? timeline(rows ? applyLyricSegments(song.lines, rows) : song.lines, song.duration,
        tracks.translated, tracks.splitTracks, choice).lines
    : undefined
  return {
    title: song.title,
    artist: song.artist,
    layout: c.layout,
    alignment: c.alignment,
    size: c.size,
    color: c.color,
    fontFamilyStack,
    fontWeight: fonts.primary.fontWeight ?? p.regularLook.weight,
    subtitleFont: fonts.secondary,
    subtitleScale: display.subtitleScale,
    subtitleOpacity: display.subtitleOpacity,
    showSong: c.showSong,
    card: c.showSong && p.cardInObs && p.cardMode!=='off' ? {
      x:p.cardX,y:p.cardY,seconds:p.cardMode==='timed'?p.cardSeconds:0
    } : undefined,
    transparent: c.transparent,
    backdrop: folia && separate ? c.obsBackground : undefined,
    lines: folia ? [] : song.lines.map((l,i) => ({ text: l.text, sub: sub(l,i) })),
    effect: folia
      ? {
          mode,
          profile: p.foliaProfiles[mode],
          language: p.language === 'en' ? 'en' : 'zh-CN',
          visualizerTunings: {
            tune: { character: p.tuneCharacter, scene: p.tuneScene, keywordColors: p.tuneKeywordColors }
          },
          duration: song.duration,
          songTitle: song.title,
          songArtist: song.artist,
          songAlbum: song.album,
          seed: song.title + song.artist,
          lines: timed,
          paused: false,
          subtitleContentMode: track,
          hideTranslationSubtitle: c.secondary === 'off',
          subtitleOverlayLayout: (track === 'both' ? 'romanization+translation' : track) + '|only',
          ...(follow && presentation),
          subtitleTheme: fonts.secondary,
          subtitleFontScale: display.subtitleScale,
          subtitleOverlayOpacity: display.subtitleOpacity,
          theme: {
            name: 'LightMusic',
            backgroundColor: separate ? c.obsBackground : imported?.background ?? palette?.background ?? '#101724',
            primaryColor: separate ? c.color : imported?.textPrimary ?? palette?.colors.textPrimary ?? c.color,
            secondaryColor: separate ? accent : imported?.lyricHighlight ?? palette?.colors.lyricHighlight ?? c.color,
            accentColor: separate ? accent : imported?.accent ?? palette?.colors.accent ?? '#82bdff',
            fontStyle: 'sans',
            fontFamily: fontFamilyStack[0],
            fontFamilyStack,
            fontWeight: p.regularLook.weight,
            ...fonts.primary,
            animationIntensity: 'normal'
          },
          background: { transparent: true },
          isDaylight: separate ? (parseInt(c.obsBackground.slice(1,3),16)*299 +
            parseInt(c.obsBackground.slice(3,5),16)*587 + parseInt(c.obsBackground.slice(5),16)*114 >= 150000)
            : (imported?.mode ?? palette?.mode) === 'LIGHT'
        }
      : undefined
  }
}

export class Broadcast {
  stage = new StageInput()
  private player = new StagePlayer(() => this.state(), () => this.options().stagePlayerRead)
  private servers = new Map<Endpoint, Server>()
  status: Record<Endpoint, ServiceState> = { obs: 'off', stage: 'off', lyrics: 'off' }
  private clients = new Set<ServerResponse>()
  private tick?: ReturnType<typeof setInterval>
  private previous?: { lines: Line[]; key: string; profile: unknown; display: State['prefs']['foliaDisplay']; pair?: Theme['folia']; rows?: LyricSegmentRow[] }
  private bins: number[] = []
  private lastSample = 0
  private sampled?: {session:number; cover:string; color:string}
  accent(session:number,color:string) {
    const s = this.state()
    const cover = active(s)?.cover
    if (s.session===session && cover && !privateMode(s) && !s.privateTrack && s.obsCoverRequested &&
        /^#[0-9a-f]{6}$/i.test(color))
      this.sampled={session,cover,color}
  }
  constructor(
    private state: () => State,
    private options: () => ConnectionOptions,
    private token: (key: 'obs' | 'stage') => string,
    private onClients: () => void
  ) {}
  get count() {
    return this.clients.size
  }
  sample(bins: number[]) {
    if (!this.clients.size || this.options().layout !== 'folia' || performance.now() - this.lastSample < 70)
      return
    this.bins = bins
    this.lastSample = performance.now()
  }
  get current() {
    const s = this.state(),
      external = this.stage.song
    if (external)
      return {
        song: external,
        // The player reports a position inside the clip. Lyric times are absolute.
        position: this.stage.position + (external.clipStartMs ?? 0) / 1000,
        paused: this.stage.paused,
        offset: -(external.offset ?? 0) / 1000,
        speed: 1
      }
    const t = active(s)
    return {
      song: {
        title: t?.title ?? '',
        artist: t?.artist ?? '',
        album: t?.album ?? '',
        lines: s.lines,
        duration: s.duration
      },
      position: s.time,
      paused: !s.playing || !!s.deferred,
      speed: s.prefs.speed,
      offset: s.prefs.offset
    }
  }
  private send() {
    if (!this.clients.size) return
    const s = this.state(),
      o = this.options(),
      { song, position, paused, offset, speed } = this.current
    const { title, artist, album, duration, lines } = song
    const { style, foliaProfiles, language, tuneCharacter, tuneScene, tuneKeywordColors } = s.prefs
    const id = !this.stage.song && o.layout === 'folia' ? active(s)?.id : undefined
    const sample = this.sampled
    if (sample && (sample.session!==s.session || !s.obsCoverRequested || sample.cover!==active(s)?.cover ||
      privateMode(s) || s.privateTrack)) this.sampled = undefined
    const accent = id ? this.sampled?.color : undefined
    const bound = id && !['off','custom'].includes(s.prefs.songThemeMode) ? s.prefs.songThemes[id] : undefined
    const binding = bound && !s.themeArchive.includes(bound) ? s.themes.find(theme => theme.id === bound) : undefined
    const rows = id ? s.prefs.lyricSegments?.[id] : undefined
    const key = JSON.stringify([
      bound, accent, s.dark, s.prefs.followOS, s.prefs.appearanceMode, s.prefs.foliaColor,
      title,
      artist,
      album,
      duration,
      style,
      language,
      tuneCharacter,
      tuneScene,
      tuneKeywordColors,
      s.prefs.lyricFont, s.prefs.uiFont, s.prefs.regularLook.weight,
      s.prefs.cardMode,s.prefs.cardX,s.prefs.cardY,s.prefs.cardInObs,s.prefs.cardSeconds,
      paused
    ])
    const profile = foliaProfiles[style]
    const time = position + offset - o.delay / 1000
    const bins =
      !this.stage.song && o.layout === 'folia' && performance.now() - this.lastSample < 500
        ? this.bins
        : undefined
    const level = (a: number, b: number) => {
      if (!bins?.length) return 0
      let total = 0
      const end = Math.min(b, bins.length)
      for (let i = a; i < end; i++) total += bins[i]
      return total / (255 * Math.max(1, end - a))
    }
    const changed =
      this.previous?.lines !== lines || this.previous.key !== key || this.previous.profile !== profile ||
      this.previous.pair !== binding?.folia || this.previous.rows !== rows || this.previous.display !== s.prefs.foliaDisplay
    this.previous = { lines, key, profile, pair: binding?.folia, rows, display: s.prefs.foliaDisplay }
    const config = changed ? stageConfig(song, o, s, binding, rows, accent) : undefined
    if (config?.effect) config.effect.paused = paused
    const data =
      'data: ' +
      JSON.stringify({
        config,
        clock: {
          time,
          speed,
          paused,
          sent: Date.now(),
          bins,
          bands: bins
            ? {
                bass: level(0, 3),
                lowMid: level(3, 9),
                mid: level(9, 26),
                vocal: level(26, 80),
                treble: level(80, 240)
              }
            : undefined,
          hidden: paused && o.hidePaused,
          index: currentLine(lines, time)
        }
      }) +
      '\n\n'
    for (const res of this.clients) {
      if (res.writableLength > 2_000_000) res.destroy()
      else res.write(data)
    }
  }
  refresh() {
    if (!this.player.available()) this.player.disconnect()
    this.previous = undefined
    this.send()
  }
  private subscribe(res: ServerResponse) {
    if (this.clients.size >= 12) return reply(res, 429, null)
    res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
    this.clients.add(res)
    this.onClients()
    res.once('close', () => {
      this.clients.delete(res)
      this.onClients()
      if (!this.clients.size) {
        clearInterval(this.tick)
        this.tick = undefined
        this.previous = undefined
        this.bins = []
      }
    })
    this.refresh()
    this.tick ??= setInterval(() => this.send(), 100)
  }
  private async handle(id: Endpoint, port: number, req: IncomingMessage, res: ServerResponse) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    const host = local + ':' + port
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host))
      return reply(res, 403, null)
    const url = new URL(req.url || '/', 'http://' + host)
    const path = url.pathname
    if (id === 'stage') {
      if (req.headers.authorization !== 'Bearer ' + this.token('stage')) return reply(res, 401, null)
      if (path.startsWith('/stage/player/')) {
        if (!this.player.available()) return reply(res, 403, null)
        if (req.method !== 'GET') return reply(res, 405, null)
        const kind = path.slice('/stage/player/'.length)
        if (!['status', 'time', 'queue'].includes(kind)) return reply(res, 404, null)
        return reply(res, 200, this.player.snapshot(kind, url.searchParams))
      }
      if (req.method === 'GET' && (path === '/stage/health' || path === '/stage/status'))
        return reply(res, 200, { ok: true, modeEnabled: true, hasLyrics: !!this.stage.song })
      if (path === '/stage/state' && req.method === 'DELETE') {
        this.stage.clear()
        return reply(res, 200, { ok: true })
      }
      if (req.method !== 'POST' || !['/stage/lyrics', '/stage/lyrics/clock'].includes(path))
        return reply(res, 404, null)
      const generation = this.token('stage'),
        server = this.servers.get(id)
      const chunks: Buffer[] = []
      let bytes = 0
      for await (const part of req) {
        if ((bytes += part.length) > 1048576) return reply(res, 413, null)
        chunks.push(part)
      }
      if (server !== this.servers.get(id) || generation !== this.token('stage'))
        return reply(res, 403, null)
      await this.stage.receive(path, JSON.parse(Buffer.concat(chunks).toString('utf8')))
      return reply(res, 200, { ok: true })
    }
    if (req.method !== 'GET') return reply(res, 405, null)
    if (id === 'lyrics') {
      if (path !== '/v1/lyric') return reply(res, 404, null)
      const { song, offset } = this.current
      return reply(res, 200, lyricSnapshot(song, offset, this.options()))
    }
    if (path === '/events') {
      if (url.searchParams.get('key') !== this.token('obs')) return reply(res, 401, null)
      return this.subscribe(res)
    }
    if (path === '/obs') {
      res.writeHead(200, {
        'Content-Type': mime['.html'],
        'Content-Security-Policy':
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'"
      })
      return res.end(page)
    }
    if (
      /^\/folia\/(?:index\.html|nebbia-strokes\.json|assets\/[\w.-]+\.(?:js|css|woff2?|png|jpg|svg|webp|wasm|fpx))$/.test(
        path
      )
    ) {
      const directory = fileURLToPath(new URL('../folia/', import.meta.url))
      if (path === '/folia/index.html') await waitForStage(directory)
      const buffer = await readFile(join(directory, path.slice(7)))
      res.writeHead(200, {
        'Content-Type': mime[extname(path)],
        'Content-Security-Policy':
          "default-src 'none'; script-src 'self' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; img-src 'self' blob: data:; font-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'none'"
      })
      return res.end(buffer)
    }
    reply(res, 404, null)
  }
  stop(id: Endpoint) {
    if (id === 'stage') {
      this.player.stop()
      this.stage.stop()
    }
    if (id === 'obs') {
      for (const res of this.clients) res.destroy()
      clearInterval(this.tick)
      this.tick = undefined
      this.clients.clear()
      this.onClients()
      this.previous = undefined
    }
    const old = this.servers.get(id)
    this.servers.delete(id)
    old?.close()
    old?.closeAllConnections()
    this.status[id] = 'off'
  }
  start(id: Endpoint) {
    this.stop(id)
    const o = this.options()
    if (!o[id]) return
    if (id === 'stage' && o.source !== 'api') {
      this.stage.start(o)
      return
    }
    const port = o[(id + 'Port') as 'stagePort' | 'obsPort' | 'lyricsPort']
    this.status[id] = 'starting'
    const server = createServer({ requestTimeout: 10000, headersTimeout: 8000 }, (req, res) => {
      void this.handle(id, port, req, res).catch(() => {
        if (!res.headersSent) reply(res, 400, { ok: false })
        else res.destroy()
      })
    })
    server.maxConnections = 32
    if (id === 'stage') this.player.attach(server, local + ':' + port, () => this.token('stage'))
    this.servers.set(id, server)
    server.on('error', (err: NodeJS.ErrnoException) => {
      if (server !== this.servers.get(id)) return
      this.status[id] = err.code === 'EADDRINUSE' ? 'occupied' : 'failed'
    })
    server.listen(port, local, () => {
      if (this.servers.get(id) === server) this.status[id] = 'active'
      else server.close()
    })
  }
}
