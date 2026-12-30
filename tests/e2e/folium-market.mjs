// 在 npm run build 后运行。--all 按实际注册表逐个打开，--dual 同时核对参数预览。也可传模组 ID 或完整舞台 ID。
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempDisposableSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import { _electron as electron } from 'playwright'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }
import { clients, notices } from '../../third-party/folia/visualizers.mjs'
import { PRESETS } from '../../third-party/folia/mods/community/visualizer-motionlab/presets.mjs'
import { changed, graphics, monitor, readFrame } from '../helpers/folia-gpu.mjs'
import { expectedGL } from '../helpers/folia-renderers.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'
import { checkFoliumPair, foliumScene, observeFolium } from '../helpers/folium-observer.mjs'

// 将实际渲染产物与当前工作区的声明比对，含上次构建残留。
const licenses = resolve('out/folia/licenses')
const files = readdirSync(licenses, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name))
assert.deepEqual(files.sort(), [...notices.keys()].map(name => join(licenses, name)).sort())
for (const [name, contents] of notices)
  assert.ok(readFileSync(join(licenses, name)).equals(Buffer.from(contents)), name + ' differs from source')

const args = process.argv.slice(2)
const localAt = args.indexOf('--song')
const local = localAt >= 0 ? args.splice(localAt, 2)[1] : undefined
if (localAt >= 0) assert.ok(local && !local.startsWith('--'), '请在 --song 后提供本地音频路径')
const shots = args.includes('--shots')
const dual = args.includes('--dual')
const variants = args.includes('--presets')
const updated = [
  ...Object.keys(JSON.parse(String(notices.get('folium/lizi-sources.json')))),
  'zichao', 'cinerama', 'room', 'visualizer-kinetic', 'wenflash', 'letterpress', 'visualizer-jump',
  'lyrics-motion-picker', 'lyrics-motion-custom'
]
const selected = variants ? ['visualizer-motionlab'] : args.includes('--all') ? [...clients.keys()]
  : args.includes('--updated') ? updated : args.filter((a) => a !== '--shots' && a !== '--dual')
const ids = selected.length
  ? selected
  : Object.keys(JSON.parse(readFileSync('third-party/folia/mods/market.json', 'utf8')))
const styles = ids.map((id) => {
  const matches = catalog.styles.filter(
    (s) => s.id.startsWith('mod:') && (s.id === id || s.id.split(':')[1] === id)
  )
  assert.equal(matches.length, 1, 'Expected one registered stage for ' + id)
  return matches[0].id
})
assert.ok(styles.length && new Set(styles).size === styles.length, 'Empty or duplicate selection')
const cases = variants
  ? PRESETS.map(({ id: preset }) => ({ mode: styles[0], preset }))
  : styles.map(mode => ({ mode }))
if (variants) assert.equal(new Set(PRESETS.map(p => p.id)).size, 24)

const root = '.scratch/runs/folium-market'
mkdirSync(root, { recursive: true })
const output = mkdtempSync(join(root, 'run-'))
console.log('Results', output)
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folium-market-'))
const id = 'e'.repeat(64)
const path = join(profile.path, id + (local ? extname(local) : '.wav'))
if (local) copyFileSync(local, path)
else writeFileSync(path, guideWave(96))
const { format } = await parseFile(path, { duration: true, skipCovers: true })
const duration = format.duration
assert.ok(duration >= 60, '双向定位需要至少一分钟的本地音频')
const labels = [
  'LightMusic',
  '蓝色小船',
  'Copper sky',
  '秋日回声',
  'Forest path',
  '海面微光',
  'Silver cloud',
  '星空'
]
const lines = Array.from({ length: duration / 4 }, (_, i) => {
  const stamp = new Date(i * 4000).toISOString().slice(14, 19)
  return '[' + stamp + '.00]' + labels[i % labels.length]
})
writeFileSync(join(profile.path, id + '.lrc'), lines.join('\n'))
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: { id, path, title: 'LightMusic', artist: 'Test', format: format.container, duration, qualityChecked: true }
    },
    lists: [{ id: 'local', kind: 'local', title: 'Test', ids: [id] }],
    current: id,
    queue: [{ id, key: id }],
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      hotSearch: false,
      suggest: false,
      output: 'browser',
      followSystemMotion: false,
      followOS: false,
      visualizerFps: 30,
      foliaAutoHide: false,
      mode: 101,
      style: 'normal',
      foliaColor: 'original'
    }
  })
)

