import { showAccountQr, showWebsiteLogin } from './account-qr.mjs'
import { continueInBackground } from '../helpers/background-window.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, existsSync, statSync, writeFileSync } from 'node:fs'
import { parseFile } from 'music-metadata'
const flags = new Set(process.argv.slice(2))
if (!flags.size) {
  console.log(
    'Use --kg for Kugou, --qq for QQ Music. Use --guest or --login, optionally with --play, --download and --public-mvs. --renew and --logout affect the signed-in platform session.'
  )
  process.exit(0)
}
assert.ok(flags.has('--guest') !== flags.has('--login'), 'Select either --guest or --login')
for (const flag of flags)
  assert.ok(
    [
      '--login',
      '--guest',
      '--play',
      '--download',
      '--public-mvs',
      '--renew',
      '--logout',
      '--qq',
      '--kg'
    ].includes(flag)
  )
const qq = flags.has('--qq')
const kg = flags.has('--kg')
if (kg) assert.ok(!qq && !flags.has('--public-mvs') && !flags.has('--logout'))
const source = kg ? 'KG' : qq ? 'QQ' : 'NC'
if (qq) assert.ok(!['--public-mvs', '--renew', '--logout'].some((flag) => flags.has(flag)))
const login = flags.has('--login')
if (flags.has('--renew') || flags.has('--logout')) assert.ok(login, 'Session controls require --login')
import { _electron as electron } from 'playwright'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join, dirname, basename } from 'node:path'
const root = realpathSync(tmpdir()),
  profile = mkdtempSync(join(root, 'lm-account-check-'))
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: profile,
  LIGHTMUSIC_TEST_WINDOWS: login ? 'visible' : 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await send({
    type: 'settings',
    patch: {
      playQuality: 128000,
      mvQuality: kg ? 480 : 720,
      autoSwitch: false,
      autoUpgrade: false,
      skipFailed: false,
      mode: 100,
      javaResolvers: false,
      diskCache: false,
      hotSearch: false,
      speed: 1,
      downloadSwitch: false
    }
  })
  if (flags.has('--play'))
    await w.evaluate(() => {
      const play = HTMLMediaElement.prototype.play,
        seen = new WeakSet()
      window.audits = []
      HTMLMediaElement.prototype.play = function (...args) {
        if (!seen.has(this) || this.lmRound !== window.round) {
          seen.add(this)
          this.lmRound = window.round
          const a = {
            round: window.round,
            video: this instanceof HTMLVideoElement,
            seeks: 0,
            rate: this.playbackRate,
            sec: 0
          }
          window.audits.push(a)
          this.addEventListener('timeupdate', () => (a.sec = Math.max(a.sec, this.currentTime)))
          this.addEventListener('seeking', () => a.seeks++)
          this.addEventListener('error', () => {
            if (!a.ended) a.err = this.error?.code
          })
          this.addEventListener('ended', () => {
            Object.assign(a, {
              ended: true,
              duration: this.duration,
              frames: this.webkitDecodedFrameCount,
              audio: this.webkitAudioDecodedByteCount,
              ranges: Array.from({ length: this.played.length }, (_, i) => [
                this.played.start(i),
                this.played.end(i)
              ])
            })
          })
        }
        return play.apply(this, args)
      }
    })
  const account = (q) => w.evaluate((q) => window.light.sourceAccount(q), q)
  const current = (r) => r.accounts.find((s) => s.source === source)
  let view = current(await account({ op: 'status' }))
  const act = async (q) => {
    const r = await account(q.op === 'status' ? q : { source, revision: view.revision, ...q })
    view = current(r)
    return r
  }

  assert.equal(view?.phase, 'guest')
  if (login) {
    console.log(
      source === 'NC'
        ? 'Finish signing in on the NetEase website and wait for the account check.'
        : 'Scan the QR code in LightMusic with the matching mobile app. No favorites, comments or recommendations will be modified.'
    )
    if (source === 'NC') await showWebsiteLogin(w, source)
    else await showAccountQr(app, w, source)
    await act({ op: 'status' })
    console.log('login', view.phase)
    let started = Date.now(),
      last = ''
    while (view.phase === 'pending' && Date.now() - started < 295000) {
      await w.waitForTimeout(4200)
      const out = await act({ op: 'status' })
      if (out.error !== last) {
        last = out.error
        console.log('check', view.phase, out.error)
      }
    }
    assert.equal(view.phase, 'active')
    await continueInBackground(app, w)
    console.log('verified')
    await w.keyboard.press('Escape')
    if (flags.has('--renew')) {
      const renewal = await act({ op: 'renew' })
      console.log('renew', renewal.error || 'ok', view.phase)
      if (renewal.error) process.exitCode = 1
      assert.equal(view.phase, 'active')
    }
    for (const feed of view.feeds) {
      const r = await act({ op: 'feed', feed, page: 1 })
      console.log(feed, r.error || 'ok', r.page?.items.length, r.page?.missing, r.page?.more)
      if (r.error || !r.page) process.exitCode = 1
      if (view.phase !== 'active') break
      await w.waitForTimeout(650)
    }
    if (view.phase !== 'active') throw Error('session expired')
    if (kg) {
      const checked = await w
        .evaluate(async () => {
          const page = await window.light.discover(
            'comments',
            'new.song.265053481~25B79D5F55FEE8C497036854AB739AA6',
            1,
            'KG',
            true
          )
          return {
            rows: page.threads?.length,
            states: page.threads?.filter((t) => typeof t.likedByMe === 'boolean').length
          }
        })
        .catch(() => undefined)
      console.log('comment-states', checked?.states, checked?.rows)
      if (!checked?.rows || checked.states !== checked.rows) process.exitCode = 1
    }
    if (view.sync) {
      const sync = await act({ op: 'preview' })
      console.log('sync-read', !!sync.preview, sync.error || '')
      if (!sync.preview) process.exitCode = 1
    }
  }
  const media = join(profile, 'output')
  const checkSession = async () => {
    if (!login) return
    const r = await act({ op: 'check' })
    assert.ok(!r.error && view.phase === 'active', 'Identity no longer verified')
  }
  if (flags.has('--download')) {
    mkdirSync(media)
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    }, media)
    await send({ type: 'chooseFolder' })
    await send({ type: 'defaultVideoFolder' })
    await send({
      type: 'settings',
      patch: {
        downloadLyrics: false,
        downloadQuality: 128000,
        mvDownloadQuality: kg ? 480 : 720,
        duplicate: 'rename'
      }
    })
    if ((await w.evaluate(() => window.light.initial())).downloadDestination !== basename(media))
      throw Error('destination not selected')
  }
  const testDownload = async (label, t) => {
    await checkSession()
    const result = await send({ type: 'download', id: t.id })
    for (let i = 0; i < 120; i++) {
      await w.waitForTimeout(550)
      const j = await w.evaluate(
        async (id) => (await window.light.initial()).jobs.findLast((x) => (x.trackId || x.id) === id),
        t.id
      )
      if (!j && i > 5) {
        console.log(label, 'no job', !!result)
        process.exitCode = 1
        return
      }
      if (j && !j.busy && !['下载中', '等待中'].includes(j.state)) {
        const size =
          !!j.fileName && basename(j.fileName) === j.fileName && existsSync(join(media, j.fileName))
            ? statSync(join(media, j.fileName)).size
            : 0
        console.log(label, t.resourceId, j.state, j.issue, j.actualSource, j.total, size)
        if (j.state === '已完成') {
          assert.equal(j.actualSource, source)
          assert.ok(size > 0 && size === j.total)
          const meta = await parseFile(join(media, j.fileName), { duration: true })
          console.log(label, 'file duration', meta.format.duration)
          assert.ok(Math.abs(meta.format.duration - t.duration) < 2)
          if (t.video) {
            // 只解码已完成且已写标签的文件，不走 HTTP 回退、不跳转、不调用外部播放器。
            const page = join(media, 'decode.html')
            writeFileSync(
              page,
              '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; media-src \'self\'"><video muted></video>'
            )
            const decoded = await app.evaluate(
              async ({ BrowserWindow }, { page, name, duration }) => {
                const player = new BrowserWindow({
                  show: false,
                  webPreferences: {
                    sandbox: true,
                    contextIsolation: true,
                    nodeIntegration: false,
                    backgroundThrottling: false
                  }
                })
                try {
                  await player.loadFile(page)
                  return await player.webContents.executeJavaScript(`new Promise((resolve, reject) => {
                  const video = document.querySelector('video')
                  let seeks = 0
                  video.onseeking = () => seeks++
                  video.onended = () => resolve({
                    seeks, frames: video.webkitDecodedFrameCount, audio: video.webkitAudioDecodedByteCount,
                    ranges: video.played.length, start: video.played.start(0), end: video.currentTime
                  })
                  video.onerror = () => reject(Error('decode'))
                  video.src = ${JSON.stringify(encodeURIComponent(name))}
                  video.playbackRate = 4
                  video.play().catch(reject)
                  setTimeout(() => reject(Error('timeout')), ${Math.ceil((duration / 4 + 30) * 1000)})
                })`)
                } finally {
                  player.destroy()
                }
              },
              { page, name: j.fileName, duration: t.duration }
            )
            console.log('decoded', t.resourceId, decoded)
            assert.ok(
              decoded.frames > 0 &&
                decoded.audio > 0 &&
                !decoded.seeks &&
                decoded.ranges === 1 &&
                decoded.start < 0.15 &&
                Math.abs(decoded.end - t.duration) < 1
            )
          }
        } else {
          assert.equal(size, 0)
          console.log('Download did not complete')
          process.exitCode = 1
        }
        return
      }
    }
    throw Error('Download timeout')
  }
  const samples = kg
    ? [
        ['song', '城南花已开', '265053481'],
        ['mv', '小星星', '10C43C8E23597C2488258362A709BFCC']
      ]
    : qq
      ? [
          ['song', '生日快乐歌', '000pEqMM4En5hD'],
          ['mv', '小星星', 'v0016p6gqu9']
        ]
      : flags.has('--public-mvs')
        ? [
            ['mv', '早发白帝城', '14689667'],
            ['mv', '你走你的路', '14690387']
          ]
        : [
            ['playlistId', '8904187604', '2118458192'],
            ['mv', '黑蝴蝶', '14689858']
          ]
  for (const [kind, term, id] of samples) {
    const video = kind === 'mv'
    const t = await w.evaluate(
      async ([kind, term, id, provider]) => {
        const rows =
          kind === 'song'
            ? await window.light.search(term, provider, 1)
            : (await window.light.discover(kind, term, 1, provider)).songs
        return rows.find((t) => String(t.resourceId).toUpperCase() === id.toUpperCase())
      },
      [kind, term, id, source]
    )
    console.log('target', video, t?.resourceId, t?.duration)
    assert.ok(t && t.duration > 0)
    if (flags.has('--play')) {
      await checkSession()
      let complete = false
      await w.evaluate((v) => {
        window.round = v
      }, id)
      const now = Date.now()
      const feedback = await send({ type: 'play', ids: [t.id] })
      if (feedback) console.log('has feedback')
      let old = -1
      while (Date.now() - now < (t.duration + 45) * 1000) {
        await w.waitForTimeout(1000)
        const rows = await w.evaluate((v) => window.audits.filter((a) => a.round === v), id)
        const best = rows.find((a) => a.ended) ?? rows.sort((a, b) => b.sec - a.sec)[0]
        const sec = Math.floor(best?.sec || 0)
        if (old !== Math.floor(sec / 45)) {
          old = Math.floor(sec / 45)
          console.log(t.resourceId, sec)
        }
        if (best?.ended || best?.err || (sec === 0 && Date.now() - now > 28000)) {
          console.log('result', t.resourceId, JSON.stringify(best))
          complete =
            !!best?.ended &&
            best.rate === 1 &&
            !best.seeks &&
            best.audio > 0 &&
            (!video || best.frames > 0) &&
            best.ranges.length === 1 &&
            best.ranges[0][0] < 0.15 &&
            Math.abs(best.ranges[0][1] - t.duration) < 1
          break
        }
      }
      await send({ type: 'stop' })
      if (!complete) process.exitCode = 1
    }
    if (flags.has('--download')) await testDownload(view.phase, t)
  }

  if (login) {
    const op = flags.has('--logout') ? 'logout' : 'disconnect'
    const result = await act({ op })
    console.log(op, result.error || 'ok', view.phase)
    assert.ok(!result.error)
    assert.equal(view.phase, 'guest')
  }
} catch {
  console.error('Media verification did not complete. Session data omitted.')
  process.exitCode = 1
} finally {
  if (app) await app.close().catch(() => {})
  if (dirname(realpathSync(profile)) === root && basename(profile).startsWith('lm-account-check-'))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
