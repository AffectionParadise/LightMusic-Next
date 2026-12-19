// Run between steps of the visible Windows wizard. Never installs or uninstalls.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { prepareStudy } from '../helpers/guide-study.mjs'

const [id, phase, version] = process.argv.slice(2)
assert.equal(process.platform, 'win32')
assert.match(id ?? '', /^wizard-[a-z0-9-]+$/)
assert.ok(['first', 'restart', 'upgrade', 'removed'].includes(phase))
const root = resolve('.scratch/runs/quick-start', id)
const dest = join(root, '全新 安装', 'LightMusic')
const executablePath = join(dest, 'LightMusic.exe')
const profile = join(root, '独立资料')
// The wizard fixtures require an account with no pre-existing LightMusic install or cache.
const cache = join(process.env.LOCALAPPDATA, 'lightmusic-next-updater', 'installer.exe')
const library = join(profile, 'library.json')
const files = ['晨光.wav', '晨光.lrc', '晚霞.wav'].map((f) => join(root, '练习音乐', f))
const snapshot = () =>
  [library, ...files].map((p) => createHash('sha256').update(readFileSync(p)).digest('hex'))
const saved = (key) => join(root, key + '.json')
const save = (key, obj) => writeFileSync(saved(key), JSON.stringify(obj), { flag: 'wx' })
const load = (key) => JSON.parse(readFileSync(saved(key), 'utf8'))
assert.equal(realpathSync(root), root)
if (phase === 'removed') {
  assert.ok(!existsSync(dest))
  assert.deepEqual(snapshot(), load('before-removal'))
  assert.ok(!existsSync(cache), 'The wizard left the cached installer behind')
  console.log('PASS installation and cached installer gone, library and original sample hashes unchanged')
  process.exit(0)
}
assert.match(version ?? '', /^\d+\.\d+\.\d+$/)
assert.equal(realpathSync(executablePath), executablePath)
// The executable resource can disagree with app.getVersion() when a build overrides metadata.
const properties = execFileSync(
  join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
  [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    '$v = (Get-Item -LiteralPath $env:LIGHTMUSIC_INSTALLED_EXE).VersionInfo; $v.FileVersion; $v.ProductVersion'
  ],
  { windowsHide: true, encoding: 'utf8', env: { ...process.env, LIGHTMUSIC_INSTALLED_EXE: executablePath } }
)
assert.deepEqual(properties.trim().split(/\r?\n/), [version, version])
if (phase === 'first') {
  assert.ok(!existsSync(profile))
  prepareStudy(root)
} else {
  assert.equal(realpathSync(profile), profile)
  if (phase === 'upgrade') {
    assert.deepEqual(snapshot(), load('before-upgrade'))
    assert.ok(version.localeCompare(load('initial').version, 'en', { numeric: true }) > 0)
  }
}
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ executablePath, args: ['--mute-audio', '--disable-audio-output'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(9000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.name))
  const read = () => w.evaluate(() => window.light.initial())
  const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
  const button = (name, parent = w) => parent.getByRole('button', { name, exact: true })
  await w.locator('main .library').waitFor()
  const meta = await app.evaluate(({ app }) => ({
    packaged: app.isPackaged,
    version: app.getVersion(),
    profile: app.getPath('userData'),
    exe: app.getPath('exe')
  }))
  assert.deepEqual(meta, { packaged: true, version, profile, exe: executablePath })
  const ids = (s, list) => s.lists.find((l) => l.id === list).ids
  const current = (s) => s.queue.find((e) => e.key === s.current)?.id
  const tip = w.locator('.qs-player')
  const waitForTrack = async (id) => {
    await w.waitForFunction(async (expected) => {
      const s = await window.light.initial()
      return (
        s.queue.find((e) => e.key === s.current)?.id === expected &&
        s.playing &&
        !s.deferred &&
        !s.error &&
        s.session === s.startedSession &&
        s.time > 0.5
      )
    }, id)
  }
  const start = await read()
  assert.equal(start.playing, false)
  if (phase === 'first') {
    const entry = w.locator('.qs-inline')
    await entry.waitFor()
    assert.equal(start.current, '')
    assert.deepEqual(ids(start, 'local'), [])
    assert.deepEqual(ids(start, 'liked'), [])
    await send({
      type: 'settings',
      patch: { onlineLyrics: false, volume: 0.23, followOS: false, language: 'zh' }
    })
    // Supply only the selected fixture paths. The native picker is covered separately by --picker.
    await app.evaluate(
      ({ dialog }, filePaths) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths })
      },
      [files[0], files[2]]
    )
    await button('添加歌曲文件', entry).click()
    const target = w.locator('[data-guide-track]')
    await target.waitFor()
    const before = await read()
    assert.equal(before.playing, false)
    assert.equal(before.session, start.session)
    const local = ids(before, 'local')
    assert.equal(local.length, 2)
    assert.equal(await target.getAttribute('data-track'), '晨光')
    await target.press('Enter')
    await tip.waitFor()
    const first = local.find((id) => before.tracks[id].title === '晨光')
    await waitForTrack(first)
    assert.equal((await read()).session, start.session + 1)
    await button('收藏这首歌', tip).click()
    await button('在我的收藏中查看', tip).waitFor()
    await send({ type: 'toggle' })
    await w.waitForFunction(async () => !(await window.light.initial()).playing)
    const state = await read()
    assert.deepEqual(ids(state, 'liked'), [first])
    save('initial', { version, local, first, queue: state.queue.map((e) => e.id) })
    console.log('PASS installed first launch, empty guide, import, first play, favorite and pause', version)
  } else {
    const prior = load('initial')
    assert.equal(await w.locator('.qs-inline,.qs-hint,.qs-player,.guide,[data-guide-track]').count(), 0)
    assert.deepEqual(ids(start, 'local'), prior.local)
    assert.deepEqual(ids(start, 'liked'), [prior.first])
    assert.deepEqual(
      start.queue.map((e) => e.id),
      prior.queue
    )
    assert.equal(current(start), prior.first)
    assert.equal(start.prefs.volume, 0.23)
    await button('主菜单').click()
    await w.locator('.popup-menu').getByText('首次使用指南').click()
    await w.locator('.guide .qs-start').getByRole('heading', { name: '晨光' }).waitFor()
    await w.keyboard.press('Escape')
    await w.locator('.guide').waitFor({ state: 'detached' })
    if (phase === 'upgrade') {
      await w.locator('[data-track="晚霞"]').dblclick()
      await waitForTrack(prior.local.find((id) => start.tracks[id].title === '晚霞'))
      assert.equal(await tip.count(), 0)
      await send({ type: 'stop' })
    }
    console.log(
      'PASS',
      phase,
      version,
      'library, favorite, queue, selection, preferences and guide re-entry'
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
if (phase === 'restart') save('before-upgrade', snapshot())
if (phase === 'upgrade') save('before-removal', snapshot())
