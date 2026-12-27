import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

using root = mkdtempDisposableSync(join(tmpdir(), 'lm-journals-'))
const logs = join(root.path, 'logs', 'runtime')
const env = { ...process.env, LIGHTMUSIC_PROFILE: root.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  await w.locator('main').waitFor()
  assert.equal(await app.evaluate(({ app }) => app.isPackaged), false)
  await w.evaluate(() => window.light.send({ type: 'settings', patch: {
    languageSystem: false, language: 'zh', runtimeLogEnabled: false
  } }))
  assert.equal(await w.evaluate(async () => (await window.light.initial()).prefs.runtimeLogEnabled), false)
  const updates = join(logs, 'updates')
  mkdirSync(updates, { recursive: true })
  const before = ' '.repeat(256 * 1024)
  writeFileSync(join(updates, 'current.jsonl'), before)
  await w.evaluate(() => window.light.send({ type: 'updates' }))
  assert.equal(readFileSync(join(updates, 'previous.jsonl'), 'utf8'), before)
  const events = readFileSync(join(updates, 'current.jsonl'), 'utf8').trim().split('\n').map(s => JSON.parse(s))
  assert.deepEqual(events.map(e => [e.step, e.event]), [['manual','start'],['manual','info']])
  for (const entry of events) assert.deepEqual(Object.keys(entry).sort(), ['event','step','time'])
  console.log('PASS development build manual check, update log rotation and field allowlist')

  // A separate, inert, in-memory guest. Never crash a player, an existing
  // browser, the app under test, or any shared renderer.
  const reason = await app.evaluate(async ({ BrowserWindow, webContents }) => {
    const guest = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, partition: 'lm-report-fixture', nodeIntegration: false }
    })
    try {
      await guest.loadURL('about:blank')
      const page = guest.webContents
      const pid = page.getOSProcessId()
      if (!pid || webContents.getAllWebContents().some(other => other !== page && other.getOSProcessId() === pid))
        throw new Error('Fixture did not receive its own process')
      const gone = new Promise(resolve => page.once('render-process-gone', (_, info) => resolve(info.reason)))
      page.forcefullyCrashRenderer()
      return await gone
    } finally {
      guest.destroy()
    }
  })
  assert.equal(reason, 'crashed')
  const folder = join(logs, 'incidents')
  const reports = readdirSync(folder).filter(name => name.startsWith('incident-'))
  assert.equal(reports.length, 1)
  const record = JSON.parse(readFileSync(join(folder, reports[0]), 'utf8'))
  assert.equal(record.kind, 'renderer')
  assert.equal(record.reason, reason)
  assert.deepEqual(Object.keys(record).sort(), ['arch','electron','exitCode','kind','platform','reason','time'])
  assert.ok(await w.evaluate(async () => !!(await window.light.initial()).prefs))
  console.log('PASS isolated blank renderer crash, bounded incident schema and main window still responding')
} finally {
  await app.close()
}

const next = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await next.firstWindow()
  w.setDefaultTimeout(8000)
  await w.locator('main').waitFor()
  const snap = await w.evaluate(() => window.light.recording('runtime','read',0))
  assert.equal(snap.incidents, 1)
  await w.getByRole('button',{name:'设置',exact:true}).first().click()
  await w.locator('.pref-grid nav [data-page="developer"]').click()
  const runtime = w.locator('.pref-page [data-recording="runtime"]')
  await runtime.getByText(/启动或上次异常时的报告数.*1/).waitFor()
  assert.equal(await w.evaluate(async () => (await window.light.initial()).prefs.runtimeLogEnabled), false)
  assert.ok(readFileSync(join(logs,'updates','current.jsonl'),'utf8').includes('"manual"'))
  assert.ok(readFileSync(join(logs,'updates','previous.jsonl'),'utf8').length === 256 * 1024)
  console.log('PASS restart, diagnostics count in Developer and two update journals with runtime log disabled')
} finally {
  await next.close()
}
