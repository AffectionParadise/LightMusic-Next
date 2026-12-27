import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { _electron as electron } from 'playwright'

// Install synthetic platform responses before the real app's startup check.
// Keep the production IPC handlers, source adapters, cookie jars and OS vault.
function platforms(app, root, mqtt) {
  app.getAppPath = () => root
  const initial = process.env.LM_TEST_START === 'login'
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const id = 'local-qq-challenge'
  globalThis.WebSocket = class {
    constructor(url, protocol) {
      if (!initial || url !== 'wss://mu.y.qq.com/ws/handshake' || protocol !== 'mqtt')
        throw Error('Unexpected connection')
      const options = { protocolVersion: 5 }
      this.decoder = mqtt.parser(options)
      const reply = (p) => {
        const data = Uint8Array.from(mqtt.generate(p, options)).buffer
        queueMicrotask(() => this.onmessage?.({ data }))
      }
      this.decoder.on('packet', (p) => {
        if (p.cmd === 'connect' && p.properties.userProperties.userID === id) {
          if (!globalThis.redirected) {
            globalThis.redirected = true
            return reply({
              cmd: 'connack',
              reasonCode: 0x9d,
              sessionPresent: false,
              properties: { serverReference: 'untrusted.invalid' }
            })
          }
          return reply({ cmd: 'connack', reasonCode: 0, sessionPresent: false })
        }
        const topic = 'management.qrcode_login/' + id
        if (p.cmd !== 'subscribe' || p.subscriptions[0].topic !== topic)
          throw Error('Unexpected subscription')
        reply({ cmd: 'suback', messageId: p.messageId, granted: [0] })
        const cookies = { qqmusic_uin: { value: '7' }, qqmusic_key: { value: 'fixture-secret-approval' } }
        const push = (topic, type, payload) =>
          reply({
            cmd: 'publish',
            qos: 0,
            topic,
            payload: JSON.stringify(payload),
            properties: { userProperties: { type } }
          })
        push(topic + '-other', 'loginFailed', {})
        push(topic, 'scanned', {})
        push(topic, 'cookies', { cookies })
      })
      queueMicrotask(() => this.onopen?.())
    }
    send(packet) {
      this.decoder.parse(packet)
    }
    close() {
      globalThis.socketClosed = (globalThis.socketClosed ?? 0) + 1
    }
  }
  app.on('session-created', (ses) => {
    if (ses.storagePath && !ses.storagePath.includes('source-website-')) return
    const website = !!ses.storagePath
    ses.protocol.handle(
      'https',
      async (request) => {
        if (!website && initial && new URL(request.url).hostname === 'music.migu.cn')
          await ses.cookies.set({ url: 'https://music.migu.cn/', name: 'complete', value: '1', secure: true })
        if (!website && initial && new URL(request.url).hostname === 'www.kuwo.cn') {
          for (const [name, value] of [['userid', '7'], ['websid', 'fixture-secret-KW']])
            await ses.cookies.set({ url: 'https://www.kuwo.cn/', name, value, secure: true })
        }
        return new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } })
      }
    )
    ses.fetch = async (raw, init) => {
      const { hostname, pathname, origin } = new URL(raw)
      const json = (data) => Response.json(data)
      if (hostname === 'vip1.kuwo.cn') {
        const params = new URL(raw).searchParams
        assert.equal(pathname, '/vip/v2/sysinfo')
        assert.equal(params.get('uid'), '7')
        assert.equal(params.get('sid'), 'fixture-secret-KW')
        assert.equal(init.redirect, 'error')
        return json({ meta: { code: 200 }, data: { UID: 7, NICKNAME: 'test' } })
      }
      if (hostname === 'nplserver.kuwo.cn') {
        assert.equal(init.credentials, 'omit')
        assert.equal(new URL(raw).searchParams.has('sid'), false)
        return json({ result: 'ok', plist: [], total: 0 })
      }
      const challenge = (data) => json({ status: 1, error_code: 0, data })
      if (initial && hostname === 'passport.bilibili.com') {
        if (pathname.endsWith('/generate'))
          return json({ code: 0, data: {
            qrcode_key: 'fixture-bili',
            url: 'https://account.bilibili.com/h5/account-h5/auth/scan-web?from=&qrcode_key=fixture-bili'
          } })
        if (pathname.endsWith('/poll')) return json({ code: 0, data: { code: 0 } })
      }
      if (initial && pathname.endsWith('/login/qrcode/unikey'))
        return json({ code: 200, unikey: 'local-netease' })
      if (initial && pathname.endsWith('/login/qrcode/client/login')) return json({ code: 803 })
      if (hostname === 'u.y.qq.com') {
        const { req } = JSON.parse(init.body)
        const rpc = (data) => json({ code: 0, req: { code: 0, data } })
        if (initial && req.method === 'CreateQRCode') {
          if (req.param.ct !== 24 || req.param.cv !== 4747474) throw Error('Missing web version')
          return rpc({ qrcodeID: id, qrcode: 'data:image/png;base64,' + png })
        }
        if (initial && req.method === 'Login') {
          if (req.param.qrCodeID !== id || req.param.token !== 'fixture-secret-approval')
            throw Error('Invalid approval')
          return rpc({ musicid: 7, musickey: 'fixture-secret-music' })
        }
        const [key] = await ses.cookies.get({ url: origin + '/', name: 'qqmusic_key' })
        if (!key?.httpOnly || !key.secure || key.value !== 'fixture-secret-music')
          throw Error('Missing QR session')
      }
      if (initial && pathname.endsWith('/qrcode')) return challenge({ qrcode: 'test', qrcode_img: png })
      if (initial && pathname.endsWith('/get_userinfo_qrcode'))
        return challenge({ status: 4, userid: '7', nickname: 'test', token: 'fixture-secret-KG' })
      if (pathname.endsWith('/get_my_info')) return challenge({ userid: '7', nickname: 'test' })
      if (initial && pathname.includes('/get_qrcode/'))
        return json({ data: { qrcode: png, token: 'test' } })
      if (initial && pathname.includes('/check_qrconnect/')) return json({ data: { status: 'confirmed' } })
      const source = hostname === 'api.bilibili.com' ? 'BI'
        : hostname === 'www.ximalaya.com' ? 'XM'
        : hostname === '5sservice.kugou.com' ? 'FS'
        : hostname === 'www.missevan.com' ? 'ME'
        : hostname === 'www.duitang.com' ? 'DT'
        : hostname === 'music.douban.com' ? 'DB'
        : hostname === 'www.lizhinb.com' ? 'LZ'
        : hostname === 'music.91q.com' ? 'QI'
        : hostname === 'haokan.baidu.com' ? 'HK'
        : hostname === 'www.hifiti.net' ? 'HF'
        : hostname === 'www.chatcyf.com' ? 'FA'
        : hostname === 'www.gggmusic.com' ? 'GG'
        : hostname === 'app.c.nf.migu.cn' ? 'MG'
        : hostname.endsWith('.163.com') ? 'NC' : hostname.endsWith('.qq.com') ? 'QQ' : 'QS'
      const url = origin + '/'
      const value = 'fixture-secret-' + source
      if (initial) {
        await ses.cookies.set({
          url,
          name: 'test',
          value,
          secure: true,
          httpOnly: true,
          sameSite: 'lax',
          ...(source === 'QQ' && { domain: '.qq.com', expirationDate: Date.now() / 1000 + 3600 })
        })
        await ses.cookies.set({ url: 'https://unrelated.invalid/', name: 'unrelated', value: 'no' })
      }
      const [cookie] = await ses.cookies.get({ url, name: 'test' })
      if (
        cookie?.value !== value ||
        !cookie.httpOnly ||
        !cookie.secure ||
        cookie.sameSite !== 'lax' ||
        cookie.hostOnly !== (source !== 'QQ') ||
        cookie.session !== (source !== 'QQ')
      )
        throw Error('Bad cookie')
      if (!initial && (await ses.cookies.get({})).length !== (source === 'QQ' ? 3 : 1))
        throw Error('Foreign cookie')
      if (source === 'BI') return json({ code: 0, data: { mid: 7, uname: 'test', isLogin: true } })
      if (source === 'ME') {
        if (pathname === '/account/userinfo') return json({ success: true, info: { id: 7, username: 'test' } })
        if (pathname === '/you-might-like/get-persona') return json({ success: true, info: 2 })
        if (pathname === '/youmightlike/my-favors') return json({ success: true, info: [
          { type: 2, elements: [{ id: 13, name: 'Fixture drama' }] }
        ] })
        throw Error('Unexpected Maoer path')
      }
      if (source === 'FS') return json({ isLogin: true, id: 7, nickname: 'test' })
      if (source === 'HK') {
        const data = { login_status: 1, user_info: { uid: 7, name: 'test' }, top_video_list: [{ id: '555', title: 'Video' }] }
        const payload = { props: { pageProps: { pageSSRData: data } } }
        return new Response('<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify(payload) + '</script>')
      }
      if (source === 'HF') return new Response(
        '<script>var forumarr = {}; var forum_alias = {"1":"music"}; var uid = 7;</script>' +
        '<header id="header"><a href="my">test</a><a href="my/favorite">收藏</a><a href="my/thread">发布</a></header>' +
        (pathname === '/music/23' ? '<div class="relate_post"><a href="music/24">Related - A</a></div>'
          : pathname === '/my/thread' ? '<ul class="threadlist"><li class="thread"><a href="music/25">Mine - A</a></li></ul>'
          : '<ul class="threadlist"><li class="thread"><a href="music/23">B - A</a></li></ul>')
      )
      if (source === 'FA') {
        assert.equal(init.redirect, 'error')
        assert.equal(init.credentials, 'include')
        const nonce = new Headers(init.headers).get('X-WP-Nonce')
        if (pathname.endsWith('/users/me')) {
          assert.equal(nonce, 'sample1234')
          return json({ id: 7, name: 'test' })
        }
        assert.equal(nonce, null)
        if (pathname === '/wp-admin/admin-ajax.php') return new Response('sample1234')
        if (pathname === '/user/') return new Response(
          '<body class="logged-in"><a href="?action=collect">我的收藏</a>' +
          '<main class="user-main"><div class="user-gridlist"><a href="/topics/42/">Clip</a></div></main></body>'
        )
        if (pathname.endsWith('/categories'))
          return json(new URL(raw).searchParams.has('parent') ? [] : [{ id: 5, slug: 'video', link: origin + '/video/' }])
        if (pathname === '/topics/42/') return new Response(
          '<div class="single-related"><div class="relateds"><a href="/topics/43/">Related clip</a></div></div>'
        )
        if (pathname.endsWith('/posts')) {
          const id = Number(new URL(raw).searchParams.get('include'))
          assert.ok(id === 42 || id === 43)
          return json([{
            id, type: 'post', status: 'publish', categories: [5],
            title: { rendered: id === 42 ? 'Clip' : 'Related clip' }, link: origin + '/topics/' + id + '/'
          }])
        }
        throw Error('Unexpected FA request')
      }
      if (source === 'GG') return new Response(
        '<script>var forumarr = {};var uid = 7; var gid = 1;</script><a href="my.htm">test</a>' +
        '<ul class="threadlist"><li class="thread"><div class="subject"><a href="thread-12.htm">A《B》</a></div></li></ul>'
      )
      if (source === 'DT') return new Response('<script>var USER = {};USER.ID = 7;USER.username = "test";</script>')
      if (source === 'DB') return new Response('<div id="db-global-nav"><div class="top-nav-info"><a class="bn-more"><span>test的账号</span></a><a href="https://www.douban.com/people/test-account/">test</a></div></div>')
      if (source === 'LZ') return json({ user: { id: 7, name: 'test' } })
      if (source === 'QI') return json({ state: true, errno: 22000, data: { uid: 7, nickname: 'test' } })
      if (source === 'XM') {
        if (pathname === '/revision/main/getCurrentUser')
          return json({ ret: 200, data: { uid: 7, nickname: 'test' } })
        if (pathname === '/revision/my/getRecommendAlbum')
          return json({ ret: 200, data: { albumsInfo: [{ id: 12, title: 'Suggested show' }] } })
        if (pathname === '/revision/my/getHasBroughtAlbums')
          return json({ ret: 200, data: { albumList: [{ albumId: 13, albumTitle: 'Bought show' }] } })
        if (pathname === '/revision/my/getSubscriptionBySubAt')
          return json({ ret: 200, data: { albumsInfo: [{ id: 11, title: 'Show' }], totalCount: 1 } })
        throw Error('Unexpected Ximalaya path')
      }
      if (source === 'MG') {
        const ok = (data) => json({ code: '000000', data })
        if (pathname.includes('/user/home-page/'))
          return ok({ userId: 7, myCreatedMusicLists: { createdMusicLists: [{ musicListId: 8, title: 'List' }] } })
        if (pathname.includes('/playlist/song/')) {
          const page = Number(new URL(raw).searchParams.get('pageNo'))
          const ids = page === 1 ? Array.from({ length: 30 }, (_, i) => i === 2 ? 0 : i) : [30, 31]
          return ok({ musicListId: 8, totalCount: 32, songList: ids.map(i => ({
            copyrightId: 'fixture-' + i, songName: 'Track ' + i, singer: 'Demo', albumId: 12, albumName: 'Demo',
            length: 165, img3: 'https://d.musicapp.migu.cn/data/oss/fixture.jpg'
          })) })
        }
        return ok({ userId: 7, nickName: 'test' })
      }
      if (source === 'NC' && process.env.LM_TEST_START === 'restart' && !globalThis.reconnected)
        throw Error('offline')
      if (source === 'NC')
        return json({ code: 200, account: { id: 7 }, profile: { userId: 7, nickname: 'test' } })
      if (source === 'QQ') {
        if (hostname === 'c6.y.qq.com')
          return json({
            code: 0,
            data: { creator: { ishost: 1, uin: 0, encrypt_uin: 'test-owner', nick: 'test' } }
          })
        return json({ code: 0, req: { code: 0, data: { info: { retCode: 0, nick: 'test' } } } })
      }
      return json({ status_code: 0, my_info: { id: 7, nickname: 'test' } })
    }
  })
}

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-signin-restart-'))
const launcher = join(profile.path, 'launch.mjs')
const loginSites = {
  MG: 'music.migu.cn', XM: 'www.ximalaya.com', FS: '5sing.kugou.com', ME: 'www.missevan.com',
  DT: 'www.duitang.com', DB: 'accounts.douban.com', LZ: 'www.lizhinb.com', QI: 'music.91q.com',
  KW: 'www.kuwo.cn', HK: 'haokan.baidu.com', GG: 'www.gggmusic.com',
  HF: 'www.hifiti.net', FA: 'www.chatcyf.com'
}
const sources = ['NC', 'QQ', 'KG', 'QS', 'BI', ...Object.keys(loginSites)]
const websites = {
  KW: 'www.kuwo.cn', HK: 'haokan.baidu.com', HF: 'www.hifiti.net', GG: 'www.gggmusic.com',
  YY: 'www.yinyuetai.com', FA: 'www.chatcyf.com'
}
const record = (source) => join(profile.path, 'source-session-' + source + '.bin')
let app
try {
  writeFileSync(
    launcher,
    [
      "import { app } from 'electron'",
      "import assert from 'node:assert/strict'",
      'import * as mqtt from ' + JSON.stringify(import.meta.resolve('mqtt-packet')),
      '(' + platforms.toString() + ')(app, ' + JSON.stringify(resolve('.')) + ', mqtt)',
      'await import(' + JSON.stringify(pathToFileURL(resolve('out/main/index.js')).href) + ')'
    ].join('\n')
  )
  for (const stage of ['login', 'restart', 'signed-out']) {
    const env = {
      ...process.env,
      LIGHTMUSIC_PROFILE: profile.path,
      LIGHTMUSIC_TEST_WINDOWS: 'hidden',
      LM_TEST_START: stage
    }
    delete env.ELECTRON_RUN_AS_NODE
    app = await electron.launch({ env, args: [launcher, '--mute-audio'] })
    const w = await app.firstWindow()
    w.setDefaultTimeout(8000)
    await w.waitForSelector('main')
    const send = (q) => w.evaluate((q) => window.light.sourceAccount(q), q)
    const status = async () => (await send({ op: 'status' })).accounts
    const act = async (op, source) => {
      const { revision } = (await status()).find((a) => a.source === source)
      const official = op === 'login' && loginSites[source] ? app.waitForEvent('window') : undefined
      const result = await send({ op, source, revision, ...(op === 'login' && source === 'XM' && { official: true }) })
      assert.equal(result.error, undefined, [stage, source, op, result.error].join(' '))
      assert.ok(!JSON.stringify(result).includes('fixture-secret'))
      if (official) {
        assert.equal(result.qr, undefined)
        await (await official).waitForURL('https://' + loginSites[source] + '/**')
        assert.equal(app.windows().length, 2, source + ' opens an official login window')
      } else if (op === 'login') {
        assert.ok(result.qr?.startsWith('data:image/'))
        assert.equal(app.windows().length, 1, 'A QR sign-in must not create a browser window')
      }
    }
    if (stage === 'login') {
      for (const source of sources) {
        await act('login', source)
        if (source === 'MG') {
          // Close immediately after website sign-in, before the periodic check.
          await app.windows().find((page) => page !== w).close()
          await w.waitForFunction(async () => {
            const { accounts } = await window.light.sourceAccount({ op: 'status' })
            return accounts.some((a) => a.source === 'MG' && a.phase === 'active' && a.temporary === false)
          })
        } else await act('check', source)
        const row = (await status()).find((a) => a.source === source)
        assert.equal(row.phase, 'active', source)
        assert.equal(row.temporary, false, source)
        assert.ok(!readFileSync(record(source)).includes('fixture-secret'))
      }
      assert.equal(await app.evaluate(() => globalThis.socketClosed), 2)
    } else {
      assert.equal(app.windows().length, 1, 'Startup must not reopen platform windows')
      if (stage === 'restart') {
        await w.waitForFunction((n) => document.querySelectorAll('aside .account-nav').length === n, sources.length - 1)
        await w.locator('.account-login-trigger').click()
        await w
          .locator('[data-account="NC"]')
          .getByText(/将自动重试/)
          .waitFor()
        assert.equal((await status()).find((a) => a.source === 'NC').phase, 'pending')
        await app.evaluate(() => {
          globalThis.reconnected = true
        })
        await w.evaluate(() => window.dispatchEvent(new Event('online')))
        await w.waitForFunction((n) => document.querySelectorAll('aside .account-nav').length === n, sources.length)
        const me = (await status()).find((a) => a.source === 'ME')
        const dramas = await send({ op: 'feed', source: 'ME', revision: me.revision, feed: 'suggestedRadios', page: 1 })
        assert.equal(dramas.page?.items[0].entity, 'radioId')
        assert.equal(dramas.page?.items[0].title, 'Fixture drama')
        const xm = (await status()).find((a) => a.source === 'XM')
        const subscribed = await send({ op: 'feed', source: 'XM', revision: xm.revision, feed: 'radios', page: 1 })
        assert.equal(subscribed.page?.items[0].entity, 'radioId')
        assert.equal(subscribed.page?.items[0].title, 'Show')
        const link = await send({
          op: 'link', source: 'XM', revision: xm.revision, target: 'entity', key: subscribed.page.items[0].key
        })
        assert.deepEqual(link.destination, { kind: 'radioId', term: '11', name: 'Show' })
        await w.keyboard.press('Escape')
        await w.locator('aside .account-nav[data-source="XM"]').click()
        const xmPage = w.locator('.account-content')
        await xmPage.locator('.account-tools strong').getByText('推荐专辑').waitFor()
        await xmPage.locator('.tile').filter({ hasText: 'Suggested show' }).waitFor()
        await xmPage.getByRole('button', { name: '收藏', exact: true }).click()
        await xmPage.locator('.tile').filter({ hasText: 'Show' }).waitFor()
        await xmPage.getByRole('button', { name: '已购专辑', exact: true }).click()
        await xmPage.locator('.tile').filter({ hasText: 'Bought show' }).waitFor()
        console.log('PASS Ximalaya restored account, recommendation, subscription, purchase and radio destination')
        // Exercise the real IPC, playlist adapter and queue. Block playback networking in this fixture.
        await app.evaluate(({ session }) => {
          session.defaultSession.webRequest.onBeforeRequest({ urls: ['https://*/*', 'http://*/*'] },
            (_, done) => done({ cancel: true }))
        })
        const revision = (await status()).find((a) => a.source === 'MG').revision
        const migu = (q) => send({ ...q, source: 'MG', revision })
        const lists = await migu({ op: 'feed', feed: 'playlists', page: 1 })
        const list = lists.page.items[0].key
        const first = await migu({ op: 'feed', feed: 'playlist', list, page: 1 })
        const keys = first.page.items.map((item) => item.key)
        assert.equal(keys.length, 30)
        const started = await migu({ op: 'play', keys, key: keys[2] })
        assert.ok(started.continuation)
        const snapshot = () => w.evaluate(() => window.light.initial())
        const before = await snapshot()
        assert.equal(before.queue.length, 30)
        assert.equal(before.current, before.queue[2].key)
        assert.equal(before.queue[0].id, before.queue[2].id)
        assert.notEqual(before.queue[0].key, before.queue[2].key)
        const second = await migu({ op: 'feed', feed: 'playlist', list, page: 2, continuation: started.continuation })
        assert.equal(second.page.more, false)
        const after = await snapshot()
        assert.equal(after.queue.length, 32)
        assert.deepEqual(after.queue.slice(0, 30), before.queue)
        assert.equal(after.current, before.current)
        assert.equal(after.session, before.session)
        console.log('PASS real account queue, repeat occurrence, append second page without restarting')
        for (const source of sources) {
          assert.equal((await status()).find((a) => a.source === source).phase, 'active')
          await act('disconnect', source)
        }
      } else {
        for (const source of sources) {
          assert.equal((await status()).find((a) => a.source === source).phase, 'guest')
          assert.throws(() => readFileSync(record(source)), { code: 'ENOENT' })
        }
      }
    }
    for (const source of Object.keys(websites)) {
      const state = (await status()).find((a) => a.source === source)
      const upgraded = source in loginSites
      assert.equal(state.phase, upgraded ? (stage === 'login' ? 'active' : 'guest') : 'public')
      if (upgraded && stage === 'login') {
        const sections = {
          KW: { playlists: '' }, GG: { collection: '' }, HK: { suggestedVideos: '' },
          HF: { collection: 'B', topics: 'Mine', fm: 'Related' },
          FA: { videos: 'Clip', suggestedVideos: 'Related clip' }
        }[source]
        for (const [feed, title] of Object.entries(sections)) {
          const result = await send({ op: 'feed', source, feed, page: 1, revision: state.revision })
          assert.equal(result.error, undefined, source + ' ' + feed)
          assert.equal(result.page.items.length, source === 'KW' ? 0 : 1)
          assert.ok(!JSON.stringify(result).includes('fixture-secret'))
          if (title) assert.equal(result.page.items[0].title, title)
          if (source === 'FA') {
            assert.equal(result.page.items[0].video, true)
            assert.equal(result.page.items[0].download, false)
            assert.ok(!JSON.stringify(result).includes('sample1234'))
          }
        }
      }
      const opened = app.waitForEvent('window')
      await act('website', source)
      const site = await opened
      await site.waitForURL('https://' + websites[source] + '/**')
      if (source === 'YY') assert.equal(new URL(site.url()).pathname, '/profile')
      const names = await (
        await app.browserWindow(site)
      ).evaluate(
        async (win, { source, stage }) => {
          const { cookies } = win.webContents.session
          const url = 'https://example.invalid/'
          if (stage === 'login') {
            await cookies.set({
              url,
              name: source,
              value: 'fixture',
              expirationDate: Date.now() / 1000 + 3600
            })
          }
          return (await cookies.get({ url })).map((c) => c.name)
        },
        { source, stage }
      )
      assert.deepEqual(names, [source])
      await site.close()
      assert.equal((await status()).find((a) => a.source === source).phase, state.phase)
    }
    await app.close()
    app = undefined
    console.log('PASS source sessions', stage)
  }
} finally {
  try {
    await app?.close()
  } finally {
    profile.remove()
  }
}
