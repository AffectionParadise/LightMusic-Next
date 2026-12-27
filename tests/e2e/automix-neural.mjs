import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const profile = mkdtempSync(join(tmpdir(), 'lightmusic-neural-settings-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  const executablePath = process.env.LIGHTMUSIC_TEST_EXE
  app = await electron.launch({ executablePath, args: [...(executablePath ? [] : [resolve('.')]), '--mute-audio'], env })
  const page = await app.firstWindow()
  page.setDefaultTimeout(9000)
  await page.waitForSelector('main')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const set = (patch) => page.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const state = () => page.evaluate(() => window.light.initial())
  // Read resolved IPC snapshots. A promise from the isolated preload world
  // is not itself evidence that an asynchronous install has finished.
  const waitForState = async (accept) => {
    const deadline = Date.now() + 9000
    while (Date.now() < deadline) {
      if (accept(await state())) return
      await page.waitForTimeout(65)
    }
    assert.fail('Timed out waiting for model state')
  }
  await set({ language: 'zh', transition: 'automix', mixStems: false, mixNeural: true, reduce: true })
  await page.getByRole('button', { name: '设置', exact: true }).first().click()
  const tab = page.locator('.pref-grid nav [data-page="playback"]')
  await tab.click()
  const body = page.locator('.pref-page')
  const stems = body.locator('[data-pref="mixStems"] input')
  const neural = body.locator('[data-pref="mixNeural"] input')
  const roll = body.locator('[data-pref="mixRoll"] input[type="range"]')
  await stems.waitFor()
  assert.equal(await roll.count(), 0)
  assert.equal((await state()).prefs.mixRoll, 0)
  assert.equal(await neural.count(), 0)
  await stems.click()
  await neural.waitFor()
  await roll.press('End')
  await waitForState(s => s.prefs.mixRoll === 100)
  await roll.press('Home')
  await waitForState(s => s.prefs.mixRoll === 0)
  const automatic = body.locator('[data-pref="mixNeuralAuto"] input')
  await automatic.waitFor()
  assert.equal(await automatic.isChecked(), false)
  await body.getByRole('button', { name: '校验或获取 HTDemucs' }).waitFor()
  const native = process.argv.includes('--mnn')
  if (native) {
    await body.getByRole('button', { name: '校验或获取 Beat This! · MNN', exact: true }).waitFor()
    assert.equal((await state()).mixFiles[5], 0)
  }
  assert.equal(await neural.isChecked(), true)
  await neural.click()
  await waitForState((s) => !s.prefs.mixNeural)
  await neural.click()
  await waitForState((s) => s.prefs.mixNeural)
  await body.getByRole('button', { name: '导入 HTDemucs' }).waitFor()
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  await set({ language: 'en' })
  await tab.click()
  const load = body.getByRole('button', { name: 'Import HTDemucs' })
  await load.waitFor()
  await roll.waitFor()
  assert.ok(await roll.evaluate(el => el.getBoundingClientRect().width > 40))
  assert.ok(await body.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
  async function select(file) {
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, file)
    await load.click()
  }
  const invalid = join(profile, 'bad.bin')
  writeFileSync(invalid, 'invalid model')
  await select(invalid)
  await waitForState((s) => s.mixInstall?.state === 'invalid')
  assert.equal((await state()).mixFiles[4], 0)
  const dir = process.env.LIGHTMUSIC_TEST_MIX_DIR
  if (dir) {
    if (native) {
      const verify = body.getByRole('button', { name: 'Verify or get Beat This! · MNN', exact: true })
      await verify.waitFor()
      await app.evaluate(({ dialog }, paths) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths })
      }, ['beat_this-wgsl.bin', 'mel-filterbank.bin'].map(file => join(dir, file)))
      await body.getByRole('button', { name: 'Import files', exact: true }).click()
      await waitForState(s => s.mixFiles[5] === 41102271 && s.mixFiles[3] === 262656)
      assert.equal((await state()).mixFiles[0], 0)
      await verify.click()
      await waitForState(s => s.mixInstall?.state === 'done' && s.mixInstall.file === 'mel-filterbank.bin')
      await body.getByRole('button', { name: 'Remove Beat This! · MNN', exact: true }).click()
      const dialog = page.locator('dialog.decision[open]')
      await dialog.getByText('Beat This! · MNN + mel-filterbank.bin', { exact: true }).waitFor()
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      assert.equal((await state()).mixFiles[5], 41102271)
      assert.ok(await body.evaluate(e => e.scrollWidth <= e.clientWidth + 1))
    }
    const name = 'htdemucs-wgsl.bin'
    await select(join(dir, name))
    const remove = body.getByRole('button', { name: 'Remove HTDemucs' })
    await remove.waitFor()
    assert.equal((await state()).mixFiles[4], 91838176)
    const path = join(profile, 'AutoMix', name)
    assert.equal(statSync(path).size, 91838176)
    await automatic.click()
    await waitForState((s) => s.prefs.mixNeuralAuto)
    await body.getByRole('button', { name: 'Verify or get HTDemucs' }).click()
    await waitForState((s) => s.mixInstall?.state === 'done')
    assert.equal((await state()).mixFiles[4], 91838176)
    await app.evaluate(({ shell }) => {
      shell.trashItem = async (file) => {
        globalThis.trashed = file
      }
    })
    await remove.click()
    const prompt = page.locator('dialog.decision[open]')
    await prompt.getByText('HTDemucs', { exact: true }).waitFor()
    await page.keyboard.press('Escape')
    await prompt.waitFor({ state: 'hidden' })
    assert.equal(await app.evaluate(() => globalThis.trashed), undefined)
    await remove.click()
    await prompt.locator('[data-answer="confirm"]').click()
    for (let i = 0; i < 25 && !(await app.evaluate(() => globalThis.trashed)); i++)
      await page.waitForTimeout(100)
    assert.equal(await app.evaluate(() => globalThis.trashed), path)
    await waitForState((s) => !s.prefs.mixNeuralAuto)
  }
  assert.deepEqual(errors, [])
  console.log('Neural settings, narrow window, languages and model validation passed', !!dir)
} finally {
  try {
    await app?.close()
  } finally {
    rmSync(profile, { force: true, recursive: true, maxRetries: 5 })
  }
}
