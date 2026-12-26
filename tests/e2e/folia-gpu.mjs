import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { appendFileSync, mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { graphics, backends } from '../helpers/folia-gpu.mjs'

// Instrument only newly mounted preview documents. A working context on the
// main page alone doesn't prove that a nested effect submitted any draws.
function monitor() {
  const log = window.__foliaDraws = { gl1: 0, gl2: 0, lost: 0, canvas: false, renderers: [] }
  const seen = new WeakSet()
  for (const [api, key] of [[WebGLRenderingContext, 'gl1'], [WebGL2RenderingContext, 'gl2']]) {
    for (const op of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const draw = api.prototype[op]
      if (!draw) continue
      api.prototype[op] = function (...args) {
        if (!seen.has(this)) {
          seen.add(this)
          const ext = this.getExtension('WEBGL_debug_renderer_info')
          log.renderers.push(ext && this.getParameter(ext.UNMASKED_RENDERER_WEBGL))
          this.canvas.addEventListener('webglcontextlost', () => log.lost++)
        }
        log[key]++
        return draw.apply(this, args)
      }
    }
  }
  for (const api of [HTMLCanvasElement, OffscreenCanvas]) {
    const get = api.prototype.getContext
    api.prototype.getContext = function (...args) {
      const context = get.apply(this, args)
      if (context && args[0] === '2d') log.canvas = true
      return context
    }
  }
}

async function readFrame(win, clip, save) {
  return win.evaluate(async (main, { clip, save }) => {
    const scale = main.webContents.getZoomFactor()
    const rect = Object.fromEntries(Object.entries(clip).map(([k, v]) => [k, Math.round(v * scale)]))
    const image = await main.webContents.capturePage(rect, { stayHidden: true })
    if (image.isEmpty()) throw new Error('empty capture')
    const resized = image.resize({ width: 160, height: 96, quality: 'good' })
    return {
      bytes: resized.toBitmap({ scaleFactor: 1 }).toString('base64'),
      png: save ? image.resize({ width: 480 }).toPNG().toString('base64') : ''
    }
  }, { clip, save })
}

function changed(a, b) {
  assert.equal(b.length, a.length)
  let pixels = 0
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i]-b[i]) + Math.abs(a[i+1]-b[i+1]) + Math.abs(a[i+2]-b[i+2]) >= 24) pixels++
  }
  return pixels
}

