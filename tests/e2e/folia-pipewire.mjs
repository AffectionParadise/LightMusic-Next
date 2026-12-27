import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// Windows can exercise the Linux panel and its failure states using a
// synthetic state. This test deliberately never starts a device probe.
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-pipewire-ui-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const w = await app.firstWindow()
w.setDefaultTimeout(6500)
try {
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  const win = await app.browserWindow(w)
  await w.locator('main').waitFor()
  await w.getByRole('button', {name:'设置',exact:true}).first().click()
  await w.locator('.pref-grid nav [data-page="engine"]').click()
  await w.locator('.engine-report').first().waitFor()
  const s = await w.evaluate(() => window.light.initial())
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('command')
    const device = {format:'S24_32LE',rate:192000,channels:8,muted:true,volume:0.5}
    let count = 0
    ipcMain.handle('command', (_, c) => {
      if (c.type !== 'pipewireProbe') return '{}'
      if (count++ % 2 === 0) return JSON.stringify({ status:'ambiguous' })
      return JSON.stringify({ status:'ok', stream:device,device,otherInputs:3,filters:1,clock:48000 })
    })
  })
  const panel = w.locator('.engine-checks').filter({ hasText: 'PipeWire' })
  const push = (language, playing) => win.evaluate((win, args) => {
    const { s, language, playing } = args
    win.webContents.send('state', { ...s, playing, windowing: { ...s.windowing, platform:'linux' },
      prefs: { ...s.prefs, languageSystem:false,language,reduce:true,appearanceMode:language==='en'?'light':'dark' } })
  }, {s,language,playing})
  for (const [zoom,language] of [[1,'zh'],[1.25,'en'],[1.5,'zh'],[1.75,'en'],[2,'en']]) {
    await win.evaluate((win, zoom) => {
      win.setContentSize(690,490)
      win.webContents.setZoomFactor(zoom)
    },zoom)
    await push(language,false)
    await panel.locator('button:disabled').waitFor()
    await push(language,true)
    const check = panel.getByRole('button',{name: language === 'en' ? 'Check route' : '检查链路'})
    await check.click()
    await panel.getByText(/Multiple possible|多条候选/).waitFor()
    await check.press('Enter')
    await panel.getByText(/192000 Hz/).waitFor()
    assert.deepEqual(await panel.evaluate(el => [el, ...el.querySelectorAll('button,p,.engine-head')]
      .filter(row => row.scrollWidth > row.clientWidth + 1).map(row => row.className || row.tagName)), [], language+' '+zoom)
    await push(language,false)
    await panel.getByText(/192000 Hz/).waitFor({state:'detached'})
    console.log('PASS simulated Linux panel, paused, ambiguous, retry and reset',language,zoom)
  }
  assert.deepEqual(errors,[])
} finally {
  await app.close()
}
