import { answerPrompt } from '../helpers/decision.mjs'
import { checkDisclosure } from '../helpers/disclosure.mjs'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(), 'lm-next-'))
const script = join(dir, 'source.js')
const profile = join(dir, 'profile')
mkdirSync(profile)
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [],
    data: {
      tone: {
        id: 'tone',
        title: 'Test tone',
        artist: 'Fixture',
        album: 'Demo',
        duration: 8,
        source: 'NC',
        format: 'NC',
        remote: { id: '43' }
      },
      sample: {
        id: 'sample',
        title: 'Example',
        artist: 'Singer',
        album: 'Demo',
        duration: 180,
        source: 'NC',
        format: 'NC',
        remote: { id: '42' }
      }
    }
  })
)
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/next-shots')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
let app, w
// Xvfb can leave Chromium's screenshot compositor waiting after a relaunch.
// Capture the same WebContents without bringing the test window to the foreground.
async function screenshot(name) {
  await w.waitForFunction(() => document.fonts.status === 'loaded')
  const win = await app.browserWindow(w)
  const png = await win.evaluate(async (window) => {
    let timer
    try {
      const image = await Promise.race([
        window.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('Window capture timed out')), 18000)
        })
      ])
      if (image.isEmpty()) throw Error('Empty window capture')
      const pixels = image.resize({ width: 32, height: 24 }).toBitmap()
      if (!pixels.some((value, i) => value !== pixels[i % 4])) throw Error('Blank window capture')
      return image.toPNG().toString('base64')
    } finally {
      clearTimeout(timer)
    }
  })
  writeFileSync(join(shots, name), Buffer.from(png, 'base64'))
}

