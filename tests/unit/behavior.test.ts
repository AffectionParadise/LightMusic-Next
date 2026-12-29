import { mainBounds } from '../../src/core/layout'
import { nativeOptions } from '../../src/shared/output'
import { it, expect, vi, afterEach } from 'vitest'
import { deflateSync } from 'node:zlib'
import { decode } from '../../src/core/legacy'
import { javaChord, startPreferences } from '../../src/core/behavior'
import { empty } from '../../src/shared/model'
import { chooseQueue, entries, Order } from '../../src/core/queue'
import { Failures } from '../../src/core/failures'
import { restorePreferences, update } from '../../src/main/preferences/preferences'
import { discover, type Kind } from '../../src/services/catalogue/discover'
import { commandSchema } from '../../src/main/commands'
import { profileTabs } from '../../src/shared/profiles'
afterEach(() => vi.unstubAllGlobals())
it('reads old card finishes without affecting the player bar or accepting them in new patches', () => {
  const p = empty().prefs
  restorePreferences(p, {})
  expect(p).toMatchObject({ cardMaterial: 'classic', cardTint: 1, barStyle: 'frosted' })
  update(p, { cardMaterial: 'liquid', barStyle: 'aurora' })
  update(p, { cardMaterial: 'classic', barStyle: 'classic' })
  expect(p).toMatchObject({ cardMaterial: 'classic', barStyle: 'aurora' })
  for (const [cardMaterial, expected] of Object.entries({
    classic: 'classic', frosted: 'frosted', liquid: 'liquid', aurora: 'aurora', solid: 'solid',
    mist: 'frosted', paper: 'frosted', linen: 'frosted', grid: 'frosted', groove: 'frosted',
    glass: 'liquid', dawn: 'aurora', plain: 'solid'
  })) {
    const stored = Object.freeze({ cardMaterial, barStyle: 'liquid' })
    restorePreferences(p, stored)
    expect(p).toMatchObject({ cardMaterial: expected, barStyle: 'liquid' })
    update(p, { cardMaterial: 'solid' })
    update(p, { cardMaterial: 'linen' })
    expect(p.cardMaterial).toBe('solid')
  }
})

