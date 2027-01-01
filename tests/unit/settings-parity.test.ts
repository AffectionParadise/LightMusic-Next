import { expect, it, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spaciousDefaults } from '../../src/shared/regularAppearance'
import { defaults, type Prefs } from '../../src/shared/model'
import { restorePreferences, update } from '../../src/main/preferences/preferences'
import { connectionDefaults, optionsWith, type ConnectionOptions } from '../../src/shared/connections'
import { fillOrder } from '../../src/shared/fillOrder'
import { connectionReset } from '../../src/shared/settingsDefaults'
import { commandSchema } from '../../src/main/commands'
import { Library } from '../../src/main/library/library'
import { startPreferences, readBehavior } from '../../src/core/behavior'
import { resolvePalette } from '../../src/core/palette'
import { settingHelp } from '../../src/renderer/src/features/settings/settingHelp'
import { trimCache } from '../../src/main/system'
import { cacheLocation } from '../../src/main/preferences/cacheLocation'
import { AudioCache, MiB } from '../../src/main/playback/mediaBuffer'
import { timeline } from '../../src/core/lyrics'
import { furiganaFor, needsFurigana } from '../../src/core/furigana'
import catalog from '../../src/shared/catalog.json'
vi.mock('electron', () => ({ dialog: {}, shell: {} }))

