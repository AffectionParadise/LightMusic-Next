import { _electron as electron } from 'playwright'
import stageCatalog from '../../src/shared/catalog.json' with { type: 'json' }
import { resolve, join } from 'node:path'
import { appendFileSync, mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { graphics, monitor, readFrame, changed } from '../helpers/folia-gpu.mjs'
import { verifyMachine } from '../helpers/folia-machine.mjs'
import { needsWebGL2 } from '../../src/folia/graphics.ts'

// The remaining styles use canvas, DOM or both. A moving timecode or a
// built-in text fallback cannot stand in for a WebGL2 renderer.
const expectedGL = new Set([
  ...needsWebGL2,
  'tune', 'sonnet', 'tempera', 'lumiere', 'hanabi', 'machi', 'nebbia', 'metaphor', 'pendolo',
  'mod:lizi-510-blockwall:stage', 'mod:lizi-542-thunderhead:stage',
  'mod:lizi-629-motionpath:stage', 'mod:lizi-631-startrack:stage',
  'mod:visualizer-prompt:prompt', 'mod:wenflash:wenflash', 'mod:huajian:stage'
])
const simulate = process.argv.includes('--no-webgl')
const flags = simulate ? ['--disable-gpu', '--disable-software-rasterizer'] : []
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-gpu-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false, hotSearch: false, suggest: false, onlineLyrics: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: process.env.CI || process.platform === 'darwin' ? 'visible' : 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', ...flags], env, timeout: 45000 })
const results = []
try {
  const page = await app.firstWindow()
  const win = await app.browserWindow(page)
  page.setDefaultTimeout(12000)
  await page.waitForSelector('main')
  const device = await graphics(app, page)
  verifyMachine(device)
  if (process.env.FOLIA_ARCH) assert.equal(device.arch, process.env.FOLIA_ARCH)
  const fallback = !device.pixels
  const backend = fallback ? 'fallback' : device.hardware ? 'hardware' : 'software'
  const output = resolve('.scratch/runs/folia-gpu', backend)
  mkdirSync(output, { recursive: true })
  writeFileSync(join(output, 'device.json'), JSON.stringify(device, null, 2))
  console.log('::notice title=WebGL2::' + JSON.stringify(device))
  if (simulate) assert.ok(fallback, 'WebGL2 must be unavailable')
  if (process.argv.includes('--hardware')) assert.ok(device.hardware, 'hardware rendering unavailable')
  if (fallback && !simulate && !process.argv.includes('--allow-fallback')) throw new Error('WebGL2 unavailable')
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
  // Normal uses native lyrics, so only Folia and Folium should create GPU stages.
  assert.equal(await page.locator('[data-edit="normal"]').count(), 1)
  const ids = await page.locator('[data-edit]:not([data-edit="normal"])').evaluateAll(entries => entries.map(el => el.dataset.edit))
  assert.deepEqual([...ids].sort(), stageCatalog.styles.map(s => s.id).filter(id => id !== 'normal').sort())
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(ids.includes('miro') && ids.includes('still'))
  const screen = page.locator('.fx-screen')
  assert.equal(expectedGL.size, 28)
  for (const id of expectedGL) assert.ok(ids.includes(id), id)
  const cases = fallback ? [...needsWebGL2, 'partita', 'mod:lizi-001-particles:stage'] : ids
  for (const id of cases) {
    const substitute = fallback && needsWebGL2.has(id)
    const entry = page.locator('[data-edit="' + id + '"]')
    await entry.click()
    const item = { id, rendered: substitute ? 'partita' : id, change: 0, gl1: 0, gl2: 0, lost: 0 }
    try {
      const handle = await screen.locator('iframe[data-stage-state=ready]').elementHandle()
      const host = await handle.contentFrame()
      await host.waitForFunction(mode => document.getElementById('stage')?.dataset.mode === mode, item.rendered)
      if (substitute) {
        await page.locator('.fx-sample').getByText('WebGL2 不可用，暂用「云阶」').waitFor()
        await host.waitForFunction(() => document.getElementById('stage').textContent.replace(/\s/g, '').includes('LightMusic'))
      }
      await page.mouse.move(1, 1)
      const mounted = performance.now()
      await page.waitForTimeout(800)
      // Nebbia can animate a placeholder for several seconds while the driver
      // links shaders. Only compare screenshots taken after actual GL draws.
      if (!fallback && expectedGL.has(id)) {
        let drew = false
        do {
          for (const frame of [host, ...host.childFrames()]) {
            if (await frame.evaluate(() => !!window.__foliaDraws?.gl2)) {
              drew = true
              break
            }
          }
          if (!drew) await page.waitForTimeout(100)
        } while (!drew && performance.now() - mounted < 12000)
        item.observedDrawMs = drew ? Math.round(performance.now() - mounted) : null
        if (!drew) errors.add('WebGL2 start timed out')
      }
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
        const stats = await frame.evaluate(() => window.__foliaDraws && {
          ...window.__foliaDraws,
          canvas: !!document.querySelector('canvas')
        })
        assert.ok(stats, 'unobserved document')
        item.gl1 += stats.gl1
        item.gl2 += stats.gl2
        item.lost += stats.lost
        if (stats.failed) errors.add('shader link failure')
        if (stats.canvas) item.canvas = true
        if (stats.renderers.some(r => r !== device.renderer)) errors.add('different renderer')
      }
      item.api = item.gl2 ? 'GL2' : item.gl1 ? 'GL1' : item.canvas ? 'Canvas' : 'DOM'
      if (!fallback && expectedGL.has(id) && !item.gl2) errors.add('missing WebGL2 draws')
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
  const counts = ['GL2', 'GL1', 'Canvas', 'DOM'].map(api => api + '=' + results.filter(r => r.api === api).length)
  const summary = [backend, device.arch, device.renderer, 'hardware=' + device.hardware, ...counts,
    'pass=' + (cases.length - failed.length) + '/' + cases.length, 'GPU exits=' + exits.length,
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
  if (!fallback) assert.equal(results.filter(item => item.gl2).length, expectedGL.size)
} finally {
  await app.close()
}
