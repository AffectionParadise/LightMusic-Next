import { restoreDesk } from '../../src/core/desktop'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { deflateSync } from 'node:zlib'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dialog } from 'electron'
import catalog from '../../src/shared/catalog.json'
import { Library } from '../../src/main/library/library'
import { decode } from '../../src/core/legacy'
import { connectDecisions, disconnectDecisions, answerDecision } from '../../src/main/decision'
import type { DecisionAnswer } from '../../src/shared/decision'

vi.mock('electron', () => ({ dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() } }))
const a = { source: 0, id: '331', name: 'A' },
  b = { ...a, id: '332', name: 'B' }
const pack = (data: object) => deflateSync(JSON.stringify(data))
let dir: string, lib: Library, choice: DecisionAnswer
beforeEach(() => {
  dir = fs.mkdtempSync(join(tmpdir(), 'lm-migration-'))
  lib = new Library(dir)
  choice = 'confirm'
  connectDecisions(({ token }) => answerDecision(token, choice))
})
afterEach(() => {
  disconnectDecisions()
  vi.restoreAllMocks()
  fs.rmSync(dir, { recursive: true, force: true })
})
async function load(data: object, answer: DecisionAnswer = 'confirm') {
  const file = join(dir, 'config.lmd')
  fs.writeFileSync(file, pack(data))
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: false, filePaths: [file] })
  choice = answer
  return lib.import()
}
it.each([
  [0, 0],
  [1, -1],
  [2, 1],
  [3, 2],
  [5, -1]
])('maps original occurrence %i to %i without reusing stale time', (currSong, index) => {
  const v = decode(pack({ playQueue: [a, 'bad', b, a], currSong, playbackPosition: 12 }), true)
  expect(v.queue.findIndex((t) => t.key === v.current)).toBe(index)
  expect(v.time).toBe(index < 0 ? 0 : 12)
  expect(v.skipped).toBe(1)
})
it('F12 preserves distinct favorites and verified save dates across repeated JSON merges and restart', async () => {
  const collectionPlaylists = [{ collectionPlaylistIsDefault: true, collectionPlaylistMusicList: [a,a,b] }]
  const playlistCollection = [a, { ...a, source: 1 }]
  await load({ collectionPlaylists, playlistCollection })
  const liked = (store: Library) => store.s.lists.find(l=>l.id==='liked')!.ids
  const saved = [...liked(lib)]
  expect(saved).toHaveLength(2)
  expect(lib.s.favorites).toHaveLength(2)
  expect(lib.s.favoriteMeta).toEqual({})
  const key = 't:' + saved[0]
  lib.s.favoriteMeta = {[key]: {at: 1234, pinned: true}}
  const file = join(dir,'favorites.json')
  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({ canceled: false, filePath:file })
  await lib.export()
  const payload=JSON.parse(fs.readFileSync(file,'utf8'))
  expect(payload.lightMusicFavoriteMeta).toEqual(lib.s.favoriteMeta)
  expect(payload.favoriteViews).toBeUndefined()
  const root = join(dir,'restored')
  fs.mkdirSync(root)
  const restored = new Library(root)
  async function merge(){
    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled:false,filePaths:[file] })
    await restored.import()
  }
  await merge()
  expect(restored.s.favoriteMeta).toEqual(lib.s.favoriteMeta)
  restored.s.favoriteMeta![key].at=9876
  await merge()
  const restarted=new Library(root)
  expect(liked(restarted)).toEqual(saved)
  expect(restarted.s.favorites.map(e=>e.source)).toEqual(lib.s.favorites.map(e=>e.source))
  expect(restarted.s.favoriteMeta).toEqual({[key]:{at:9876,pinned:true}})
})
it.each([null, false, '', '  ', -1, 1.2])('rejects malformed current index %j', (currSong) => {
  expect(decode(pack({ playQueue: [a, b], currSong, playbackPosition: 10 }), true)).toMatchObject({
    current: '',
    time: 0
  })
})
it('clears playback on an invalid queue and ignores nonfinite times', () => {
  expect(decode(pack({ playQueue: [false, null], currSong: 0, playbackPosition: 2 }), true)).toMatchObject({
    queue: [],
    current: '',
    time: 0
  })
  expect(decode(pack({ playQueue: [a], currSong: 0, playbackPosition: 'Infinity' }), true).time).toBe(0)
})
it('preserves the current session on lists-only import, handles cancellation and two consecutive imports', async () => {
  const data = {
    localPlaylists: [{ localPlaylistName: 'from Java', localPlaylistMusicList: [b, b] }],
    playQueue: [a, 'no', b, a],
    currSong: 2,
    playbackPosition: 12,
    videoOnly: true,
    lyricStyleFavorites: catalog.styles.map((x) => x.id).filter((x) => x !== 'tune')
  }
  lib.s.styleStars = ['tune']
  lib.s.playing = true
  await load(data, 'cancel')
  expect(fs.existsSync(join(dir, 'library.json.before-import'))).toBe(false)
  await load(data, 'alternate')
  expect(lib.s.playing).toBe(true)
  expect(lib.s.queue).toHaveLength(0)
  expect(lib.s.prefs.videoFocus).toBe(false)
  expect(Object.keys(lib.data)).toHaveLength(1)
  await load(data)
  const before = new Library(dir).s.styleStars
  expect(before[0]).toBe('tune')
  await load(data)
  const saved = new Library(dir).s
  expect(saved.styleStars).toEqual(before)
  expect(saved.styleStars).toHaveLength(catalog.styles.length)
  expect(saved.lists.find((l) => l.title === 'from Java')?.ids).toHaveLength(2)
  expect(saved.current).toBe(saved.queue[1].key)
  expect(saved.time).toBe(12)
  expect(saved.prefs).toMatchObject({ videoOnly: false, videoFocus: true })
})
it('restores the earlier snapshot after two imports', async () => {
  await load({ localPlaylists: [{ localPlaylistName: 'from Java', localPlaylistMusicList: [b] }] })
  await load({ history: [] })
  choice = 'alternate'
  expect(await lib.restore()).toBe('restart')
  expect(new Library(dir).s.lists.some((l) => l.title === 'from Java')).toBe(false)
})
it('rolls back in memory and on disk if final library rename fails', async () => {
  const rename = fs.renameSync
  let count = 0
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    if (to === join(dir, 'library.json') && ++count === 2) throw Error('simulated I/O failure')
    return rename(from, to)
  })
  await expect(load({ playQueue: [b], currSong: 0 })).rejects.toThrow('simulated')
  for (const state of [lib.s, new Library(dir).s]) expect(state.queue).toHaveLength(0)
})

