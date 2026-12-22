import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

const [source, flag, ...extra] = process.argv.slice(2)
if (!source) {
  console.log(
    'Use QQ or KG with --login for a read-only sign-in check or QS or KG with --cancel to test QR creation and cancellation.'
  )
  process.exit(0)
}
assert.ok(
  !extra.length &&
    ((['QQ', 'KG'].includes(source) && flag === '--login') ||
      (['QS', 'KG'].includes(source) && flag === '--cancel'))
)
const root = realpathSync(tmpdir())
const profile = mkdtempSync(join(root, 'lm-account-read-'))
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: profile,
  LIGHTMUSIC_TEST_WINDOWS: flag === '--login' ? 'visible' : 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const account = (q) => w.evaluate((q) => window.light.sourceAccount(q), q)
  const find = (r) => r.accounts.find((s) => s.source === source)
  let view = find(await account({ op: 'status' }))
  assert.equal(view?.phase, 'guest')
  const act = async (q) => {
    const r = await account(q.op === 'status' ? q : { source, revision: view.revision, ...q })
    view = find(r)
    return r
  }
  const visibleQr = source === 'KG' && flag === '--login'
  const row = w.locator('.source-accounts [data-account="KG"]')
  if (visibleQr) {
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    await w.locator('.pref-side nav button[data-page="sources"]').click()
    await row.getByRole('button', { name: '登录', exact: true }).click()
    await row.locator('.account-qr img').waitFor()
    await row.locator('.account-qr img').scrollIntoViewIfNeeded()
    await app.evaluate(({ BrowserWindow }) => {
      const main = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().includes('/renderer/index.html')
      )
      main?.show()
      main?.focus()
    })
  }
  const result = visibleQr ? await act({ op: 'status' }) : await act({ op: 'login' })
  console.log(source, view.phase, result.error || 'ok')
  assert.equal(view.phase, 'pending')
  if (flag === '--cancel') {
    assert.ok(result.qr?.startsWith('data:image/png;base64,'))
    const state = await act({ op: 'check' })
    console.log('challenge', view.phase, state.error)
    assert.equal(state.error, 'pending')
  } else {
    const started = Date.now()
    let last
    while (view.phase === 'pending' && Date.now() - started < 295000) {
      await w.waitForTimeout(5000)
      const r = visibleQr ? await act({ op: 'status' }) : await act({ op: 'check' })
      if (last !== r.error || view.phase !== 'pending') console.log('check', view.phase, r.error || 'ok')
      last = r.error
      if (r.error === 'limit') break
    }
    assert.equal(view.phase, 'active')
    const read = async (feed, list) => {
      const r = await act({ op: 'feed', feed, page: 1, list })
      console.log(
        feed,
        r.error || 'ok',
        r.page?.items.length,
        'missing',
        r.page?.missing || 0,
        'more',
        r.page?.more
      )
      if (!r.page || r.error) process.exitCode = 1
      return r.page
    }
    for (const feed of view.feeds) {
      if (view.phase !== 'active') break
      const page = await read(feed)
      const list = page?.items.find((i) => i.kind === 'playlist')
      if (list) await read('playlist', list.key)
      await w.waitForTimeout(700)
    }
  }
  const ended = await act({ op: 'disconnect' })
  assert.ok(!ended.error && view.phase === 'guest')
  console.log('disconnected', view.phase)
} catch {
  console.error('Account check incomplete. No account or resource details logged.')
  process.exitCode = 1
} finally {
  if (app) await app.close().catch(() => {})
  if (dirname(realpathSync(profile)) === root && basename(profile).startsWith('lm-account-read-'))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