const alternate: Partial<Prefs> = {
  noticeDuration: 'extended', tooltipDelay: 800, longMediaMinutes: 20, failedSkipSeconds: 5,
  resumeRewindSeconds: 5, previousBehavior: 'restart', queueInitialTab: 'all', historyRepeatMinutes: 15,
  wallDensity: 'compact', audioIdleMs: 5000, outputPriority: 'depth', practiceDefaultBeats: 6,
  lyricCopyMode: 'original', lyricMouseSeek: 'single', lyricPreviewStart: 'manual', islandFocusHideMs: 0,
  deskCountdownSeconds: 5, deskToolbarResponse: 'easy', movieDefaultCodec: 'vp9', movieDefaultSize: 1080,
  movieDefaultFps: 30, movieDefaultPlacement: 'upper', metadataIntervalMs: 1500, homeRefreshSeconds: 30,
  searchExcludedSources: 'KG', searchAssistance: 'spelling', suggestionDelayMs: 600, discoveryRepeat: 'less',
  commandUsage: 'session', browseRetentionDays: 30, commentInitialOrder: 'hot', reportInitialPeriod: 'week',
  normalLyricOffsets: { '01020304-aabbccdd': 250, '10203040-bbccddee': -125 },
  lyricSegments: { sample: [{ startMs: 0, textDigest: '11223344', occurrence: 0, voice: 'lead', source: 'manual', cuts: [1] }] },
  foliaAiEndpoint: 'https://example.com/' + 'a'.repeat(492),
  foliaAiModel: 'sample',
  foliaAiProvider: 'gemini',
  foliaAiDailyLimit: 1000,
  excludedLyrics:'MG,KG',wallAction:'search',wallShortcutKey:'F',
  wallSuite:'bravais',wallDirection:'vertical',wallLook:'partial',wallStyle:'frost',wallTint:'base',
  wallColor:'#732a5c',
  downloadAfter:'notify',
  soundScene: 'cinema',
  seatMode: 'headphones',
  seatPosition: 11,
  backdropFit: 'contain',
  backdropOpacity: 48,
  barStyle: 'liquid',
  cardMaterial: 'aurora',
  cardTint: 2,
  ddcId: 'stock:12345',
  viperBands: [1, -2, 3, -4, 5, -6, 7, -8, 9, -10],
  viperBassMode: 'harmonic',
  viperClarityMode: 'xhifi',
  viperMonitor: 'phones',
  viperRoom: 'hall',
  viperImpulse: 'a'.repeat(64),
  viperCeiling: -1,
  viperWet: 50,
  deviceVoice: 'buds',
  earCurve: [-1, 2, 0, -2, 3, 4, 0, 0, -2, 1, 0, 1],
  runtimeLogMode: 'overwrite',
  memoryLogMode: 'append',
  memoryInterval: 5,
  visualizerFps: 60,
  lyricRenderScale: 1.5,
  lyricAntialias: 'off',
  glowQuantize: 'on',
  gpuPreference: 'low-power',
  volume: 0.6,
  playQuality: 128000,
  downloadQuality: 'hires',
  mvQuality: 1080,
  mvDownloadQuality: 720,
  mode: 101,
  theme: 'day',
  style: 'sonnet',
  language: 'en',
  updateChannel: 'preview',
  updateReminder: 'preview:1.2.3:0',
  windowSize: '1200',
  uiFont: 'sourcehan',
  lyricFont: 'system',
  deskMode: 'dual',
  miniEdge: 'left',
  miniCurrentRow: 'sub',
  miniCurrentExtra: 'roman',
  miniNextRow: 'roman',
  miniNextExtra: 'sub',
  playerMaterial: 'acrylic',
  systemMediaCover: '512',
  scratchHandle: 'badge',
  close: 'mini',
  material: 'mica',
  spectrumColor: 'mono',
  foliaColor: 'cover',
  regularLook: spaciousDefaults,
  foliaDisplay: { ...defaults.foliaDisplay, pool: ['miro', 'still'], harmony: false },
  foliaProfiles: { sonnet: { opacity: 0.7 } },
  tuneCharacter: 'folia',
  tuneScene: 'snow',
  tuneKeywords: '冬，雪，snow',
  desktopText: '#00ff00',
  desktopAccent: '#0000ff',
  appearanceMode: 'light',
  proxy: 'http://127.0.0.1:8081',
  cachePolicy: 'manual',
  device: 'test-device',
  nativeDevice: '{0.0.0.00000000}.{00000001-1000-0001-0001-000000000001}',
  output: 'shared',
  depth: 'S16LE',
  sort: 'album',
  script: 'cn',
  downloadPattern: '{title}',
  customTemplate: '{id} {title}',
  duplicate: 'skip',
  videoMode: 'next',
  doubleClick: 'next',
  queuePlacement: 'insert',
  uiZoomStep: 90,
  titlebarSide: 'left',
  wallpaperDisplay: '1@0,0,1920,1080',
  wallpaperStyle: 'cover',
  wallpaperIdle: 'hide',
  localLyricsPriority: 'online',
  fillOrder:fillOrder.join(','), clickView:'covers',lyricPreference:'lrc,ttml,qrc,krc,yrc,srt,vtt,ass',crossLyrics:'best',preferredLyrics:'NC',
  lyricKeywords:'test',lyricPattern:'^Intro',cursorMode:'bar',barLayout:'float,speed,volume,lyrics,quality,covers,queue',
  cardMode:'timed',songThemeMode:'auto',songThemes:{sample:'#aabbcc'},wallMinSize:88,wallMinOpacity:66,wallGesture:'search',tipsMode:'new',
  startup: 'main',
  fixedPage: 'discover',
  fixedSource: 'KG',
  fixedSection: 'rank',
  volumeMode: 'fixed',
  defaultSource: 'NC',
  lyricAlign: 'center',
  deskAlign: 'left',
  deskBackground: 'contrast',
  islandLyricAlign: 'right',
  islandLyricBackground: false,
  islandLyricSize: 19,
  corners: 'large',
  transition: 'crossfade',
  mixStyle: 'dj',
  mixAdapter: '00112233445566778899aabb',
  mixThreads: 2,
  mixMirror: 'https://huggingface.co',
  crossfadeCurve: 'linear',
  spectrumType: 'wave',
  spectrumResponse: 'fast',
  pageSize: 20,
  commentPageSize: 20,
  spectrumFps: 60,
  rate: 48000,
  videoVolume: 0.2,
  fixedVolume: 0.3,
  echo: 0.3,
  low: 16000,
  centers: [200, 600, 800, 1200, 3000],
  widths: [100, 250, 600, 800, 1000],
  eq: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  peaks: [1, 2, 3, 4, 5],
  taps: [1, 0.5],
  commandKeys: { palette: { key: 'Ctrl+Shift+P' }, lyrics: { key: 'Alt+L' } },
  speed: 1.25,
  videoSpeed: 1.25,
  offset: 0.2,
  subtitleOffset: -0.5
}
const keys = Object.keys(defaults) as (keyof Prefs)[]
const shortcutKeys = keys.filter((key) => key.startsWith('key'))
function alternative(key: keyof Prefs) {
  const initial = defaults[key]
  if (key.startsWith('key')) return 'Ctrl+Shift+F' + (shortcutKeys.indexOf(key) + 1)
  if (typeof initial === 'boolean') return !initial
  return alternate[key] ?? (typeof initial === 'number' ? initial + 1 : undefined)
}
it.each(keys)('accepts and restores %s, with Chinese and English help', (key) => {
  const prefs = structuredClone(defaults)
  if (key === 'firLatency') prefs.taps = [0,1]
  const value = alternative(key)
  expect(value).toBeDefined()
  expect(value).not.toEqual(defaults[key])
  const before = structuredClone(prefs)
  // 音效参数和 AI 连接各有专用渲染命令。
  const request = key === 'foliaProfiles'
    ? { type: 'effectProfile', mode: 'sonnet', payload: JSON.stringify(alternate.foliaProfiles?.sonnet) }
    : key.startsWith('foliaAi')
      ? { type: 'foliaAiConfigure', endpoint: alternate.foliaAiEndpoint, model: alternate.foliaAiModel,
          enabled: true, dailyLimit: 1000, provider: 'gemini', autoSegmentation: true, autoTheme: true }
      : { type: 'settings', patch: { [key]: value } }
  expect(commandSchema.safeParse(request).success).toBe(true)
  update(prefs, { [key]: value })
  const expected = { ...before, [key]: value }
  expect(prefs).toEqual(expected)
  for (const wrong of [null, typeof value === 'number' ? 1e9 : typeof value === 'string' ? 'x'.repeat(600) : 'invalid']) {
    update(prefs, { [key]: wrong })
    expect(prefs).toEqual(expected)
  }
  const restored = structuredClone(defaults)
  restorePreferences(restored, JSON.parse(JSON.stringify(prefs)))
  expect(restored[key]).toEqual(value)
  update(prefs, { [key]: defaults[key] })
  expect(prefs).toEqual(before)
  expect(settingHelp(key, false)).toMatch(/[一-龥]/)
  expect(settingHelp(key, true)).toMatch(/[a-z]/i)
})
it('keeps long AI endpoints and the full daily limit across partial and legacy settings', () => {
  const p = structuredClone(defaults)
  restorePreferences(p, {})
  expect(p).toEqual(defaults)
  for (const limit of [0, 100, 101, 1000]) {
    restorePreferences(p, { foliaAiDailyLimit: limit, foliaAiEndpoint: alternate.foliaAiEndpoint })
    for (const invalid of [-1, 1.5, 1001, '20']) {
      update(p, { foliaAiDailyLimit: invalid, foliaAiEndpoint: alternate.foliaAiEndpoint + 'x' })
      expect(p.foliaAiDailyLimit).toBe(limit)
      expect(p.foliaAiEndpoint).toBe(alternate.foliaAiEndpoint)
    }
  }
})

