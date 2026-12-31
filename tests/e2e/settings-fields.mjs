import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { ownApplication } from '../helpers/electron-session.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'

// 每组都有独立的曲库和实际重启。仅预置曲目与不在测量范围内的环境条件，目标字段全部通过界面修改。
const groups = {
  cover: ['wallFinite', 'wallRadioHide', 'wallLook', 'wallWindows', 'wallStack', 'wallWide', 'wallTilt',
    'wallDirection', 'wallClear', 'wallStyle', 'wallLyrics', 'wallBlur', 'wallBadge', 'wallVignette',
    'wallTint', 'wallColor', 'wallTintAmount'],
  lyric: ['lyricHideOriginal', 'normalLyricOffsets', 'regularLook', 'foliaDisplay', 'fontSize', 'follow', 'lyricAlign'],
  audio: ['adaptiveMix', 'mixRing', 'mixCard', 'rate', 'lowLatency', 'resampleQuality', 'depth', 'mixRoll',
    'crossfadeSeconds', 'crossfadeCurve'],
  library: ['fillOrder', 'lyricLrcCopy'],
  desktop: ['deskShade', 'desktopText', 'desktopAccent'],
  pin: ['mainTop']
}
assert.equal(new Set(Object.values(groups).flat()).size, 40)

function prepare(dir, group) {
  const ids = ['a', 'b', 'c'].map(c => c.repeat(64))
  const data = {}
  const sound = guideWave(100)
  for (const [i, id] of ids.entries()) {
    const path = join(dir, id + '.wav')
    writeFileSync(path, sound)
    for (const [suffix, label] of [['', '晚风吹过山岗'], ['.roma', 'reading'], ['.trans', '译文']]) {
      const lines = Array.from({ length: 24 }, (_, i) => {
        const stamp = [Math.floor(i / 15), i * 4 % 60].map(n => String(n).padStart(2, '0')).join(':')
        return '[' + stamp + '.00]' + label + (i + 1)
      })
      writeFileSync(join(dir, id + suffix + '.lrc'), lines.join('\n'))
    }
    data[id] = {
      id, path, filename: id + '.wav', title: ['Amber', 'Blue', 'Cedar'][i], artist: 'LightMusic',
      format: 'WAV', duration: 100, bpm: 120, coverChecked: true, qualityChecked: true
    }
  }
  const queue = Array.from({ length: group === 'cover' ? 32 : 3 }, (_, i) => ({ key: 'song' + i, id: ids[i % ids.length] }))
  const folder = join(dir, 'downloads')
  mkdirSync(folder)
  if (group === 'library') {
    // 仅下载标记用的歌词，接口由本地固定响应接管。曲库仍保留三首缺少专辑的本地样本。
    data['NC-41'] = { id: 'NC-41', remote: { id: '41' }, source: 'NC', format: 'NC',
      title: 'Marker', artist: 'Fixture', duration: 100, coverChecked: true }
    queue[0].id = 'NC-41'
  }
  const prefs = {
    language: 'zh', languageSystem: false, reduce: true, autoCheckUpdates: false, hotSearch: false, suggest: false,
    onlineLyrics: false, autoResume: false, followOS: false, mixNeuralAuto: false, output: 'browser', mode: 102,
    romaji: true, translation: true, lock: false, deskTop: false
  }
  for (const key of groups[group]) assert(!Object.hasOwn(prefs, key), key)
  writeFileSync(join(dir, 'library.json'), JSON.stringify({
    version: 1, data, queue, current: 'song0', time: 1.3, prefs, folder,
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }, { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }]
  }))
  return ids[0]
}