it('can import the queue while leaving the custom preset and theme libraries unchanged', async () => {
  await load(
    {
      playQueue: [b],
      currSong: 0,
      audioEffects: { presets: { Bright: { gains: Array(10).fill(3) } } },
      customThemes: [{ name: 'Bright' }]
    },
    'skipDesigns'
  )
  const state = new Library(dir).s
  expect(state.themes).toHaveLength(0)
  expect(state.presets).toHaveLength(0)
  expect(state.current).toBe(state.queue[0].key)
})
it('merges themes, custom EQ and roots idempotently without opening external paths', async () => {
  const payload = {
    history: [],
    catalogs: [dir, dir, '../invalid', '//server/share'],
    currentThemeId: 'custom-night',
    customThemes: [
      {
        themeId: 'custom-night',
        name: '海',
        textColor: '000000',
        bgColor: 'ffffff',
        imgKey: '../../ignored'
      }
    ],
    themeSettings: { favorites: ['custom-night'] },
    audioEffects: {
      preset: 'user:Moon',
      presets: { Moon: { gains: Array(10).fill(2) } },
      fir: [0, 0.25, 0.5, 0.25],
      firLatency: 2
    }
  }
  await load(payload)
  await load(payload)
  const s = new Library(dir).s
  expect(s.presets).toHaveLength(1)
  expect(s.presets[0].eqOnly).toBe(true)
  expect(s.catalogRoots).toHaveLength(1)
  expect(s.themes).toHaveLength(1)
  expect(s.themes[0]).toMatchObject({ mode: 'LIGHT', image: '', background: '#ffffff' })
  expect(s.themeStars).toEqual([s.themes[0].id])
  expect(s.prefs).toMatchObject({ theme: s.themes[0].id, firLatency: 2, eq: Array(10).fill(2) })
})

