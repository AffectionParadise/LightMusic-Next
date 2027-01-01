import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ownApplication } from '../helpers/electron-session.mjs'
import { _electron as electron } from 'playwright'
import { build } from 'electron-vite'
import { createLogger } from 'vite'
import { stop as stopEsbuild } from 'esbuild'
import { playerBuildInputs, playerFingerprint } from '../../scripts/debug-player.mjs'
import { snapshotProfile, withSnapshot } from '../../scripts/debug-snapshot.mjs'

function checkMap(file, source) {
  const map = JSON.parse(readFileSync(file, 'utf8'))
  const i = map.sources.findIndex((s) => resolve(dirname(file), s) === resolve(source))
  assert.ok(i >= 0, 'Missing source in ' + file + ': ' + source)
  assert.equal(
    map.sourcesContent[i].replaceAll('\r', ''),
    readFileSync(source, 'utf8').replaceAll('\r', '')
  )
}

function silentWave() {
  const data = Buffer.alloc(44 + 44100 * 2 * 60)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(44100, 24)
  data.writeUInt32LE(88200, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(data.length - 44, 40)
  return data
}

// 只编辑和重建隔离副本，用户源码和 out/ 均不得变化。
const root = realpathSync('.')
const scratch = join(root, '.scratch')
mkdirSync(scratch, { recursive: true })
assert.equal(realpathSync(scratch), scratch)
const workspace = mkdtempSync(join(scratch, '快照验收-'))
try {
  const inputs = playerBuildInputs()
  for (const item of inputs) cpSync(item, join(workspace, item), { recursive: true })
  process.chdir(workspace)
  const manifest = inputs.find(item => item.endsWith('mod.json'))
  assert.ok(manifest, 'Missing community credits in snapshot')
  const original = playerFingerprint(process.env)
  for (const file of ['third-party/folia/mods/extensions/bpm-style-director/estimator.mjs', manifest, 'scripts/debug-maps.ts']) {
    const content = readFileSync(file)
    appendFileSync(file, '\n')
    assert.notEqual(playerFingerprint(process.env), original, file)
    writeFileSync(file, content)
  }
  assert.equal(playerFingerprint(process.env), original)
  console.log('PASS debug maps, tempo estimator and community credits invalidate the player cache')
  process.env.ELECTRON_RENDERER_URL = 'http://127.0.0.1:1/unreachable'
  delete process.env.LIGHTMUSIC_PROFILE
  process.env.LIGHTMUSIC_TEST_WINDOWS = 'hidden'
  const profile = resolve('.scratch/vscode-snapshot-profile')
  const sessions = resolve('.scratch/debug-snapshots')
  mkdirSync(sessions, { recursive: true })
  function markedSession(pid) {
    const dir = mkdtempSync(join(sessions, 'session-'))
    writeFileSync(join(dir, '.lightmusic-next.pid'), String(pid))
    return dir
  }
  const active = markedSession(process.pid)
  const exited = markedSession(spawnSync(process.execPath, ['-e', ''], { windowsHide: true }).pid)
  const unmarked = mkdtempSync(join(sessions, 'session-'))
  const audio = resolve('快照测试.wav')
  writeFileSync(audio, silentWave())
  const snapshotTask = withSnapshot(async (dir, env) => {
    assert.ok(!existsSync(join(dir, '.lightmusic-next.pid')), '交给调用方后不再使用构建进程标记')
    assert.ok(existsSync(active) && existsSync(unmarked) && !existsSync(exited))
    assert.equal(env.ELECTRON_RENDERER_URL, undefined)
    assert.equal(env.LIGHTMUSIC_PROFILE, profile)
    assert.equal(existsSync('out'), false)
    const out = join(dir, 'out')
    for (const asset of ['package.json', 'resources/icon/form/down.svg'])
      assert.deepEqual(readFileSync(join(dir, asset)), readFileSync(asset))
    assert.ok(existsSync(join(dir, 'node_modules/kuromoji/dict/base.dat.gz')))
    checkMap(join(out, 'main/index.js.map'), 'src/main/index.ts')
    checkMap(join(out, 'preload/index.cjs.map'), 'src/preload/index.ts')
    const assets = join(out, 'renderer/assets')
    const maps = readdirSync(assets).filter(name => name.endsWith('.js.map'))
    for (const entry of ['index', 'App']) {
      const map = maps.find(name => name.startsWith(entry + '-'))
      assert.ok(map, 'Missing renderer source map for ' + entry)
      checkMap(join(assets, map), 'src/renderer/src/' + entry + '.tsx')
    }
    console.log('PASS source maps for main, preload and renderer')
    const app = await electron.launch({ args: [dir, '--mute-audio'], env })
    const session = ownApplication(app)
    try {
      const w = await app.firstWindow()
      await w.waitForSelector('main')
      assert.equal(fileURLToPath(w.url()), join(out, 'renderer/index.html'))
      assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
      if (process.platform === 'win32') {
        assert.equal(snapshotProfile(profile), resolve('.scratch/vscode-snapshot-fallback'))
        const custom = resolve('custom-profile')
        assert.equal(snapshotProfile(custom), custom)
        console.log('PASS busy snapshot profile selects separate data without redirecting custom profiles')
      }
      // 干净启动会复用构建并隔离输出，即使其他快照及其渲染进程仍在运行。
      await withSnapshot(async (other) => {
        assert.notEqual(other, dir)
        const icon = 'resources/icon/form/down.svg'
        appendFileSync(join(other, icon), '<!-- isolated -->')
        assert.deepEqual(readFileSync(join(dir, icon)), readFileSync(icon))
        checkMap(join(other, 'out/main/index.js.map'), 'src/main/index.ts')
        checkMap(join(other, 'out/preload/index.cjs.map'), 'src/preload/index.ts')
        const appMap = maps.find(name => name.startsWith('App-'))
        checkMap(join(other, 'out/renderer/assets', appMap), 'src/renderer/src/App.tsx')
        appendFileSync(join(other, 'out/main/index.js'), '// second instance')
        assert.ok(!readFileSync(join(out,'main/index.js'),'utf8').endsWith('// second instance'))
      })
      console.log('PASS concurrent snapshots have private files and valid cached maps')
      await app.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
      }, audio)
      await w.getByText('添加歌曲文件', { exact: true }).first().click()
      await w.locator('[data-track="快照测试"]').dblclick()
      await w.waitForFunction(async () => (await window.light.initial()).time > 0)
      const read = () => w.evaluate(() => window.light.initial())
      const before = await read()
      assert.ok(before.playing && existsSync(join(out, 'folia/index.html')))
      const stamp = await w.evaluate(() => performance.timeOrigin)
      const pid = app.process().pid
      const change = '\nthrow new Error("Not part of the running snapshot")\n'
      for (const entry of ['src/main/index.ts', 'src/preload/index.ts', 'src/renderer/src/index.tsx'])
        appendFileSync(entry, change)
      // 保留真实构建诊断，检查混合导入和第三方注释等只在重新打包时出现的警告。
      const logger = createLogger('warn')
      await build({ logLevel: 'warn', customLogger: logger })
      assert.equal(logger.hasWarned, false, '快照重建出现警告，详见上方构建输出')
      assert.ok(readFileSync('out/main/index.js', 'utf8').includes('Not part of the running snapshot'))
      const after = await read()
      assert.equal(app.process().pid, pid)
      assert.equal(await w.evaluate(() => performance.timeOrigin), stamp)
      assert.equal(after.session, before.session)
      assert.ok(after.playing && after.time > before.time)
      console.log('PASS uninterrupted audio while editing and rebuilding all three entries')
      const next = app.waitForEvent('window', { timeout: 10000 })
      await w.evaluate(() => window.light.send({ type: 'mini' }))
      const mini = await next
      await mini.waitForSelector('.mini')
      assert.equal(fileURLToPath(mini.url()), join(out, 'renderer/index.html'))
      assert.equal(await mini.evaluate(async () => (await window.light.initial()).session), before.session)
      console.log('PASS delayed window still uses the original HTML, renderer and preload')
      return dir
    } finally {
      await session.close()
    }
  })
  // 在首次异步挂起时模拟按下停止。即使还没有 Electron 进程，也能判断哪一个快照由当前启动器构建。
  const preparing = readdirSync(sessions).map(name => join(sessions, name))
    .filter(dir => dir !== active && dir !== unmarked)
  assert.equal(preparing.length, 1)
  assert.equal(readFileSync(join(preparing[0], '.lightmusic-next.pid'), 'utf8'), String(process.pid))
  const snapshot = await snapshotTask
  assert.equal(snapshot, preparing[0])
  assert.ok(!existsSync(snapshot) && existsSync(profile) && existsSync('out/main/index.js'))
  if (process.platform === 'win32') {
    writeFileSync(join(profile, 'lockfile'), 'stale')
    assert.equal(snapshotProfile(profile), profile)
    assert.equal(readFileSync(join(profile, 'lockfile'), 'utf8'), 'stale')
  }
  console.log('PASS cleanup preserves the profile and ordinary build')
  await withSnapshot(async (other) => {
    checkMap(join(other, 'out/main/index.js.map'), 'src/main/index.ts')
    checkMap(join(other, 'out/preload/index.cjs.map'), 'src/preload/index.ts')
    const assets = join(other, 'out/renderer/assets')
    const map = readdirSync(assets).find(name => name.startsWith('index-') && name.endsWith('.js.map'))
    checkMap(join(assets, map), 'src/renderer/src/index.tsx')
    assert.ok(!readFileSync(join(other, 'out/main/index.js'), 'utf8').endsWith('// second instance'))
  })
  console.log('PASS changed sources invalidate cached builds')
} finally {
  process.chdir(root)
  // 加载构建配置启动的 esbuild 服务仍占用临时工作目录，Windows 上须先释放再删除。
  await stopEsbuild()
  if (dirname(realpathSync(workspace)) === scratch)
    rmSync(workspace, { recursive: true, force: true, maxRetries: 3 })
}