const connectionValues: ConnectionOptions = {
  stagePlayerRead: true,
  obs: true, obsPort: 34567, transparent: false, showSong: false, hidePaused: true, keepMotion: true,
  obsPalette:'cover',obsAccent:'#332211',obsBackground:'#000011',
  layout: 'pair', alignment: 'left', secondary: 'roman', size: 30, color: '#223344', delay: -120,
  lyrics: true, lyricsPort: 34568, translations: false, words: false, stage: true, stagePort: 34569,
  source: 'cap', capPort: 9876, nowPort: 9877, player: 'example', basis: 'timestamp', sticky: true,
  discord: true, appId: '123456789012345678', shareArtist: false, shareAlbum: true, sharePaused:true, shareCover:true, showTime: false
}
it.each(Object.keys(connectionDefaults) as (keyof ConnectionOptions)[])('validates and resets connection %s', (key) => {
  const patch = key === 'discord'
    ? { discord: true, appId: connectionValues.appId }
    : { [key]: connectionValues[key] }
  const changed = optionsWith(connectionDefaults, patch)!
  expect(changed).toEqual({ ...connectionDefaults, ...patch })
  expect(changed[key]).not.toEqual(connectionDefaults[key])
  expect(optionsWith(changed, { [key]: null })).toBeUndefined()
  expect(optionsWith(changed, connectionReset(changed).patch)).toEqual(connectionDefaults)
})
it('persists all preferences through the real library serializer together', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prefs-'))
  const lib = new Library(dir)
  // 一次提交全部快捷键，并按新抽头数验证 FIR 延迟，否则被忽略的写入可能误过往返检查。
  const patch = Object.fromEntries(keys.map((k) => [k, alternative(k)]))
  update(lib.s.prefs, patch)
  for (const k of keys) expect(lib.s.prefs[k], k).toEqual(patch[k])
  lib.save()
  const restored = new Library(dir).s.prefs
  for (const k of keys) expect(restored[k], k).toEqual(lib.s.prefs[k])
  startPreferences(restored)
  expect(restored).toMatchObject({ sort: '', desc: false, volume: 0.3, mute: false })
})

it('keeps search highlights for old profiles and accepts only boolean updates', () => {
  const prefs = structuredClone(defaults)
  update(prefs, { suggest: false })
  expect(prefs.highlightSearchResults).toBe(true)
  for (const value of [false, 0, 'true', null, [], true]) {
    const patch = { highlightSearchResults: value }
    expect(commandSchema.safeParse({ type: 'settings', patch }).success).toBe(typeof value === 'boolean')
    update(prefs, patch)
    expect(prefs.highlightSearchResults).toBe(value === true)
    expect(prefs.suggest).toBe(false)
  }
})