const backend = process.env.FOLIA_BACKEND || 'default'
assert.ok(Object.hasOwn(backends, backend))
const output = resolve('.scratch/runs/folia-gpu', backend)
mkdirSync(output, { recursive: true })
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-gpu-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false, hotSearch: false, suggest: false, onlineLyrics: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: process.env.CI ? 'visible' : 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', ...backends[backend]], env, timeout: 45000 })
const results = []
try {
  const page = await app.firstWindow()
  const win = await app.browserWindow(page)
  page.setDefaultTimeout(12000)
  await page.waitForSelector('main')
  const device = await graphics(app, page)
  console.log('Device', JSON.stringify(device))
  if (process.env.FOLIA_ARCH) assert.equal(device.arch, process.env.FOLIA_ARCH)
  assert.ok(device.pixels, 'WebGL2 pixel readback failed')
  if (process.argv.includes('--hardware')) assert.ok(device.hardware, 'hardware rendering unavailable')
  await app.evaluate(({ app }) => {
    globalThis.gpuExits = []
    app.on('child-process-gone', (_, info) => {
      if (info.type === 'GPU') globalThis.gpuExits.push(info.reason)
    })
  })
  await page.context().addInitScript(monitor)
  const errors = new Set()
  page.on('pageerror', err => { console.log('Exception', err.message.slice(0, 160)); errors.add(err.name) })
  page.on('console', msg => {
    const issue = msg.text().match(/shader error|failed to (compile|link)|webgl.*(failed|context lost|invalid_operation)|requires WebGL|runtime initialization failed|stage renderer failed/i)
    if (issue) {
      console.log('Graphics', msg.text().slice(0, 180))
      errors.add(issue[0].slice(0, 50))
    }
  })
  const click = name => page.getByRole('button', { name, exact: true }).first().click()
  await page.waitForTimeout(650)
  await page.keyboard.press('Escape')
  await click('歌词选项')
  await page.getByRole('menuitem', { name: '歌词样式' }).click()
  await page.waitForSelector('[data-edit]')
  const ids = await page.locator('[data-edit]').evaluateAll(entries => entries.map(el => el.dataset.edit))
  assert.equal(ids.length, 57)
  assert.equal(new Set(ids).size, 57)
  const screen = page.locator('.fx-screen')
  for (const id of ids) {
    const entry = page.locator('[data-edit="' + id + '"]')
    await entry.click()
    const item = { id, change: 0, gl1: 0, gl2: 0, lost: 0 }
    try {
      const handle = await screen.locator('iframe[data-stage-state=ready]').elementHandle()
      const host = await handle.contentFrame()
      await host.waitForFunction(mode => document.getElementById('stage')?.dataset.mode === mode, id)
      await page.mouse.move(1, 1)
      await page.waitForTimeout(800)
      const clip = await screen.boundingBox()
      // Exclude rounded corners and the sample playback controls.
      clip.x += 12
      clip.y += 12
      clip.width -= 24
      clip.height -= 24
      let last
      for (const delay of [0, 570, 830, 1300, 1450, 1600]) {
        await page.waitForTimeout(delay)
        const frame = await readFrame(win, clip, delay === 830)
        if (frame.png) writeFileSync(join(output, id.replaceAll(':', '-') + '.png'), Buffer.from(frame.png, 'base64'))
        const bytes = Buffer.from(frame.bytes, 'base64')
        if (last) item.change = Math.max(item.change, changed(last, bytes))
        last = bytes
        if (delay >= 830 && item.change >= 20) break
      }
      for (const frame of [host, ...host.childFrames()]) {
        const stats = await frame.evaluate(() => window.__foliaDraws)
        assert.ok(stats, 'unobserved document')
        item.gl1 += stats.gl1
        item.gl2 += stats.gl2
        item.lost += stats.lost
        if (stats.canvas) item.canvas = true
        if (stats.renderers.some(r => r !== device.renderer)) errors.add('different renderer')
      }
      item.api = item.gl2 ? 'GL2' : item.gl1 ? 'GL1' : item.canvas ? '2D' : 'DOM'
      if (item.lost) errors.add('context lost')
      if (item.change < 20) errors.add('static')
    } catch (err) {
      console.log('Failure', id, err.message.slice(0, 150))
      errors.add(err.name)
    }
    item.errors = [...errors]
    errors.clear()
    results.push(item)
    console.log(JSON.stringify(item))
    await click('返回歌词样式')
    await entry.waitFor()
  }
  const exits = await app.evaluate(() => globalThis.gpuExits)
  const failed = results.filter(item => item.errors.length)
  const counts = ['GL2', 'GL1', '2D', 'DOM'].map(api => api + '=' + results.filter(r => r.api === api).length)
  const summary = [device.arch, device.renderer, 'hardware=' + device.hardware, ...counts,
    'pass=' + (ids.length - failed.length) + '/' + ids.length, 'GPU exits=' + exits.length,
    ...failed.map(r => r.id + '/' + r.errors.join('+'))].join(' ')
  writeFileSync(join(output, 'report.json'), JSON.stringify({ device, exits, results }, null, 2))
  console.log('::' + (failed.length || exits.length ? 'error' : device.hardware ? 'notice' : 'warning') + ' title=Folia::' + summary)
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, [
    '## Folia · ' + backend, summary, '', '|Mode|API|GL2 draws|GL1 draws|Changed pixels|Errors|',
    '|---|---|---:|---:|---:|---|',
    ...results.map(r => '|'+[r.id,r.api,r.gl2,r.gl1,r.change,r.errors.join(', ')].join('|')+'|'), ''
  ].join('\n'))
  assert.equal(exits.length, 0)
  assert.equal(failed.length, 0)
  assert.ok(results.some(item => item.gl2 > 0), 'no WebGL2 draws observed')
} finally {
  await app.close()
}
