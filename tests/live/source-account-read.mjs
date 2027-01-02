import { showAccountQr, showWebsiteLogin } from './account-qr.mjs'
import { checkAccountControls } from './account-controls.mjs'
import { officialAccountSources } from '../../src/shared/sourceAccounts.ts'
import { continueInBackground } from '../helpers/background-window.mjs'
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

const [source, flag, ...extra] = process.argv.slice(2)
const controls = ['NC', 'QQ'].includes(source) && flag !== '--cancel' && extra.length === 1 && extra[0] === '--controls'
const order = ['NC', 'QQ'].includes(source) && flag !== '--cancel' && extra.length === 1 && extra[0] === '--order'
const listsOnly = extra.length === 1 && extra[0] === '--lists' && flag !== '--cancel'
const coverage = listsOnly || (extra.length === 1 && extra[0] === '--coverage' && flag !== '--cancel')
// 仅查字段是否存在，禁止打印名称、ID、图片句柄或响应体。
function reportFields(feed, page, items) {
  const groups = {
    audio: items.filter((i) => i.kind === 'song' && !i.video),
    video: items.filter((i) => i.video),
    list: items.filter((i) => i.kind === 'playlist'),
    info: items.filter((i) => i.kind === 'info')
  }
  for (const [kind, group] of Object.entries(groups)) {
    if (!group.length) continue
    const fields = ['title', 'cover', 'subtitle']
    if (kind === 'audio') fields.push('album', 'duration', 'artistLink', 'albumLink')
    if (kind === 'video') fields.push('duration')
    if (kind === 'list' || kind === 'info') fields.push('trackCount', 'plays', 'description')
    const gaps = fields.map((field) => {
      const missing = group.filter((row) => {
        if (field === 'duration') return !(row.duration > 0)
        if (field === 'artistLink' && row.artists?.some((credit) => credit.linked)) return false
        return row[field] == null || row[field] === '' || row[field] === false
      }).length
      return field + '=' + missing
    })
    console.log('gaps', feed, page, kind, group.length, ...gaps)
  }
}
if (!source) {
  console.log(
    'Use NC, QQ, KG, QS, BI, XM, ' + officialAccountSources.join(', ') +
    ' with --login. NC uses website sign-in. QR providers also support --cancel. Use QQ or XM --website for official website sign-in. Add --coverage for field counts, --lists to check playlists only, --order for read-only NC and QQ favorites or --controls for keyboard checks.'
  )
  process.exit(0)
}
assert.ok(
  (!extra.length || coverage || controls || order) && (source === 'NC' || officialAccountSources.includes(source)
    ? flag === '--login'
    : (['QQ', 'XM'].includes(source) && flag === '--website') ||
      (['QQ', 'KG', 'QS', 'BI', 'XM'].includes(source) && ['--login', '--cancel'].includes(flag)))
)
const root = realpathSync(tmpdir())
const profile = mkdtempSync(join(root, 'lm-account-read-'))
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: profile,
  LIGHTMUSIC_TEST_WINDOWS: flag === '--cancel' ? 'hidden' : 'visible'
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
    if (order) assert.ok(['status', 'disconnect', 'preview'].includes(q.op) || (q.op === 'feed' && q.feed === 'likes'))
    const r = await account(q.op === 'status' ? q : { source, revision: view.revision, ...q })
    view = find(r)
    return r
  }
  const interactive = flag !== '--cancel'
  let extraWindow = false
  app.on('window', () => {
    extraWindow = true
  })
  if (source === 'NC' || officialAccountSources.includes(source) || flag === '--website')
    await showWebsiteLogin(w, source)
  else if (interactive) await showAccountQr(app, w, source)
  const result = interactive ? await act({ op: 'status' }) : await act({ op: 'login' })
  console.log(source, view.phase, result.error || 'ok')
  assert.equal(view.phase, 'pending')
  if (flag === '--cancel') {
    const valid = (image) =>
      image?.startsWith(source === 'BI' ? 'data:image/svg+xml;base64,' : 'data:image/png;base64,')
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
      const r = await act({ op: 'status' })
      const state = view.officialLogin ?? r.error ?? view.phase
      if (last !== state) console.log('check', view.phase, state)
      last = state
      if (r.error === 'limit') break
    }
    if (view.phase !== 'active') {
      // 只报告已知错误类别，禁止记录资料、二维码图片或上游消息。
      const row = w.locator('.source-account[data-account="' + source + '"]').first()
      const reason = await row.getAttribute('data-login-error')
      const known = [
        'qrFailed', 'qrLimited', 'qrInterrupted', 'qrRejected',
        'qrNotCompleted', 'qrUnconfirmed', 'expired', 'network'
      ]
      console.log('sign-in', known.includes(reason) ? reason : 'unavailable')
    }
    assert.equal(view.phase, 'active')
    await continueInBackground(app, w)
    let limited = false
    const read = async (feed, list, page = 1) => {
      if (limited || view.phase !== 'active') return
      const r = await act({ op: 'feed', feed, page, list })
      limited = r.error === 'limit' || r.error === 'listRestricted'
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
      if (coverage && r.page) {
        reportFields(feed, page, r.page.items)
        const lists = r.page.items.filter((i) => i.kind === 'playlist')
        if (lists.length) {
          const posters = lists.filter((i) => i.cover).slice(0, 4).map((i) => i.cover)
          const decoded = await w.evaluate(async (covers) => {
            const checks = await Promise.all(covers.map(async (src) => {
              const img = new Image()
              img.src = src
              try {
                await img.decode()
                return img.naturalWidth > 0 && img.naturalHeight > 0
              } catch {
                return false
              }
            }))
            return checks.filter(Boolean).length
          }, posters)
          console.log('lists', feed, 'empty', lists.filter((i) => i.trackCount === 0).length,
            'decoded', decoded, 'of', posters.length)
        }
      }
      if (page === 1 && r.page?.more) {
        await w.waitForTimeout(700)
        await read(feed, list, 2)
      }
      return r.page
    }
    if (controls) {
      await w.reload()
      await checkAccountControls(w, source)
    }
    if (order) {
      // 空白资料下只读喜欢列表与预览。行键每次都会变化，只在内存中核对会话标识和预览标题。
      assert.ok(view.sync && view.feeds.includes('likes'))
      const first = await act({ op: 'feed', feed: 'likes', page: 1 })
      const second = first.page?.more ? await act({ op: 'feed', feed: 'likes', page: 2 }) : undefined
      const again = await act({ op: 'feed', feed: 'likes', page: 1 })
      const plan = await act({ op: 'preview' })
      console.log('reads', ...[first, second, again, plan].map(r => r ? r.error ?? 'ok' : 'end'))
      assert.ok(first.page && (!second || second.page) && again.page)
      const rows = first.page.items
      const all = rows.concat(second?.page.items ?? [])
      const stable = rows.length === again.page.items.length &&
        rows.every((row, i) => row.identity && row.identity === again.page.items[i].identity)
      const distinct = all.every(row => row.identity) && new Set(all.map(row => row.identity)).size === all.length
      const preview = plan.preview
      const matches = !!preview && !preview.push && !preview.matched && preview.pull === rows.length &&
        preview.samples.length === rows.length && rows.every((row, i) => row.title === preview.samples[i].slice(0, 240))
      console.log('order', source, 'first', rows.length, 'second', second?.page.items.length ?? 0,
        'stable', stable, 'distinct', distinct, 'preview', matches, 'missing', preview?.missing,
        'uniqueTitles', new Set(rows.map(row => row.title)).size)
      if (!stable || !distinct || !matches || (second && !second.page.items.length)) process.exitCode = 1
    }
    for (const feed of controls || order ? [] : view.feeds) {
      if (limited || view.phase !== 'active') break
      if (listsOnly && !['playlists', 'recommended', 'collection', 'home', 'collectedPlaylists', 'audioCollections'].includes(feed)) continue
      const page = await read(feed)
      const lists = page?.items.filter(i => i.kind === 'playlist') ?? []
      // 默认空歌单不能掩盖非空歌单上的错误。禁止向公开目录端点发送私有文件夹 ID。
      const samples = listsOnly ? [lists.filter(i => i.resource), lists.filter(i => !i.resource)] : [lists]
      for (const group of samples) {
        const list = group.find(i => i.trackCount > 0) ?? group[0]
        if (list) await read('playlist', list.key)
      }
      await w.waitForTimeout(700)
    }
    if (!controls && !order && !coverage && !limited && view.sync && view.phase === 'active') {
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