it('restores Java tab indexes as stable playlist, favorites and discovery routes', async () => {
  const data = {
    localPlaylists: [{ localPlaylistIsDefault: true }, { localPlaylistName: 'Morning' }],
    tabIndex: 0,
    personalTabIndex: 0,
    localPlaylistIndex: 1
  }
  await load(data)
  const saved = new Library(dir).s
  expect(saved.navigation?.page).toBe(saved.lists.find((l) => l.title === 'Morning')?.id)
  expect(saved.prefs.rememberLibraryPage).toBe(true)
  expect(
    decode(pack({ ...data, personalTabIndex: 2, collectionTabIndex: 6 }), true).navigation
  ).toMatchObject({ page: 'liked', favorite: 'mv' })
  expect(decode(pack({ ...data, tabIndex: 1, recommendTabIndex: 9 }), true).navigation).toMatchObject({
    page: 'discover',
    section: 'mvTop'
  })
  expect(decode(pack({ ...data, tabIndex: 11 }), true).navigation?.page).toBe('queue')
  expect(decode(pack({ ...data, tabIndex: 999 }), true).navigation).toBeUndefined()
})
it('keeps the local video label choice when the Java hide-window switch is off', async () => {
  lib.s.prefs.videoOnly = true
  lib.s.prefs.videoFocus = true
  await load({ history: [], videoOnly: false })
  expect(new Library(dir).s.prefs).toMatchObject({ videoOnly: true, videoFocus: false })
})
it('preserves two identically named but different EQ curves and theme copies across repeated imports', async () => {
  const data = {
    history: [],
    audioEffects: { presets: { Soft: { gains: Array(10).fill(2) } } },
    customThemes: [{ name: 'Snow', bgColor: '#eeeeee' }]
  }
  await load(data)
  const changed = {
    ...data,
    audioEffects: { presets: { Soft: { gains: Array(10).fill(1) } } },
    customThemes: [{ name: 'Snow', bgColor: '#abcdef' }]
  }
  await load(changed)
  await load(changed)
  const state = new Library(dir).s
  expect(state.presets.map((x) => x.name)).toEqual(['Soft', 'Soft (Java)'])
  expect(state.themes.map((x) => x.zh)).toEqual(['Snow', 'Snow (Java)'])
})

it('rejects UNC, device and filesystem roots, and merges trailing separators', async () => {
  await load({
    history: [],
    catalogs: [dir, join(dir, '/'), '/', 'C:\\', '\\\\server\\share', '\\\\?\\C:\\music', 'folder']
  })
  expect(new Library(dir).s.catalogRoots).toHaveLength(1)
})

it('restores relative Java lyric placement on a resized or negative-coordinate display, including nested-only records', async () => {
  const primary = { x: 0, y: 0, width: 1600, height: 900 }
  const secondary = { x: -1280, y: -80, width: 1280, height: 768 }
  await load({ playQueue: [a], desktopLyricView: { x: 2500, y: 10000, width: 600, screen: 'legacy' } })
  const saved = new Library(dir).bounds.desktop
  expect(restoreDesk(primary, 100, saved)).toEqual({ x: 258, y: 784, width: 600, height: 100 })
  expect(restoreDesk(secondary, 100, saved)).toEqual({ x: -1102, y: 572, width: 600, height: 100 })
  await load({
    playQueue: [a],
    desktopLyricX: -1,
    desktopLyricY: -1,
    desktopLyricView: { x: 5000, y: 0, width: 0 }
  })
  expect(restoreDesk(primary, 100, lib.bounds.desktop)).toEqual({ x: 320, y: 16, width: 960, height: 100 })
  await load({
    playQueue: [a],
    desktopLyricX: 180,
    desktopLyricY: 105,
    desktopLyricView: { x: 10001, y: 5000, width: 680 }
  })
  expect(lib.bounds.desktop).toEqual({ x: 180, y: 105, width: 680, height: 136 })
})

it('导入确认期间收藏同一歌单，提交和重启后各保留一份', async () => {
  const data = { playlistCollection: [a] }
  const favorite = decode(pack(data), true).favorites[0]
  connectDecisions(({ token }) => {
    lib.s.favorites.push(favorite)
    answerDecision(token, 'confirm')
  })
  await load(data)
  expect(lib.s.favorites).toHaveLength(1)
  expect(new Library(dir).s.favorites).toHaveLength(1)
})