it('keeps two trending columns for old profiles and accepts only two or three', () => {
  const prefs = structuredClone(defaults)
  update(prefs, { hotSearch: true })
  expect(prefs.hotSearchColumns).toBe(2)
  for (const value of [2, 3, 1, 4, 2.5, '3', null]) {
    const patch = { hotSearchColumns: value }
    const valid = value === 2 || value === 3
    expect(commandSchema.safeParse({ type: 'settings', patch }).success).toBe(valid)
    update(prefs, patch)
    expect(prefs.hotSearchColumns).toBe(value === 2 ? 2 : 3)
  }
  update(prefs, defaults)
  expect(prefs.hotSearchColumns).toBe(2)
})

it('keeps the classic cover for older profiles and ignores malformed immersive settings', () => {
  const prefs = structuredClone(defaults)
  update(prefs, { coverTilt: true })
  expect(prefs.immersiveCover).toBe(false)
  update(prefs, { immersiveCover: 'true' })
  expect(prefs.immersiveCover).toBe(false)
  update(prefs, { immersiveCover: true })
  update(prefs, { immersiveCover: 0 })
  expect(prefs.immersiveCover).toBe(true)
  update(prefs, defaults)
  expect(prefs.immersiveCover).toBe(false)
})

it('migrates the former traditional script value into a separate switch', () => {
  const p = structuredClone(defaults)
  update(p, { script: 'tw' })
  expect(p).toMatchObject({ script: 'original', traditionalLyric: true })
})
it('applies history limits immediately and keeps more than 100 category searches on restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'history-'))
  const lib = new Library(dir)
  const names = Array.from({ length: 150 }, (_, i) => 'track ' + i)
  lib.s.history = names
  lib.s.searches = names
  lib.s.catalogSearches.album = names
  update(lib.s.prefs, { historyLimit: 10, searchLimit: 125 })
  lib.limitHistory()
  expect(lib.s.history).toEqual(names.slice(0, 10))
  expect(lib.s.searches).toEqual(names.slice(0, 125))
  lib.save()
  expect(new Library(dir).s.catalogSearches.album).toEqual(names.slice(0, 125))
})

it('maps Java theme mode, source, list animation, template and timed lyrics independently', () => {
  const p = structuredClone(defaults)
  readBehavior(
    {
      themeSettings: { mode: 'AUTO', source: 2, reduceMotion: false },
      reduceListMotion: true,
      sortOrder: 1,
      verbatimTimeline: false,
      behavior: {
        downloadTemplate: '{title} - {artist}',
        customTemplate: '{title} [{id}]',
        sortMethod: 300
      }
    },
    p
  )
  expect(p).toMatchObject({
    appearanceMode: 'auto',
    blendCover: true,
    coverAccent: true,
    reduce: false,
    reduceListMotion: true,
    verbatimTimeline: false,
    downloadPattern: '{title} - {artist}',
    customTemplate: '{title} [{id}]',
    sort: 'album',
    desc: true
  })
})
it('applies light, dark, system and automatic modes and distinguishes cover from blend', () => {
  const t = catalog.themes[0]
  const p = { ...defaults }
  expect(resolvePalette(t, p, false)).toBe(t)
  expect(resolvePalette(t, { ...p, appearanceMode: 'light' }, true).mode).toBe('LIGHT')
  expect(resolvePalette(t, { ...p, appearanceMode: 'dark' }, false).mode).toBe('DARK')
  expect(resolvePalette(t, { ...p, followOS: true }, false).mode).toBe('LIGHT')
  expect(resolvePalette(t, { ...p, followOS: true }, true).mode).toBe('DARK')
  expect(resolvePalette(t, { ...p, appearanceMode: 'auto' }, true, '', true).mode).toBe('LIGHT')
  expect(resolvePalette(t, { ...p, appearanceMode: 'auto' }, false, '', false).mode).toBe('DARK')
  p.coverAccent = true
  expect(resolvePalette(t, p, true)).toBe(t)
  const cover = resolvePalette(t, p, true, '#ff0000')
  const blend = resolvePalette(t, { ...p, blendCover: true }, true, '#ff0000')
  expect(cover.background).not.toBe(t.background)
  expect(blend.background).toBe(t.background)
  expect(blend.colors.accent).not.toBe(cover.colors.accent)
  expect(blend.colors.accent).not.toBe(t.colors.accent)
})
it('preserves zero limits, arbitrary MiB values and Java overflow-only cleanup', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clear-if-over-'))
  const p = structuredClone(defaults)
  update(p, { cacheLimit: 50, historyLimit: 0, searchLimit: 0 })
  expect(p).toMatchObject({ cacheLimit: 50, historyLimit: 0, searchLimit: 0 })
  update(p, { cacheLimit: 0 })
  update(p, { cacheLimit: -1 })
  expect(p.cacheLimit).toBe(0)
  const a = join(dir, 'a'.repeat(64) + '.wav')
  const b = join(dir, 'b'.repeat(64) + '.wav')
  writeFileSync(a, Buffer.alloc(MiB))
  expect(trimCache(dir, 1, '', true)).toBe(0)
  writeFileSync(b, Buffer.alloc(MiB))
  expect(trimCache(dir, 1, '', true)).toBe(2 * MiB)
  expect(existsSync(a) || existsSync(b)).toBe(false)
})

