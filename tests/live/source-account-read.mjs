import { showAccountQr } from './account-qr.mjs'
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

const [source, flag, ...extra] = process.argv.slice(2)
if (!source) {
  console.log(
    'Use NC, QQ, KG or QS with --login for a read-only sign-in check or --cancel to test QR creation, refresh and cancellation.'
  )
  process.exit(0)
}
assert.ok(
  !extra.length && ['NC', 'QQ', 'KG', 'QS'].includes(source) && ['--login', '--cancel'].includes(flag)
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
  const visibleQr = flag === '--login'
  let extraWindow = false
  app.on('window', () => {
    extraWindow = true
  })
  if (visibleQr) await showAccountQr(app, w, source)
  const result = visibleQr ? await act({ op: 'status' }) : await act({ op: 'login' })
  console.log(source, view.phase, result.error || 'ok')
  assert.equal(view.phase, 'pending')
  if (flag === '--cancel') {
    const valid = (image) =>
      image?.startsWith(source === 'NC' ? 'data:image/svg+xml;base64,' : 'data:image/png;base64,')
    assert.ok(valid(result.qr))
    const previous = view.revision
    const state = await act({ op: 'check' })
    console.log('challenge', view.phase, state.error)
    assert.equal(state.error, 'pending')
    await w.waitForTimeout(4500)
    const fresh = await act({ op: 'refreshQr' })
    console.log('refresh', view.phase, fresh.error || 'ok')
    assert.ok(view.revision > previous && valid(fresh.qr) && fresh.qr !== result.qr)
    assert.ok(
      await w.evaluate(async (url) => {
        const img = new Image()
        img.src = url
        await img.decode()
        return img.naturalWidth > 0 && img.naturalWidth === img.naturalHeight
      }, fresh.qr)
    )
    assert.equal((await account({ op: 'check', source, revision: previous })).error, 'changed')
    assert.equal(extraWindow, false)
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
    if (visibleQr && view.phase !== 'active') {
      // Report only known error categories, never a profile, QR image or upstream message.
      const row = w.locator('.source-account[data-account="' + source + '"]').first()
      const reason = await row.getAttribute('data-login-error')
      const known = ['qrFailed', 'qrLimited', 'qrRejected', 'qrUnconfirmed', 'expired', 'network']
      console.log('qr', known.includes(reason) ? reason : 'unavailable')
    }
    assert.equal(view.phase, 'active')
    let limited = false
    const read = async (feed, list, page = 1) => {
      if (limited || view.phase !== 'active') return
      const r = await act({ op: 'feed', feed, page, list })
      limited = r.error === 'limit'
      console.log(
        feed,
        page,
        r.error || 'ok',
        r.page?.items.length,
        'missing',
        r.page?.missing || 0,
        'more',
        r.page?.more
      )
      if (!r.page || r.error) process.exitCode = 1
      if (page === 1 && r.page?.more) {
        await w.waitForTimeout(700)
        await read(feed, list, 2)
      }
      return r.page
    }
    for (const feed of view.feeds) {
      if (limited || view.phase !== 'active') break
      const page = await read(feed)
      const list = page?.items.find((i) => i.kind === 'playlist')
      if (list) await read('playlist', list.key)
      await w.waitForTimeout(700)
    }
    if (!limited && view.sync && view.phase === 'active') {
      const r = await act({ op: 'preview' })
      console.log('preview', r.error || 'ok')
      if (!r.preview || r.error) process.exitCode = 1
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
