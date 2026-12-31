import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-qq-preferences-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
const w = await app.firstWindow()
w.setDefaultTimeout(6500)
const errors = []
w.on('pageerror', e => errors.push(e.message))
try {
  await w.locator('main').waitFor()
  const win = await app.browserWindow(w)
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('source-account')
    const accounts = [{ source: 'QQ', phase: 'active', revision: 1, name: 'Guest', checked: Date.now(),
      feeds: ['daily', 'radar', 'fm'] }]
    const profiles = ['10008', '10009', '10010', '10003', '10004', '10011', '10005', '10006', '10007', '10012', '987']
      .map((key, i) => ({ key, name: 'LongName'.repeat(12), score: i < 2 ? 50 : 29 }))
    globalThis.drafts = []
    globalThis.preferenceMode = 'ok'
    ipcMain.handle('source-account', async (_, q) => {
      if (q.op === 'feed') return { accounts, page: {
        items: [{ key: 'one', title: 'Fixture ' + q.feed, kind: 'song', subtitle: 'Demo', duration: 120 }],
        more: false, variants: q.feed === 'fm' ? [{ id: '333', name: 'Pool' }] : undefined
      } }
      if (q.op !== 'musicPreferences') return { accounts }
      if (q.changes) globalThis.drafts.push(q.changes)
      await new Promise(resolve => setTimeout(resolve, 90))
      const mode = globalThis.preferenceMode
      if (mode === 'network' || mode === 'uncertain') return { accounts, error: mode }
      for (const row of q.changes ?? []) profiles.find(p => p.key === row.key).score = row.score
      return { accounts, preferences: { profiles, writable: mode !== 'readonly' } }
    })
  })
  const panel = w.locator('.account-content')
  const open = panel.locator('.qq-preferences-launch')
  const dialog = w.locator('.qq-preferences')
  const mode = m => app.evaluate((_, value) => { globalThis.preferenceMode = value }, m)
  const drafts = () => app.evaluate(() => globalThis.drafts)
  const close = async () => {
    await w.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    assert.ok(await open.evaluate(el => el === document.activeElement), 'return focus')
  }
  const check = async () => {
    const bad = await dialog.evaluate(el => {
      const r = el.getBoundingClientRect()
      const invalid = r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1
      if (invalid) return [r.toJSON(), innerWidth, innerHeight]
      const scroll = el.querySelector('.body')
      if (scroll.clientHeight < 40) return ['no body room', scroll.clientHeight]
      const frames = [el, ...el.querySelectorAll('.body,.slider-row,.qq-preference-footer,.segments,.row,button')]
      return frames.filter(f => f.scrollWidth > f.clientWidth + 1 ||
        (f !== el.querySelector('.body') && f.scrollHeight > f.clientHeight + 1))
        .map(f => [f.className, f.clientWidth, f.scrollWidth, f.clientHeight, f.scrollHeight])
    })
    assert.deepEqual(bad, [])
  }
  for (const [zoom, en, route] of [[1, false, 'daily'], [1.25, true, 'fm'], [1.5, false, 'radar'],
    [1.75, true, 'daily'], [2, true, 'radar']]) {
    const t = (zh, english) => en ? english : zh
    await win.evaluate(win => { win.webContents.setZoomFactor(1); win.setContentSize(1366, 768) })
    await w.evaluate(en => window.light.send({ type: 'settings', patch: { languageSystem: false,
      language: en ? 'en' : 'zh', reduce: en, appearanceMode: en ? 'light' : 'dark' } }), en)
    await w.reload()
    await w.locator('.account-nav[data-source=QQ]').first().click()
    const name = { daily: t('每日 30 首', 'Daily 30'), radar: t('私人 FM', 'Personal radio'),
      fm: t('猜你喜欢', 'For you radio') }[route]
    await panel.getByRole('button', { name, exact: true }).first().click()
    await panel.getByText('Fixture ' + route, { exact: true }).waitFor()
    await win.evaluate((win, zoom) => {
      if (zoom > 1) win.setContentSize(690, 490)
      win.webContents.setZoomFactor(zoom)
    }, zoom)
    await open.click()
    assert.ok(await open.evaluate(el => [el, el.closest('.account-actions')].every(
      box => box.scrollWidth <= box.clientWidth + 1 && box.scrollHeight <= box.clientHeight + 1)), 'visible toolbar')
    const slider = dialog.getByRole('slider').first()
    await slider.waitFor()
    assert.match(await dialog.locator('.body p').innerText(), en ? /46 to 54.*confirmed save/ : /46–54.*确认保存/)
    await check()
    const head = dialog.locator('.segments').first()
    const save = dialog.getByRole('button', { name: t('保存', 'Save'), exact: true })
    const reset = dialog.getByRole('button', { name: t('恢复默认', 'Reset') })
    assert.ok(await save.isDisabled())
    if (process.env.LIGHTMUSIC_PREFERENCE_FRAMES) {
      mkdirSync('.scratch/runs/qq-preferences', { recursive: true })
      const bytes = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
      writeFileSync('.scratch/runs/qq-preferences/' + zoom + '.png', Buffer.from(bytes, 'base64'))
    }
    if (zoom === 1) {
      await head.locator('[aria-pressed=true]').press('ArrowRight')
      await slider.press('End')
      await save.click()
      await w.getByRole('button', { name: '取消', exact: true }).last().click()
      assert.deepEqual(await drafts(), [])
      await save.click()
      await w.getByRole('button', { name: '确认保存', exact: true }).click()
      await dialog.getByText('已保存并核对云端偏好。').waitFor()
      assert.deepEqual(await drafts(), [[{ key: '10008', from: 50, score: 75 }, { key: '10010', from: 29, score: 99 }]])
      await reset.click()
      await mode('uncertain')
      await save.click()
      await w.getByRole('button', { name: '确认保存', exact: true }).click()
      await dialog.getByText(/未自动重试/).waitFor()
      await check()
      assert.equal((await drafts()).length, 2)
      assert.equal((await drafts())[1].length, 10)
      assert.ok((await drafts())[1].every(row => row.score === 50))
      await mode('ok')
      await dialog.getByRole('button', { name: '重新读取' }).click()
      await dialog.locator('input[type=range]:enabled').first().waitFor()
      assert.equal(await slider.inputValue(), '99')
    } else {
      await reset.click()
      await slider.press('ArrowRight')
      await reset.focus()
      assert.equal(await slider.inputValue(), '50')
      await head.locator('[aria-pressed=true]').press('Home')
      assert.ok(await save.isEnabled())
    }
    await close()
    await mode('network')
    await open.press('Enter')
    const reload = dialog.getByRole('button', { name: t('重新读取', 'Reload') })
    await reload.waitFor()
    await check()
    await mode('readonly')
    await reload.click()
    await slider.waitFor()
    assert.ok(await slider.isDisabled() && await reset.isDisabled() && await save.isDisabled())
    await check()
    await close()
    await mode('ok')
    console.log('PASS', route, en ? 'en' : 'zh', zoom, await w.evaluate(() => [innerWidth, innerHeight]))
  }
  assert.equal((await drafts()).length, 2)
  assert.deepEqual(errors, [])
} catch (e) {
  console.log(await w.evaluate(() => [innerWidth, innerHeight, document.activeElement?.className]))
  console.log(await w.locator('.account-content, .qq-preferences, [role=dialog]').evaluateAll(els =>
    els.map(el => [el.className, el.innerText.slice(0, 200)])))
  throw e
} finally {
  await app.close()
}