it('keeps the cache local and falls back safely when a chosen folder is missing', () => {
  const profile = mkdtempSync(join(tmpdir(), 'cache-location-'))
  const folder = join(profile, 'external')
  mkdirSync(folder)
  const location = cacheLocation(profile)
  expect(() => location.choose('../missing')).toThrow()
  location.choose(folder)
  expect(location.info().active).not.toBe(location.info().next)
  expect(cacheLocation(profile).info().active).toBe(join(folder, 'LightMusic Media Cache'))
  location.choose('')
  expect(cacheLocation(profile).info().active).toBe(join(profile, 'media-cache'))
  writeFileSync(join(profile, 'media-directory.json'), JSON.stringify(join(profile, 'missing')))
  expect(cacheLocation(profile).info()).toMatchObject({ unavailable: true, custom: false })
  expect(existsSync(join(profile, 'missing'))).toBe(false)
})
it('evicts the oldest unused stream on limit reduction and rejects oversize writes', async () => {
  const cache = new AudioCache(mkdtempSync(join(tmpdir(), 'cache-size-')))
  const response = () => new Response(null, { headers: { 'content-length': String(MiB) } })
  for (const k of ['one', 'two']) {
    const w = await cache.begin(k, response(), k)
    expect(w).toBeDefined()
    await w!.write(new Uint8Array(MiB))
    await w!.finish(true)
  }
  cache.setLimit(1)
  expect(await cache.hit('one', null)).toBeUndefined()
  const hit = await cache.hit('two', null)
  expect((await hit?.response.arrayBuffer())?.byteLength).toBe(MiB)
  expect(
    await cache.begin(
      'oversize',
      new Response(null, { headers: { 'content-length': String(2 * MiB) } }),
      ''
    )
  ).toBeUndefined()
})

it('keeps Folia clocks and original text while adding kana to the subtitle group', () => {
  const line = {
    time: 0,
    text: '空を見る',
    words: [{ text: '空を見る', startTime: 0, endTime: 2 }],
    roman: 'sora o miru',
    sub: '看天空',
    furigana: [
      { start: 0, end: 1, reading: 'そら' },
      { start: 2, end: 3, reading: 'み' }
    ]
  }
  const [shown] = timeline([line], 3).lines
  expect(shown.fullText).toBe(line.text)
  expect(shown.words).toEqual(line.words)
  expect(shown.translation).toBe('そらをみる\nsora o miru\n看天空')
})

it('aligns Japanese dictionary readings to kanji while keeping kana, emoji, unknowns and translations intact', () => {
  const text = '🎵食べ物を今日の夜に／今天天气很好'
  const spans = furiganaFor(
    text,
    () => [
      { surface_form: '食べ物', reading: 'タベモノ' },
      { surface_form: '今日', reading: 'キョウ' },
      { surface_form: '夜' }
    ],
    false
  )
  expect(spans.map((s) => [text.slice(s.start, s.end), s.reading])).toEqual([
    ['食', 'た'],
    ['物', 'もの'],
    ['今日', 'きょう']
  ])
  expect(furiganaFor('作詞：君の歌', () => [{ surface_form: '君', reading: 'キミ' }], true)).toEqual([])
  expect(furiganaFor('我的家', () => [{ surface_form: '家', reading: 'イエ' }], true)).toEqual([])
  expect(furiganaFor('食べる', () => [{ surface_form: '食べる', reading: 'タベル' }], false)).toEqual([
    { start: 0, end: 1, reading: 'た' }
  ])
  const line = { time: 1, words: [], text: 'こんにちは', roman: 'supplied' }
  expect(needsFurigana(line, false)).toBe(false)
  expect(needsFurigana({ ...line, backing: [{ ...line, text: '春の空' }] }, false)).toBe(true)
})