it('constrains output options to a render endpoint and supported quality values', () => {
  const p = empty().prefs
  update(p, { nativeDevice: 'bad ! fakesink', resampleQuality: 1.5 })
  expect(p.nativeDevice).toBe('')
  expect(p.resampleQuality).toBe(4)
  expect(() => nativeOptions('invalid', 4, false, true)).toThrow()
  expect(() => nativeOptions('', 11, false, true)).toThrow()
  expect(nativeOptions('', 0, false, false).sink).toContain('buffer-time=35000')
  expect(nativeOptions('', 10, true, true).sink).not.toContain('buffer-time=35000')
})
it('preserves large numeric ids in NetEase catalogue responses', async () => {
  vi.stubGlobal(
    'fetch',
    async () => new Response('{"code":200,"list":[{"name":"rank","id":10000000000000000001}]}')
  )
  const r = await discover('rank', '', 1, new AbortController().signal, 'NC')
  expect(r.items[0].id).toBe('10000000000000000001')
})
it('maps Java config, nested preferences and search histories independently', () => {
  const raw = {
    history: [],
    historySearch: ['song'],
    albumHistorySearch: ['album', false],
    userHistorySearch: ['user'],
    mvHistorySearch: ['mv'],
    lyricStyleFavorites: 'sonnet,not-real,normal,sonnet',
    recentLyricStyles: 'normal,sonnet',
    keyEnabled: false,
    playNextKeys: [18, 17, 70],
    videoFobTime: 11,
    lyricAlignment: 2,
    reduceListMotion: true,
    uiLanguage: 1,
    closeWindowOption: 1,
    uiFont: 2,
    windowSize: 6,
    showTabText: false,
    desktopLyricX: 40,
    desktopLyricY: 60,
    desktopLyricView: {
      layout: 2,
      background: 1,
      alignment: 0,
      backingOpacity: 32,
      width: 684,
      keepTitle: true,
      countdown: true
    },
    audioOutput: {
      quality: 9,
      lowLatency: true,
      device: '{0.0.0.00000000}.{01234567-89ab-cdef-a987-000000000001}',
      bits: 24,
      rate: 48000,
      mode: 'WASAPI'
    },
    playbackPreferences: { preload: false, rememberPosition: true, autoResume: false },
    mediaNetwork: { retries: 3, timeout: 22, proxy: 'http://localhost:8000' },
    systemGlass: true,
    themeSettings: {
      glass: 2,
      readable: false,
      mode: 'SYSTEM',
      desktopIndependent: true,
      desktopText: '#c0ffee',
      desktopAccent: '#ffda83',
      spectrum: 2,
      folia: 2
    },
    behavior: {
      glassTint: 335,
      startup: 1,
      skipLimit: 6,
      skipFailed: false,
      suggestions: false,
      hotSearch: true,
      followSeconds: 0,
      defaultSource: 3,
      'source.MUSIC': 1,
      'source.ARTIST': 2,
      rememberSources: true,
      conflict: 2,
      recursive: true,
      minimumSeconds: 45,
      volumeMode: 1,
      fixedVolume: 65,
      separateVideoVolume: true,
      videoVolume: 27,
      doubleClick: 3,
      downloadTemplate: '{title} [{id}]'
    }
  }
  const data = decode(deflateSync(JSON.stringify(raw)), true),
    p = empty().prefs
  update(p, data.prefs)
  expect(p).toMatchObject({
    glassTint: 335,
    material: 'acrylic',
    barStyle: 'frosted',
    cardMaterial: 'classic',
    cardTint: 1,
    barGlass: 2,
    readable: false,
    followOS: true
  })
  expect(p).toMatchObject({
    desktopIndependent: true,
    desktopText: '#c0ffee',
    desktopAccent: '#ffda83',
    spectrumColor: 'gradient',
    foliaColor: 'cover'
  })
  update(p, { glassTint: 1001, barGlass: 1.5, desktopText: 'bad', foliaColor: 'other' })
  expect(p).toMatchObject({ desktopText: '#c0ffee', foliaColor: 'cover' })
  expect(p).toMatchObject({ glassTint: 335, barGlass: 2 })
  update(p, { barStyle: 'liquid' })
  update(p, { barStyle: 'javascript:bad' })
  expect(p.barStyle).toBe('liquid')
  update(p, { cardMaterial: 'aurora', cardTint: 0 })
  for (const cardTint of [-1, 3, 0.5, '1', null])
    update(p, { cardMaterial: 'url(untrusted)', cardTint })
  expect(p).toMatchObject({ cardMaterial: 'aurora', cardTint: 0, barStyle: 'liquid', barGlass: 2 })
  expect(data.bounds.desktop).toMatchObject({ width: 684 })
  expect(data.catalogSearches).toEqual({ user: ['user'], album: ['album'], mv: ['mv'] })
  expect(data.sourceMemory).toEqual({ music: 'KG', artist: 'QQ' })
  expect(data.styleStars).toEqual(['sonnet', 'normal'])
  expect(data.styleRecent).toEqual(['normal', 'sonnet'])
  expect(p).toMatchObject({
    language: 'en',
    keyNext: 'Ctrl+Alt+F',
    videoSeek: 11,
    deskAlign: 'left',
    deskMode: 'next',
    deskShade: 32,
    deskTitle: true,
    deskCountdown: true,
    lyricAlign: 'right',
    startup: 'mini',
    defaultSource: 'KW',
    shortcutsOn: false,
    connectionRetries: 3,
    mediaTimeout: 22,
    proxy: '',
    preload: false,
    output: 'shared',
    rate: 48000,
    depth: 'S24LE',
    lowLatency: true,
    resampleQuality: 9,
    nativeDevice: raw.audioOutput.device,
    autoRate: false,
    follow: 0,
    recursive: true,
    minimum: 45,
    duplicate: 'ask',
    downloadPattern: '{title} [{id}]',
    doubleClick: 'append',
    skipLimit: 6,
    skipFailed: false,
    suggest: false,
    videoVolume: 0.27,
    uiFont: 'sourcehan',
    windowSize: 'auto',
    showTabText: false,
    close: 'hide'
  })
  startPreferences(p)
  expect(p.volume).toBe(0.65)
})
it('inserts a completed download only once, or replaces the queue when selected', () => {
  const q = entries(['a', 'b'])
  const first = chooseQueue(q, q[0].key, ['download'], 0, 'insert')
  expect(first.queue.map((e) => e.id)).toEqual(['a', 'download', 'b'])
  expect(chooseQueue(first.queue, q[1].key, ['download'], 0, 'insert')).toEqual(first)
  expect(chooseQueue(first.queue, q[0].key, ['download'], 0, 'replace').queue.map((e) => e.id)).toEqual([
    'download'
  ])
})
it('does not overwrite a song with a same-numbered video task', () => {
  const raw = {
    history: [{ name: 'audio', source: 11, id: '45' }],
    tasks: [{ type: 1, mvInfo: { id: '45', source: 11, bvid: 'BVexample', mvName: 'movie' } }]
  }
  const r = decode(deflateSync(JSON.stringify(raw)), true)
  expect(r.tracks[r.history[0]].title).toBe('audio')
  expect(r.tracks[r.jobs[0].id]).toMatchObject({ video: true, title: 'movie', remote: { id: 'BVexample' } })
})
it('uses bvid for legacy BI video collections', () => {
  const r = decode(
    Buffer.from(JSON.stringify({ mvCollection: [{ source: 11, id: '15', bvid: 'BVexample', name: 'v' }] })),
    false
  )
  expect(Object.values(r.tracks)[0].remote?.id).toBe('BVexample')
})
it('ignores unsafe and ill-typed preferences and chords', () => {
  const p = empty().prefs
  update(p, {
    defaultSource: 'bad',
    skipLimit: 1.5,
    videoSeek: 120,
    videoHideMs: -5,
    startup: 'bad',
    sort: 'constructor',
    deskAlign: 'bottom'
  })
  expect(p).toEqual(empty().prefs)
  expect(javaChord([17, 65])).toBeUndefined()
  expect(javaChord([17, 17, 65])).toBeUndefined()
  expect(javaChord([17, 4096])).toBeUndefined()
  expect(javaChord([17, 116])).toBe('Ctrl+F5')
  expect(commandSchema.safeParse({ type: 'play', ids: ['t'], doubleClick: 5 }).success).toBe(false)
})
it('can move an existing track without removing its duplicates or changing other IDs', () => {
  const q = entries(['a', 'b', 'c', 'a'])
  const result = chooseQueue(q, q[1].key, ['a'], 0, 'next')
  expect(result.queue.map((t) => t.id)).toEqual(['b', 'a', 'c', 'a'])
  expect(result.key).toBe(q[0].key)
  expect(chooseQueue(q, q[1].key, ['a'], 0, 'append').queue.at(-1)?.key).toBe(q[0].key)
  expect(chooseQueue(q, q[1].key, ['d'], 0, 'next').queue.map((t) => t.id)).toEqual([
    'a',
    'b',
    'd',
    'c',
    'a'
  ])
  expect(chooseQueue(q, q[1].key, ['a', 'b', 'c', 'a'], 3, 'source').key).toBe(q[3].key)
})
it('bounds consecutive skips and rejects repeated failure events', () => {
  const q = entries(['a', 'b', 'c', 'd']),
    failures = new Failures(),
    order = new Order()
  expect(failures.next(q, q[0].key, 103, order, 1)).toBe(q[1].key)
  expect(failures.next(q, q[1].key, 103, order, 1)).toBeUndefined()
  failures.reset()
  expect(failures.next(q, q[1].key, 103, order, 1)).toBe(q[2].key)
  expect(failures.next(q, q[1].key, 103, order, 4)).toBeUndefined()
})
const cases: [string, Kind, unknown, string][] = [
  ['NC', 'artistVideosId', { code: 200, mvs: [{ id: 8, name: 'vid', duration: 4200 }] }, 'video'],
  ['NC', 'artistAlbumsId', { code: 200, hotAlbums: [{ id: 8, name: 'title' }] }, 'album'],
  ['NC', 'userRadiosId', { code: 200, djRadios: [{ id: 8, name: 'radio' }] }, 'radio'],
  ['KG', 'artistAlbumsId', { data: { info: [{ albumid: 8, albumname: 'title' }] } }, 'album'],
  ['KG', 'artistVideosId', { data: [{ mkv_qhd_hash: 'a'.repeat(32), video_name: 'test' }] }, 'video'],
  [
    'KW',
    'artistAlbumsId',
    { code: 200, data: { albumList: [{ artistid: '123', albumid: 8, album: 'title' }] } },
    'album'
  ],
  [
    'KW',
    'artistVideosId',
    { code: 200, data: { mvlist: [{ id: 8, name: 'title', artistid: 80, artist: '甲&乙' }] } },
    'video'
  ],
  [
    'QQ',
    'artistAlbumsId',
    { code: 0, req: { code: 0, data: { list: [{ album_mid: 'xyz', album_name: 'title' }] } } },
    'album'
  ],
  [
    'QQ',
    'artistVideosId',
    { code: 0, req: { code: 0, data: { list: [{ vid: 'vid', title: 'title' }] } } },
    'video'
  ],
  ['QQ', 'userId', { code: 0, data: { disslist: [{ tid: 8, diss_name: 'title' }] } }, 'playlist'],
  ['QQ', 'userSavedId', { code: 0, data: { cdlist: [{ dissid: 8, dissname: 'saved' }] } }, 'playlist'],
  [
    'QQ',
    'userAlbumsId',
    { code: 0, data: { albumlist: [{ albummid: 'A', albumname: 'title' }] } },
    'album'
  ],
  ['DT', 'userId', { data: { object_list: [{ id: 8, name: 'title' }] } }, 'album'],
  ['ME', 'userCreatedId', { info: { Datas: [{ id: 8, title: 'title' }] } }, 'playlist'],
  ['ME', 'userSavedId', { info: { Datas: [{ id: 8, title: 'title' }] } }, 'playlist'],
  ['ME', 'userRadiosId', { info: { Datas: [{ id: 8, name: 'title' }] } }, 'radio'],
  ['ME', 'userSubscriptionsId', { info: { Datas: [{ id: 8, name: 'title' }] } }, 'radio'],
  ['XM', 'userRadiosId', { data: { albumList: [{ id: 8, title: 'title' }] } }, 'radio'],
  ['XM', 'userSubscriptionsId', { data: { albumsInfo: [{ id: 8, title: 'title' }] } }, 'radio'],
  ['MG', 'artistAlbumsId', { data: { contents: [{ resId: 8, txt: 'title' }] } }, 'album'],
  [
    'DB',
    'userId',
    '<div class="grid-view"><div class="item"><a href="/subject/8/"><span class="title">title</span></a></div></div>',
    'album'
  ]
]
it.each(cases)('parses %s %s and retains the real source', async (source, kind, body, type) => {
  vi.stubGlobal('fetch', async () => (typeof body === 'string' ? new Response(body) : Response.json(body)))
  expect(profileTabs(source, kind)).toContain(kind)
  const data = await discover(kind, '123', 1, AbortSignal.timeout(9000), source)
  if (type === 'video') expect(data.songs[0]).toMatchObject({ video: true, source })
  else expect(data.items[0]).toMatchObject({ kind: type, source })
})
it('does not attribute an unrelated KW search hit to an artist', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json({
      albumlist: [{ artistid: '1234', albumid: 1, name: 'unrelated' }],
      abslist: [{ ARTISTID: '2123', NAME: 'unrelated', MUSICRID: '8', MVFLAG: 1 }]
    })
  )
  for (const kind of ['artistAlbumsId', 'artistVideosId'] as const)
    await expect(discover(kind, '123', 1, AbortSignal.timeout(2000), 'KW')).rejects.toThrow('schema')
})
it('rejects unrelated IDs before dispatch and accepts a genuinely empty MG album', async () => {
  const fn = vi.fn(async () => Response.json({ code: '000000', resource: [] }))
  vi.stubGlobal('fetch', fn)
  await expect(discover('artistAlbumsId', 'abc?sid', 1, AbortSignal.timeout(3000), 'NC')).rejects.toThrow()
  await expect(discover('userSavedId', '123', 1, AbortSignal.timeout(3000), 'NC')).rejects.toThrow()
  expect(fn).not.toHaveBeenCalled()
  expect((await discover('albumId', '128', 1, AbortSignal.timeout(3000), 'MG')).songs).toEqual([])
})
it('fits Java window presets inside the current monitor and ignores invalid UI options', () => {
  const screen = { x: -1520, y: -40, width: 1520, height: 880 }
  expect(mainBounds('1200', screen)).toEqual({ width: 1200, height: 750, x: -1360, y: 25 })
  expect(mainBounds('1920', screen)).toMatchObject({ width: 1496, height: 856 })
  const p = empty().prefs
  update(p, {
    uiFont: 'mi',
    lyricFont: 'pixel',
    close: 'mini',
    windowSize: '1040',
    deskReturnMotion: false
  })
  update(p, {
    uiFont: 'inherit',
    lyricFont: 'other',
    close: 'invalid',
    windowSize: '-1',
    deskReturnMotion: 1
  })
  expect(p).toMatchObject({
    uiFont: 'mi',
    lyricFont: 'pixel',
    close: 'mini',
    windowSize: '1040',
    deskReturnMotion: false
  })
})