const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
// 逐项检查使用浏览器解码时钟与画布。关闭扬声器输出，避免系统音频端点切换打断这批模组。
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
try {
  const page = await app.firstWindow()
  const win = await app.browserWindow(page)
  page.setDefaultTimeout(12000)
  await page.locator('main > header').waitFor()
  if (dual) await page.evaluate(observeFolium)
  const { pixels, hardware, arch } = await graphics(app, page)
  const results = []
  const errors = new Set()
  const report = { arch, pixels, hardware, input: local ? 'local' : 'guide', duration, sampleRate: format.sampleRate, results }
  const save = () => writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2))
  const issue = (message) =>
    errors.add(
      message
        .replace(/\b(?:https?|file):\S+/gi, '[url]')
        .split('\n')[0]
        .slice(0, 160)
    )
  page.on('pageerror', (e) => issue(e.name + ' ' + e.message))
  page.on('crash', () => issue('renderer crashed'))
  page.on('console', (m) => {
    if (
      m.type() === 'error' ||
      /shader error|failed to (compile|link)|stage recreated|stage renderer failed|runtime initialization failed/i.test(
        m.text()
      )
    )
      issue(m.text())
  })
  await page.context().route(/^https?:/i, async (route) => {
    issue('external request ' + new URL(route.request().url()).hostname)
    await route.abort()
  })
  await page.context().addInitScript(monitor)
  await page.context().addInitScript(() => {
    window.addEventListener('securitypolicyviolation', (event) =>
      console.error('CSP ' + event.effectiveDirective)
    )
    // 观察真实播放器通道的接收端，不提供测试时钟包。
    window.addEventListener('message', (event) => {
      if (event.source !== parent || event.data !== 'lightmusic-stage') return
      event.ports[0].addEventListener('message', ({ data }) => {
        if (data.config?.lines) window.marketLines = data.config.lines.map((l) => l.fullText)
        if (data.bins && !data.paused && !data.buffering) window.marketTime = data.time
      })
    })
  })
  const send = (cmd) => page.evaluate((command) => window.light.send(command), cmd)
  const style = (style) => send({ type: 'settings', patch: { style } })
  await send({ type: 'play', ids: [id] })
  await page.waitForFunction(() => +document.querySelector('#audio-system')?.dataset.clock > 0.3)
  await page.getByRole('button', { name: /^(打开播放页|Now playing)$/ }).click()
  await page.mouse.move(1, 1)
  const session = await page.evaluate(async () => (await window.light.initial()).session)
  const iframe = page.locator('main > iframe.folia')
  for (const { mode, preset } of cases) {
    const result = { mode, preset, times: [], changed: 0, gl1: 0, gl2: 0 }
    const seek = (time) => send({ type: 'seek', session, time })
    try {
      // 每个模组从新文档启动，避免前一画布误使断言通过。
      if (dual) await page.evaluate(() => window.foliumTrace.reset())
      await seek(1)
      if (preset) await send({ type: 'effectProfile', mode, payload: JSON.stringify({ params: { preset } }) })
      await style(mode)
      await page.waitForFunction(() => {
        const data = document.querySelector('main > iframe.folia')?.dataset
        return data?.stageState === 'ready' && data.content === 'timed'
      })
      const host = await (await iframe.elementHandle()).contentFrame()
      await host.locator('#stage[data-mode="' + mode + '"]').waitFor({ state: 'attached' })
      const rendered = () => host.locator('#stage').getAttribute('data-mode')
      assert.equal(await rendered(), mode, 'Unexpected stage fallback')
      await host.waitForFunction((text) => window.marketLines?.includes(text), labels[1])
      if (preset) await host.locator('[data-motion-preset="' + preset + '"] .yura-kinetic').waitFor()
      if (mode === 'mod:huayu:huayu') {
        const composer = host.locator('input.huayu-input')
        await composer.waitFor({ state: 'attached' })
        assert.equal(await composer.evaluate(el => getComputedStyle(el).appearance), 'none')
        const composing = await composer.evaluate(el => {
          el.value = '输入法测试'
          el.dispatchEvent(new Event('input', { bubbles: true }))
          const enter = isComposing => el.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'Enter', bubbles: true, cancelable: true, isComposing
          }))
          const accepted = enter(true)
          const value = el.value
          el.value = ''
          el.dispatchEvent(new Event('input', { bubbles: true }))
          return { accepted, value }
        })
        assert.deepEqual(composing, { accepted: true, value: '输入法测试' })
      }
      // 舞台注册可能早于着色器链接或 srcdoc 首绘。
      const child = await foliumScene(host, mode)
      await child.waitForLoadState('load')
      if (expectedGL.has(mode)) await child.waitForFunction(() => window.__foliaDraws?.gl2 > 0)
      if (mode === 'mod:lizi-701-daw-lens:stage') await child.waitForFunction(() => window.__foliaDraws?.gl1 > 0)
      // 裁去标题、通知倒计时、播放控件和移动的阴影。
      const bounds = await iframe.boundingBox()
      const clip = {
        x: bounds.x + 24,
        y: bounds.y + 186,
        width: bounds.width - 48,
        height: bounds.height - 310
      }
      assert.ok(clip.width > 0 && clip.height > 0)
      const paper = mode === 'mod:lizi-628-paperflash:stage'
      const capture = async (target) => {
        const framesBeforeSeek = paper && await child.evaluate(() => window.__stage().frames)
        await seek(target)
        await host.waitForFunction((t) => window.marketTime >= t - 0.1 && window.marketTime < t + 2, target)
        // Paper Flash 首张仍在合成时宿主时钟可能已更新，还须验证子页面绘出目标行。
        if (paper) await child.waitForFunction(({ index, frames }) => {
          const state = window.__stage()
          return state.err || (state.idx === index && state.frames > frames)
        }, { index: target / 4, frames: framesBeforeSeek })
        await page.waitForTimeout(900)
        const time = await host.evaluate(() => window.marketTime)
        assert.ok(
          time > target + 0.3 && time < target + 4,
          'Playback clock after seek ' + target + ' was ' + time
        )
        result.times.push(+time.toFixed(2))
        assert.equal(await rendered(), mode)
        if (/^mod:lizi-(564|568|618|628|660|663|664)-/.test(mode)) {
          const current = await child.evaluate(() => window.__stage())
          assert.ok(!current.err && current.frames > 0, current.err || 'No frame')
          assert.equal(current.idx, target / 4, 'Scene is showing a stale line')
          if (current.text) assert.equal(current.text, labels[target / 4])
        }
        const frame = await readFrame(win, clip, false)
        if (shots)
          writeFileSync(
            join(output, (preset || mode.replaceAll(':', '-')) + '-' + target + '.png'),
            Buffer.from((await readFrame(win, bounds, true)).png, 'base64')
          )
        return Buffer.from(frame.bytes, 'base64')
      }
      const before = await capture(24)
      const after = await capture(4)
      result.changed = changed(before, after)
      const frames = [host]
      for (const frame of frames) {
        frames.push(...frame.childFrames())
        const stats = await frame.evaluate(() => window.__foliaDraws)
        assert.ok(stats, 'Missing monitoring in stage document')
        result.gl1 += stats.gl1
        result.gl2 += stats.gl2
        if (stats.failed || stats.lost) issue('Shader link failure or lost WebGL context')
      }
      result.documents = frames.length
      assert.ok(result.changed >= 20, 'No visible change between lyric lines')
      if (dual) result.pair = await checkFoliumPair(page, win, mode, session, expectedGL.has(mode), preset)
    } catch (e) {
      issue(e.message)
      result.state = await page.evaluate(() => ({
        stage: { ...document.querySelector('iframe.folia')?.dataset },
        audio: document.querySelector('#audio-system')?.dataset.clock
      }))
    } finally {
      await style('normal')
      await iframe.waitFor({ state: 'detached' })
      result.errors = [...errors]
      errors.clear()
      results.push(result)
      save()
      console.log(result.errors.length ? 'FAIL' : 'PASS', JSON.stringify(result))
    }
  }
  const failed = results.filter((r) => r.errors.length)
  console.log('Folium', results.length - failed.length, '/', cases.length)
  assert.deepEqual(
    failed.map((r) => r.preset || r.mode),
    []
  )
} finally {
  await app.close()
}