async function launch() {
  const binary = process.env.PACKAGED_EXE
  app = await electron.launch({
    executablePath: binary || undefined,
    args: [...(binary ? [] : [resolve('.')]), '--mute-audio', ...(process.env.CI ? ['--disable-gpu'] : [])],
    env,
    timeout: 45000
  })
  if (binary) {
    const info = await app.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      version: app.getVersion(),
      arch: process.arch,
      platform: process.platform
    }))
    assert.deepEqual(info, {
      packaged: true,
      version: process.env.EXPECTED_VERSION,
      arch: process.arch,
      platform: process.platform
    })
    delete env.LIGHTMUSIC_CONFIRM
  }
  w = await app.firstWindow()
  w.setDefaultTimeout(18000)
  await w.waitForSelector('main')
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ filePaths: [path], canceled: false })
  }, script)
}
const send = (type) => w.evaluate((type) => window.light.send({ type }), type)
const state = () => w.evaluate(() => window.light.initial())
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
try {
  await launch()
  writeFileSync(
    script,
    `/** @name Test Music
 * @version 1.2
 */
 if(typeof process!=='undefined'||typeof require!=='undefined'||globalThis.light)throw Error()
 const {on,send,request,EVENT_NAMES}=globalThis.lx
 on(EVENT_NAMES.request,async({source,action,info})=>{
  if(source!=='wy'||action!=='musicUrl'||info.type!=='128k')throw Error()
  if(info.musicInfo.songmid==='43'){
    const headers={ver:lx.version,'source-ver':lx.currentScriptInfo.version,tag:'test'}
    return new Promise((resolve,reject)=>request('http://8.8.8.8/resolve',{headers},(error,res)=>error?reject(error):resolve(res.body.url)))
  }
  if(info.musicInfo.songmid!=='42')throw Error()
  return new Promise((resolve,reject)=>request('https://api.example.org/resolve',{},(error,res)=>error?reject(error):resolve(res.body.url)))
 })
 request('https://127.0.0.1/',{},err=>{
  if(!err)throw Error()
  send(EVENT_NAMES.inited,{sources:{wy:{type:'music',actions:['musicUrl'],qualitys:['128k']}}})
 })`
  )
  assert.equal(await send('lxImport'), '')
  assert.deepEqual((await state()).lxSource, {
    name: 'Test Music',
    version: '1.2',
    enabled: true,
    providers: ['wy']
  })
  // Exercise the real light:// media handler with deterministic test-only HTTPS responses.
  const body = await app.evaluate(async ({ net }) => {
    const https = process.getBuiltinModule('node:https')
    const dns = process.getBuiltinModule('node:dns/promises')
    const { EventEmitter } = process.getBuiltinModule('node:events')
    const { Readable } = process.getBuiltinModule('node:stream')
    const { syncBuiltinESMExports } = process.getBuiltinModule('node:module')
    const request = https.request,
      lookup = dns.lookup
    try {
      dns.lookup = async () => ({ address: '8.8.8.8', family: 4 })
      https.request = (url, options) => {
        const req = new EventEmitter()
        req.end = () => {
          const audio = url.pathname === '/test.mp3' && options.headers.Range === 'bytes=0-'
          const text = audio ? 'ID3 fixture' : JSON.stringify({ url: 'https://media.example.org/test.mp3' })
          const res = Readable.from([Buffer.from(text)])
          res.headers = {
            'content-type': audio ? 'audio/mpeg' : 'application/json',
            'content-length': String(text.length)
          }
          res.statusCode = 200
          req.emit('response', res)
        }
        return req
      }
      syncBuiltinESMExports()
      const res = await net.fetch('light://media/sample', { headers: { Range: 'bytes=0-' } })
      return await res.text()
    } finally {
      https.request = request
      dns.lookup = lookup
      syncBuiltinESMExports()
    }
  })
  assert.equal(body, 'ID3 fixture')
  // The transport is mocked. Electron still has to resolve the URL through LX and
  // decode a known 440 Hz tone through the real media handler and player.
  await app.evaluate(() => {
    const http = process.getBuiltinModule('node:http')
    const { EventEmitter } = process.getBuiltinModule('node:events')
    const { Readable } = process.getBuiltinModule('node:stream')
    const { syncBuiltinESMExports } = process.getBuiltinModule('node:module')
    const rate = 16000
    const wave = Buffer.alloc(44 + rate * 2 * 8)
    wave.write('RIFF', 0)
    wave.writeUInt32LE(wave.length - 8, 4)
    wave.write('WAVEfmt ', 8)
    wave.writeUInt32LE(16, 16)
    wave.writeUInt16LE(1, 20)
    wave.writeUInt16LE(1, 22)
    wave.writeUInt32LE(rate, 24)
    wave.writeUInt32LE(rate * 2, 28)
    wave.writeUInt16LE(2, 32)
    wave.writeUInt16LE(16, 34)
    wave.write('data', 36)
    wave.writeUInt32LE(wave.length - 44, 40)
    for (let i = 0; i < rate * 8; i++)
      wave.writeInt16LE(Math.round(12000 * Math.sin((2 * Math.PI * 440 * i) / rate)), 44 + i * 2)
    const original = http.request
    globalThis.restoreLxHttp = () => {
      http.request = original
      syncBuiltinESMExports()
    }
    http.request = (url, options) => {
      const req = new EventEmitter()
      req.end = () => {
        const api =
          url.href === 'http://8.8.8.8/resolve' &&
          ['test', 'second', 'third'].includes(options.headers.tag) &&
          options.headers['source-ver'] === '1.2' &&
          options.headers.ver === '2.0.0'
        if (api) (globalThis.seenSources ??= []).push([Date.now(), options.headers.tag])
        const music = url.href === 'http://1.1.1.1/tone.wav'
        if (!music && !api) return req.emit('error', Error('Unexpected LX request'))
        const data = music ? wave : Buffer.from(JSON.stringify({ url: 'http://1.1.1.1/tone.wav' }))
        const res = Readable.from([data])
        res.headers = {
          'content-type': music ? 'audio/wav' : 'application/json',
          'content-length': String(data.length)
        }
        res.statusCode = 200
        req.emit('response', res)
      }
      return req
    }
    syncBuiltinESMExports()
  })
  try {
    const session = (await state()).session
    await w.evaluate(() => window.light.send({ type: 'play', ids: ['tone'] }))
    await w.waitForFunction((previous) => {
      const { session, clock, peak } = document.querySelector('#audio-system').dataset
      return Number(session) !== previous && Number(clock) > 2 && Math.abs(Number(peak) - 440) < 55
    }, session)
    const proof = await w.evaluate(() => ({ ...document.querySelector('#audio-system').dataset }))
    const playing = await state()
    assert.deepEqual(playing.lxPlayback, { name: 'Test Music', used: true })
    assert.equal(playing.session, Number(proof.session))
    assert.equal(playing.queue.find((entry) => entry.key === playing.current)?.id, 'tone')
    assert.ok(playing.playing && !playing.error && !playing.actualSource)
    console.log('PASS HTTP IPv4 LX audio fixture', proof.clock, 's', proof.peak, 'Hz')
    const other = join(dir, 'other.js')
    const third = join(dir, 'third.js')
    const source = readFileSync(script, 'utf8')
    writeFileSync(other, source.replace('Test Music', 'Second').replace("tag:'test'", "tag:'second'"))
    writeFileSync(third, source.replace('Test Music', 'Third').replace("tag:'test'", "tag:'third'"))
    await app.evaluate(
      ({ dialog }, files) => {
        dialog.showOpenDialog = async () => ({ filePaths: files, canceled: false })
      },
      [other, third, other]
    )
    assert.equal(await send('lxImport'), '')
    const st = await state()
    assert.equal(st.lxSources.length, 3)
    assert.equal(st.lxSource.name, 'Second')
    async function expectPlaying(label, prev, tag) {
      let records
      const until = Date.now() + 8500
      while (Date.now() < until) {
        const s = await state()
        const { session, clock, peak } = await w.evaluate(() => ({
          ...document.querySelector('#audio-system').dataset
        }))
        records = await app.evaluate(() => globalThis.seenSources)
        if (
          records?.at(-1)?.[1] === tag &&
          s.lxPlayback?.name === label &&
          s.lxPlayback.used &&
          s.session > prev &&
          Number(session) === s.session &&
          Number(clock) > 1.7 &&
          Math.abs(Number(peak) - 440) < 55 &&
          s.playing
        )
          break
        await w.waitForTimeout(120)
      }
      console.log(
        'requests',
        records?.map((x) => x[1]),
        (await state()).lxPlayback
      )
      assert.equal(records?.at(-1)?.[1], tag)
      assert.ok(Date.now() < until)
      const s = await state()
      assert.equal(s.current, playing.current)
      console.log('PASS live LX switch to', label, 'at', s.time, s.session)
      return s.session
    }
    let last = await expectPlaying('Second', playing.session, 'second')
    for (const [index, label, tag] of [
      [2, 'Third', 'third'],
      [0, 'Test Music', 'test']
    ]) {
      assert.equal(
        await w.evaluate((id) => window.light.send({ type: 'lxSelect', id }), st.lxSources[index].id),
        ''
      )
      last = await expectPlaying(label, last, tag)
    }
    for (const { id } of st.lxSources.slice(1))
      assert.equal(await w.evaluate((id) => window.light.send({ type: 'lxDelete', id }), id), '')
    assert.equal((await state()).lxSources.length, 1)
    assert.equal((await state()).session, last)
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ filePaths: [path], canceled: false })
    }, script)
    await send('toggle')
  } finally {
    await app.evaluate(() => globalThis.restoreLxHttp())
  }
  await click('设置')
  await w.locator('.pref-grid nav').getByText('关于', { exact: true }).click()
  await w.locator('.about-music').waitFor()
  await w.waitForTimeout(500)
  await screenshot('about.png')
  await w.locator('.pref-grid nav').getByText('音源', { exact: true }).click()
  await w.locator('.lx-current').waitFor()
  await screenshot('lx.png')
  await send('lxToggle')
  assert.equal((await state()).lxSource.enabled, false)
  await app.close()
  // Recreate a single-source 0.19.1 profile to exercise migration on startup.
  const storage = join(profile, 'lx-source.json')
  const first = JSON.parse(readFileSync(storage, 'utf8')).scripts[0]
  writeFileSync(storage, JSON.stringify(first))
  await launch()
  assert.equal((await state()).lxSource.enabled, false)
  writeFileSync(script, 'throw Error("bad source")')
  assert.ok(await send('lxImport'))
  assert.equal((await state()).lxSource.name, 'Test Music')
  writeFileSync(script, 'void 0')
  const timeout = Date.now()
  assert.ok(
    await Promise.race([
      send('lxImport'),
      new Promise((_, reject) => setTimeout(() => reject(Error('hanging script')), 9500).unref())
    ])
  )
  assert.ok(Date.now() - timeout < 9000)
  // Exercise an integrity-checking script and a mirror race without fetching external code.
  const fixture = `/** @name Mirror 🌾
 * @version 1
 */
 const {on,send,request,EVENT_NAMES,utils,currentScriptInfo}=lx
 on(EVENT_NAMES.request,async()=>{ throw Error() })
 const mirror=path=>new Promise((resolve,reject)=>{
   request('https://lx.example.org/'+path,{},(error,response)=>error?reject(error):resolve(response.body))
 })
 Promise.any([mirror('slow'),mirror('fast')]).then(({hash})=>{
   if(hash!==utils.crypto.md5(currentScriptInfo.rawScript.trim()))throw Error('Checksum mismatch')
   send(EVENT_NAMES.inited,{sources:{kw:{type:'music',actions:['musicUrl'],qualitys:['128k']}}})
 })
`
  await app.evaluate((_, script) => {
    const https = process.getBuiltinModule('node:https')
    const dns = process.getBuiltinModule('node:dns/promises')
    const { EventEmitter } = process.getBuiltinModule('node:events')
    const { Readable } = process.getBuiltinModule('node:stream')
    const { syncBuiltinESMExports } = process.getBuiltinModule('node:module')
    const hash = process
      .getBuiltinModule('node:crypto')
      .createHash('md5')
      .update(script.trim())
      .digest('hex')
    const request = https.request,
      lookup = dns.lookup
    dns.lookup = (host, ...args) =>
      host === 'lx.example.org' ? Promise.resolve({ address: '8.8.8.8', family: 4 }) : lookup(host, ...args)
    https.request = (url, options, ...args) => {
      if (url.hostname !== 'lx.example.org') return request(url, options, ...args)
      const req = new EventEmitter()
      req.end = () => {
        if (url.pathname === '/slow') {
          options.signal.addEventListener('abort', () => req.emit('error', Error('aborted')), {
            once: true
          })
          return
        }
        const text =
          url.pathname === '/fast'
            ? JSON.stringify({ hash })
            : url.pathname === '/page.js'
              ? '<!DOCTYPE html>Not a script'
              : script
        const res = Readable.from([Buffer.from(text)])
        res.headers = { 'content-type': 'text/plain' }
        res.statusCode = 200
        req.emit('response', res)
      }
      return req
    }
    syncBuiltinESMExports()
  }, fixture)
  await click('设置')
  await w.locator('.pref-grid nav').getByText('音源', { exact: true }).click()
  const panel = w.locator('.lx-panel')
  await panel.getByRole('button', { name: '链接导入' }).click()
  const field = panel.getByRole('textbox', { name: '音源链接' })
  const submit = panel.getByRole('button', { name: '导入并启用' })
  assert.equal(await submit.isDisabled(), true)
  await field.fill('https://lx.example.org/page.js')
  await submit.click()
  await panel.getByRole('alert').waitFor()
  assert.match(await panel.getByRole('alert').textContent(), /网页/)
  assert.equal((await state()).lxSource.enabled, false)
  await field.fill('https://lx.example.org/source.js?token=secret')
  await field.press('Enter')
  await panel
    .locator('.lx-current')
    .getByText(/Mirror 🌾/)
    .waitFor()
  assert.deepEqual((await state()).lxSource, {
    name: 'Mirror 🌾',
    version: '1',
    enabled: true,
    providers: ['kw']
  })
  const saved = readFileSync(join(profile, 'lx-source.json'), 'utf8')
  assert.ok(!saved.includes('token=secret'))
  assert.equal(JSON.parse(saved).scripts[1].meta.rawScript, fixture)
  assert.equal((await state()).lxSources.length, 2)
  assert.ok(!JSON.stringify((await state()).lxSources).includes('rawScript'))
  assert.equal(await panel.locator('.lx-choose[aria-pressed="true"]').count(), 1)
  await panel.locator('.lx-current button').click()
  await panel.locator('.lx-current[data-active="false"]').waitFor()
  assert.equal(await panel.locator('.lx-choose[aria-pressed="true"]').count(), 0)
  await panel.locator('.lx-current button').click()
  await panel.locator('.lx-current[data-active="true"]').waitFor()
  await w.locator('.pref-page').evaluate((el) => el.scrollTo(0, 0))
  await screenshot('sources-library.png')
  const search = panel.getByRole('textbox', { name: '搜索音源' })
  await search.fill('酷我')
  assert.equal(await panel.locator('.lx-entry').count(), 1)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await checkDisclosure(panel.locator('.lx-record'), '.lx-entry [aria-expanded]', '.disclosure')
  await panel.locator('.lx-entry').click({ button: 'right' })
  for (const name of ['重新校验', '导出脚本', '移除'])
    await w.getByRole('menuitem', { name, exact: true }).waitFor()
  await w.getByRole('menuitem', { name: '查看详情', exact: true }).click()
  await panel.locator('.lx-tiers').getByText('128K').waitFor()
  await panel.getByRole('button', { name: '重新校验' }).click()
  await panel
    .locator('.lx-message')
    .filter({ hasText: /初始化成功/ })
    .waitFor()
  const exportFile = join(dir, 'export.js')
  const backup = join(dir, 'sources.json')
  await app.evaluate(
    ({ dialog }, { exportFile, backup }) => {
      dialog.showSaveDialog = async (_w, opts) => ({
        filePath: opts.defaultPath.endsWith('.js') ? exportFile : backup,
        canceled: false
      })
    },
    { exportFile, backup }
  )
  await panel.getByRole('button', { name: '导出脚本' }).click()
  await panel.locator('.lx-message').filter({ hasText: '已导出 1' }).waitFor()
  assert.equal(readFileSync(exportFile, 'utf8'), fixture)
  await panel.getByRole('button', { name: '导出全部' }).click()
  await panel.locator('.lx-message').filter({ hasText: '已导出 2' }).waitFor()
  assert.equal(JSON.parse(readFileSync(backup, 'utf8')).scripts.length, 2)
  await search.fill('')
  const goodFile = join(dir, 'batch.js')
  const bom = '\uFEFF' + sourceForBatch()
  function sourceForBatch() {
    return `/** @name Batch */
    lx.on('request',()=>Promise.reject(Error()))
    lx.send('inited',{sources:{kw:{type:'music',actions:['musicUrl'],qualitys:['320k']}}})`
  }
  writeFileSync(goodFile, bom)
  const invalid = join(dir, 'bad.js')
  writeFileSync(invalid, '<html>bad</html>')
  await app.evaluate(
    ({ dialog }, filePaths) => {
      dialog.showOpenDialog = async () => ({ filePaths, canceled: false })
    },
    [invalid, goodFile, goodFile]
  )
  await panel.locator('.lx-auto').click()
  await panel.getByRole('button', { name: '导入文件' }).click()
  await panel.getByRole('alert').filter({ hasText: 'bad.js' }).waitFor()
  assert.equal((await state()).lxSource.name, 'Mirror 🌾')
  assert.equal((await state()).lxSources.length, 3)
  await panel.getByRole('button', { name: '管理 Batch' }).click()
  await panel.getByRole('button', { name: '导出脚本' }).click()
  await panel.locator('.lx-message').filter({ hasText: '已导出 1' }).waitFor()
  assert.equal(readFileSync(exportFile, 'utf8'), bom)
  await panel.getByRole('button', { name: '移除', exact: true }).click()
  await answerPrompt(w, 'audio', 'cancel')
  await panel.getByRole('button', { name: '移除', exact: true }).click()
  await answerPrompt(w, 'audio')
  await panel.getByRole('button', { name: '管理 Batch' }).waitFor({ state: 'detached' })
  console.log(
    'PASS LX verification, filtering, per-source and library export, partial failures, duplicate, BOM and inactive import'
  )
  await panel.getByRole('button', { name: /Test Music.*切换使用/ }).click()
  await panel
    .locator('.lx-current')
    .getByText(/Test Music/)
    .waitFor()
  assert.equal((await state()).lxSource.enabled, true)
  await app.close()
  await launch()
  assert.equal((await state()).lxSource.name, 'Test Music')
  const second = (await state()).lxSources[1]
  await w.evaluate((id) => window.light.send({ type: 'lxSelect', id }), second.id)
  assert.equal((await state()).lxSource.name, 'Mirror 🌾')
  await send('lxRemove')
  assert.equal((await state()).lxSource.enabled, false)
  assert.equal((await state()).lxSources.length, 1)
  await send('lxRemove')
  assert.equal((await state()).lxSource, undefined)
  assert.ok(!existsSync(join(profile, 'lx-source.json')))
  console.log(
    'PASS LX file and URL import, MD5, concurrent mirrors, isolation, blocked local network, disable, restore, invalid replacement, timeout, removal and About'
  )
} finally {
  await app?.close()
}