async function run(group) {
  const { [group + 'Fields']: exercise } = await import('../helpers/settings-' + group + '-fields.mjs')
  // Windows 上 Chromium 子进程可能稍后才释放资料文件，清理时只重试本组新建的临时目录。
  using dir = {
    path: mkdtempSync(join(tmpdir(), 'lm-fields-' + group + '-')),
    [Symbol.dispose]() { rmSync(this.path, { recursive: true, maxRetries: 5 }) }
  }
  const id = prepare(dir.path, group)
  const env = { ...process.env, LIGHTMUSIC_PROFILE: dir.path, LIGHTMUSIC_TEST_WINDOWS: group === 'pin' ? 'visible' : 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  let app, session, w, initial, restart = 0
  const errors = []
  const evidence = new Map()
  const read = () => w.evaluate(() => window.light.initial())
  const prefs = async () => (await read()).prefs
  const button = (name, scope = w) => scope.getByRole('button', { name, exact: true }).first()
  const select = (p, key, field) => field === undefined ? p[key] : p[key][field]
  async function launch() {
    app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
    session = ownApplication(app)
    app.process().once('exit', (code, signal) => console.log('exit', group, code, signal))
    const observe = page => {
      page.on('pageerror', err => errors.push(err.message))
      page.on('crash', () => errors.push('窗口渲染进程异常退出'))
    }
    app.windows().forEach(observe)
    app.on('window', observe)
    w = await session.firstWindow()
    w.setDefaultTimeout(8500)
    await w.locator('main').waitFor()
    await (await app.browserWindow(w)).evaluate(win => win.setContentSize(1100, 800))
  }
  const t = {
    get w() { return w },
    get app() { return app },
    id, read, prefs, button, folder: join(dir.path, 'downloads'),
    async hint(key, pattern) {
      const info = t.row(key).locator('.setting-info')
      const note = t.row(key).locator('.setting-description')
      const prior = (await prefs())[key]
      await info.click()
      await note.waitFor()
      assert.equal(await info.getAttribute('aria-controls'), await note.getAttribute('id'))
      assert.match(await note.innerText(), pattern, key)
      await info.click()
      await note.waitFor({ state: 'hidden' })
      assert.deepEqual((await prefs())[key], prior)
    },
    row: key => w.locator('[data-pref="' + key + '"]:visible').first(),
    async open(page) {
      const grid = w.locator('.pref-grid')
      if (!(await grid.isVisible())) await button('设置').click()
      await grid.locator('nav [data-page="' + page + '"]').click()
      await w.locator('.pref-page[data-page="' + page + '"][data-ready]').waitFor()
    },
    async close() {
      await button('完成', w.locator('.settings .dialog > .end')).click()
      await w.locator('.pref-grid').waitFor({ state: 'hidden' })
    },
    async mark(key, expected, field) {
      assert(groups[group].includes(key), key)
      assert.notDeepEqual(select(initial, key, field), expected, key + ' 应与初始值不同')
      const start = Date.now()
      let current = select(await prefs(), key, field)
      while (!isDeepStrictEqual(current, expected) && Date.now() - start < 3500) {
        await w.waitForTimeout(30)
        current = select(await prefs(), key, field)
      }
      assert.deepEqual(current, expected, key + ' 即时值')
      evidence.set(key, { field, expected, restart })
      console.log('applied', key, field ?? '', JSON.stringify(expected))
    },
    async restart() {
      const prior = await prefs()
      for (const [key, item] of evidence)
        assert.deepEqual(select(prior, key, item.field), item.expected, key + ' 退出前')
      await session.close()
      session = undefined
      app = undefined
      await launch()
      restart++
      const saved = await prefs()
      for (const [key, item] of evidence)
        assert.deepEqual(select(saved, key, item.field), item.expected, key + ' 重启后')
      console.log('restarted', group, evidence.size)
    },
    async shown(key, actual) {
      const item = evidence.get(key)
      assert(item && item.restart < restart, key + ' 须重新启动后核对')
      assert.deepEqual(actual, item.expected, key + ' 重启后的控件')
      item.shown = true
      console.log('displayed', key)
    }
  }
  try {
    await launch()
    initial = await prefs()
    await exercise(t)
    assert.deepEqual(groups[group].filter(key => !evidence.get(key)?.shown), [])
    assert.deepEqual(errors, [])
    console.log('PASS', group, evidence.size, groups[group].join(' '))
  } catch (error) {
    await session?.disconnected(error)
    console.error('FAILED', group, 'last', [...evidence.keys()].at(-1), 'restart', restart, errors)
    if (process.env.LIGHTMUSIC_SHOTS && w && !w.isClosed())
      await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, group + '-failure.png') }).catch(() => {})
    throw error
  } finally {
    await session?.[Symbol.asyncDispose]()
  }
}

// 默认无干扰运行 39 项。完整复测时传入 cover lyric audio library desktop pin，最后一组会显示置顶窗口。
const requested = process.argv.slice(2)
for (const name of requested.length ? requested : Object.keys(groups).filter(key => key !== 'pin')) {
  assert(Object.hasOwn(groups, name))
  await run(name)
}
