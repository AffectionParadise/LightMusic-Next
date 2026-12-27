import { clickGlyph } from '../helpers/icon-target.mjs'
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

const profile = mkdtempSync(join(tmpdir(), 'lm-connect-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids: [] },
      { id: 'liked', title: '我喜欢', kind: 'collection', ids: [] }
    ],
    queue: [],
    prefs: { autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false }
  })
)
const launch = () => electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
async function listen(server) {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  return server.address().port
}
const wait = async (fn) => {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return
    await delay(70)
  }
  throw Error('State did not settle: ' + fn)
}
const ports = Array.from({ length: 3 }, () => createServer())
const [obsPort, lyricsPort, stagePort] = await Promise.all(ports.map(listen))
ports[0].close()
ports[2].close()
const local = (port) => 'http://127.0.0.1:' + port
const lyricUrl = local(lyricsPort) + '/v1/lyric'
let settings = {
  schemaVersion: 1,
  data: {
    visualizerMode: 'tune',
    visualizerOpacity: 0.73,
    lyricsFontScale: 1.16,
    showSubtitleTranslation: false,
    followSystemTheme: true
  }
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname
  const reply = (data) => {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(data))
  }
  if (path === '/service-status') return reply({ data: { player_support: ['demo'] } })
  if (path.startsWith('/rest/')) {
    const q = url.searchParams
    const auth =
      q.get('t') ===
      createHash('md5')
        .update('offline-test' + q.get('s'))
        .digest('hex')
    if (!auth) return reply({ 'subsonic-response': { status: 'failed' } })
    if (path === '/rest/download.view') {
      const bytes = Buffer.alloc(44 + 32000)
      bytes.write('RIFF')
      bytes.writeUInt32LE(bytes.length - 8, 4)
      bytes.write('WAVEfmt ', 8)
      bytes.writeUInt32LE(16, 16)
      bytes.writeUInt16LE(1, 20)
      bytes.writeUInt16LE(1, 22)
      bytes.writeUInt32LE(8000, 24)
      bytes.writeUInt32LE(16000, 28)
      bytes.writeUInt16LE(2, 32)
      bytes.writeUInt16LE(16, 34)
      bytes.write('data', 36)
      bytes.writeUInt32LE(32000, 40)
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': bytes.length })
      return res.end(bytes)
    }
    return reply({
      'subsonic-response': {
        status: 'ok',
        searchResult3: { song: [{ title: 'Studio demo', artist: 'Local', id: 'song1', duration: 2 }] }
      }
    })
  }
  if (req.headers.authorization !== 'Bearer offline-test') {
    res.writeHead(401)
    return res.end()
  }
  if (path === '/health') return reply({ ok: true })
  if (path === '/settings') {
    if (req.method === 'PUT') {
      let body = ''
      for await (const chunk of req) body += chunk
      settings = JSON.parse(body)
    }
    return reply(settings)
  }
  res.writeHead(404)
  res.end()
})
const sockets = new Map()
server.on('upgrade', (req, socket) => {
  const key = createHash('sha1')
    .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64')
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' +
      key +
      '\r\n\r\n'
  )
  sockets.set(req.url, socket)
  socket.on('data', (buf) => {
    if ((buf[0] & 15) === 8) socket.end(Buffer.from([136, 0]))
  })
  socket.on('error', () => {})
  socket.on('close', () => {
    if (sockets.get(req.url) === socket) sockets.delete(req.url)
  })
})
const push = (path, value) => {
  const bytes = Buffer.from(JSON.stringify(value))
  const header =
    bytes.length < 126
      ? Buffer.from([129, bytes.length])
      : Buffer.from([129, 126, bytes.length >> 8, bytes.length & 255])
  sockets.get(path).write(Buffer.concat([header, bytes]))
}
const port = await listen(server)
const address = local(port)
const errors = []
let app
try {
  app = await launch()
  let page = await app.firstWindow()
  const send = (action) => page.evaluate((a) => window.light.integration(a), action)
  const config = (patch) => send({ type: 'configure', patch })
  const status = () => send({ type: 'status' })
  const ready = async (...ids) =>
    wait(async () => {
      const v = await status()
      return ids.every((id) => v.services[id] === 'active')
    })
  const lyrics = async () => (await fetch(lyricUrl)).json()
  page.setDefaultTimeout(6000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const field = page.locator('.pref-search input')
  await field.fill('OBS')
  await page.locator('.pref-results button').filter({ hasText: 'OBS 浏览器源' }).first().click()
  const panel = page.locator('.pref-page[data-page=connections]')
  await panel.waitFor()
  assert.equal((await status()).services.obs, 'off')
  assert.equal((await config({ obsPort: 65536 })).error, 'invalid')
  assert.equal((await config({ obsPort: 0, lyrics: true })).config.lyrics, false)
  assert.equal((await config({ other: true })).error, 'invalid')
  assert.equal((await config({ source: 'invalid' })).error, 'invalid')
  await config({ lyricsPort, obsPort, stagePort, capPort: port, nowPort: port })
  const shot = async (name) => {
    if (!process.env.LIGHTMUSIC_SHOTS) return
    await page.mouse.move(1, 1)
    await page.waitForTimeout(400)
    await page
      .locator('.settings .dialog')
      .screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, name + '.png'), scale: 'css' })
  }
  await page.locator('.pref-anchors button').first().click()
  await shot('connections')
  await page.getByRole('checkbox', { name: 'OBS 浏览器源', exact: true }).check()
  await ready('obs')
  await page.locator('[data-connection=obs] .cx-url [data-icon=copyUrl]').waitFor()
  await page.locator('[data-connection=obs] .cx-url [data-icon=rotateToken]').waitFor()
  const editor=page.locator('[data-connection=obs] .cx-art')
  const assetsToggle=editor.getByRole('button',{name:'直播图片与表情'})
  await assetsToggle.click()
  const fake=await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.testCss=value}}})
    const canvas=document.createElement('canvas')
    canvas.width=16
    canvas.height=16
    canvas.getContext('2d').fillRect(0,0,16,16)
    return canvas.toDataURL().split(',')[1]
  })
  const select=async(label,data)=>{
    const picker=page.waitForEvent('filechooser')
    await editor.getByRole('button',{name:label+' · 0'}).click()
    await (await picker).setFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})
  }
  await select('背景','AQID')
  await editor.getByText(/图片无法读取/).waitFor()
  for(const name of ['背景','人物','头像','表情']){
    await select(name,fake)
    await editor.getByRole('button',{name:name+' · 1'}).waitFor()
  }
  assert.ok(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await editor.getByRole('button',{name:'复制素材 CSS'}).click()
  await editor.getByText(/已复制，请粘贴/).waitFor()
  const css=await page.evaluate(()=>{
    const css=window.testCss
    delete window.testCss
    Reflect.deleteProperty(navigator,'clipboard')
    return css
  })
  assert.equal(css.match(/--folia-obs-/g)?.length,4)
  assert.doesNotMatch(css,/fixture|blob:|https?:|file:/)
  await editor.getByRole('button',{name:'清空选择'}).click()
  assert.equal(await editor.getByRole('button',{name:'复制素材 CSS'}).isDisabled(),true)
  await assetsToggle.click()
  await page.getByRole('button', { name: '当前与下一行', exact: true }).click()
  await wait(async () => (await status()).config.layout === 'pair')
  await shot('connections-obs')
  await config({ lyrics: true, stage: true })
  await wait(async () => (await status()).services.lyrics === 'occupied')
  ports[1].close()
  await send({ type: 'retry', target: 'lyrics' })
  await ready('lyrics', 'stage')
  assert.equal(await lyrics(), null)
  assert.equal((await fetch(lyricUrl, { headers: { Origin: 'https://example.org' } })).status, 403)
  const read = () => JSON.parse(readFileSync(join(profile, 'connections.json'), 'utf8'))
  const api = (path, body, key = read().keys.stage) =>
    fetch(local(stagePort) + '/stage/' + path, {
      method: body ? 'POST' : 'DELETE',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    })
  const input = {
    title: '晚风',
    artist: '星河乐队',
    durationMs: 125000,
    positionMs: 1100,
    paused: true,
    lyricSource: {
      type: 'local',
      lrcContent: '[00:00.00]沿着河岸走\n[00:03.00]等待风起',
      tLrcContent: '[00:00.00]By the river\n[00:03.00]Waiting for the wind'
    }
  }
  assert.equal((await api('lyrics', input, 'invalid')).status, 401)
  assert.equal((await api('lyrics/clock', { positionMs: -1 })).status, 400)
  assert.equal((await api('lyrics', input)).status, 200)
  assert.equal((await lyrics()).lines[0].translation, 'By the river')
  assert.equal((await status()).line, '沿着河岸走')
  await config({ translations: false })
  assert.equal((await lyrics()).lines[0].translation, undefined)
  await page.evaluate(() => window.light.send({ type: 'settings', patch: { backgroundThrottling: true } }))
  const throttled = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().includes('renderer/index.html'))
        .webContents.getBackgroundThrottling()
    )
  await config({ keepMotion: true })
  assert.equal(await throttled(), true)
  const preview = app.waitForEvent('window')
  await clickGlyph(page, page.getByRole('button', { name: '打开实时预览' }), 'svg')
  const obs = await preview
  obs.setDefaultTimeout(6000)
  obs.on('pageerror', (e) => errors.push(e.message))
  await obs.getByText('沿着河岸走', { exact: true }).waitFor()
  assert.equal(await obs.locator('footer').innerText(), '等待风起')
  const card=obs.locator('#song-card')
  const display=(patch)=>page.evaluate(patch=>window.light.send({type:'settings',patch}),patch)
  assert.equal(await card.isVisible(),false)
  await display({cardMode:'always',cardInObs:true,cardX:25,cardY:30})
  await card.waitFor()
  assert.match(await card.innerText(),/晚风.*星河乐队/)
  assert.equal(await card.evaluate(el=>el.style.left),'25%')
  assert.equal(await card.evaluate(el=>el.style.top),'30%')
  assert.equal(await obs.locator('header').textContent(),'')
  await display({cardMode:'timed',cardSeconds:1,cardX:32})
  await obs.waitForFunction(()=>document.querySelector('#song-card').style.left==='32%')
  await card.waitFor({state:'hidden'})
  await display({cardMode:'off',cardInObs:false})
  await wait(async()=> (await obs.locator('header').textContent()).includes('晚风'))
  console.log('PASS OBS card position, timeout and label restoration')
  assert.equal((await status()).clients, 1)
  await page.waitForFunction(() => document.querySelector('.cx-monitor b')?.textContent === '沿着河岸走')
  assert.equal(await throttled(), false)
  await page.locator('.pref-anchors button').first().click()
  await shot('connections-live')
  await api('lyrics/clock', { paused: true, positionMs: 3500 })
  await wait(async () => (await obs.locator('section').innerText()) === '等待风起')
  await config({ delay: 1000 })
  await wait(async () => (await obs.locator('section').innerText()) === '沿着河岸走')
  await config({ hidePaused: true })
  await wait(async () => await obs.locator('body').evaluate((el) => getComputedStyle(el).opacity === '0'))
  await config({ hidePaused: false, delay: 0 })
  console.log(
    'PASS settings search, local-only lyric API, port conflict, translated lyrics, OBS preview and clock'
  )

  const login = (target, secret = 'offline-test') =>
    send({ type: 'connect', target, address, username: 'local', secret, remember: false })
  assert.equal((await login('navidrome', 'incorrect')).error, 'auth')
  const linked = await login('navidrome')
  assert.equal(linked.accounts.navidrome.items[0].title, 'Studio demo')
  assert.ok(!JSON.stringify(linked).includes('offline-test'))
  assert.equal((await send({ type: 'import', value: 'song1' })).notice, 'imported')
  assert.equal(
    await page.evaluate(async () =>
      Object.values((await window.light.initial()).tracks).some(
        (item) => item.title === 'Studio demo' && item.duration > 0
      )
    ),
    true
  )
  assert.ok(!(await login('sync')).error)
  const pull = send({ type: 'pull' })
  await page.locator('.decision-actions [data-answer=confirm]').click()
  assert.equal((await pull).notice, 'synced')
  const prefs = await page.evaluate(async () => (await window.light.initial()).prefs)
  assert.equal(prefs.style, 'tune')
  assert.equal(prefs.foliaProfiles.tune.opacity, 0.73)
  const upload = send({ type: 'push' })
  await page.locator('.decision-actions [data-answer=confirm]').click()
  assert.equal((await upload).notice, 'synced')
  assert.equal(settings.data.followSystemTheme, true)
  assert.equal(settings.data.lyricsFontScale, 1.16)
  await obs.addStyleTag({content:css})
  await config({ layout: 'folia', obsPalette:'custom', obsAccent:'#553311', obsBackground:'#012345', transparent:false })
  await wait(()=>obs.evaluate(()=>getComputedStyle(document.body).backgroundColor==='rgb(1, 35, 69)'))
  const stage = obs.frameLocator('iframe').locator('#stage')
  await obs.locator('iframe[aria-label="Folia"]:not([title])').waitFor({ state: 'attached' })
  await stage.locator(':scope > *').first().waitFor({ state: 'attached' })
  assert.ok(await stage.evaluate(el=>getComputedStyle(el).backgroundImage.includes('data:image/jpeg;base64,')))
  console.log('PASS four OBS asset classes, invalid image retry, CSS, clear and browser-source background')
  await wait(
    async () =>
      await stage.evaluate(
        (el) => el.querySelector('canvas,svg') !== null || el.innerText.trim().length > 0
      )
  )
  console.log(
    'PASS Navidrome authentication and audio import, visual settings transfer and live Folia stage'
  )
  await config({ obsPalette:'cover', transparent:true })
  await wait(()=>page.evaluate(async()=>(await window.light.initial()).obsCoverRequested===true))
  await wait(()=>obs.evaluate(()=>getComputedStyle(document.body).backgroundColor==='rgba(0, 0, 0, 0)'))
  await config({ obsPalette:'follow' })
  await wait(()=>page.evaluate(async()=>!(await window.light.initial()).obsCoverRequested))
  console.log('PASS OBS custom stage background, transparency, cover request and reset')
  const original = read().keys
  await send({ type: 'rotate', target: 'obs' })
  await ready('obs')
  assert.equal((await status()).clients, 0)
  assert.equal(await throttled(), true)
  assert.equal((await fetch(local(obsPort) + '/events?key=' + original.obs)).status, 401)
  await send({ type: 'rotate', target: 'stage' })
  await ready('stage')
  assert.equal((await api('lyrics', input, original.stage)).status, 401)
  assert.equal((await api('lyrics', input)).status, 200)
  assert.equal((await api('state')).status, 200)
  assert.equal((await status()).external, false)
  await config({ source: 'now' })
  const now = '/api/ws/lyric'
  await wait(() => sockets.has(now))
  push(now, { event: 'Track', data: { title: 'Now', author: 'Test', duration: 61 } })
  push(now, { event: 'Lyric', data: { lrc: '[00:00]First\n[00:05]Second' } })
  push(now, { event: 'PlayerPauseState', data: { isPaused: true, seekbarCurrentPosition: 6000 } })
  await wait(async () => (await status()).line === 'Second')
  sockets.get(now).destroy()
  await wait(async () => (await status()).services.stage === 'failed')
  await wait(async () => (await status()).services.stage === 'active')
  await config({ source: 'cap', player: 'demo', sticky: true, words: true })
  const cap = '/demo/ws'
  await wait(() => sockets.has(cap))
  push(cap, { type: 'song_info_update', data: { name: 'Cap', singer: 'Local' } })
  push(cap, {
    type: 'all_lyrics',
    data: {
      position: 4,
      duration: 60,
      lyrics: [
        {
          play_time: 1,
          timestamp: 5,
          text: 'PlayerCap line',
          text_detailed: { words: [{ play_time: 1, timestamp: 5, text: 'PlayerCap', duration: 1.4 }] }
        }
      ]
    }
  })
  await wait(async () => (await status()).line === 'PlayerCap line')
  assert.equal((await lyrics()).lines[0].words[0].startTime, 1)
  await config({ words: false })
  assert.equal((await lyrics()).lines[0].words.length, 0)
  assert.ok((await status()).players.includes('demo'))
  push(cap, { type: 'player_clear' })
  await delay(120)
  assert.equal((await status()).line, 'PlayerCap line')
  console.log(
    'PASS token rotation, Now Playing reconnect, PlayerCap service status, timestamps and sticky mode'
  )
  await config({ stage: false, layout: 'line', obs: false })
  await page.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'en', reduce: true } })
  )
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().includes('index.html'))
      .setSize(710, 540)
  )
  await page.locator('.cx[data-connection=lyrics] .cx-url').waitFor()
  await page.waitForTimeout(550)
  assert.deepEqual(
    await page
      .locator('.cx')
      .evaluateAll((nodes) =>
        nodes.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.dataset.connection)
      ),
    []
  )
  await shot('connections-small')
  assert.deepEqual(errors, [])
  await app.close()
  app = await launch()
  page = await app.firstWindow()
  await page.waitForFunction(() => !!window.light)
  await ready('lyrics')
  assert.equal((await status()).accounts.navidrome.host, undefined)
  assert.equal((await status()).config.obs, false)
  await config({ lyrics: false })
  await assert.rejects(fetch(lyricUrl))
  console.log('PASS compact English layout, restart, session-only accounts and listener shutdown')
} finally {
  await app?.close().catch(() => {})
  for (const s of sockets.values()) s.destroy()
  for (const server of ports) server.close()
  server.closeAllConnections()
  server.close()
}
