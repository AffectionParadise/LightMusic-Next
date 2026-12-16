import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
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
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/next-shots')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
let app, w
async function launch() {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  w = await app.firstWindow()
  w.setDefaultTimeout(8000)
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
  if(source!=='wy'||action!=='musicUrl'||info.type!=='128k'||info.musicInfo.songmid!=='42')throw Error()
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
  await click('设置')
  await w.locator('.pref-grid nav').getByText('关于', { exact: true }).click()
  await w.locator('.about-music').waitFor()
  await w.waitForTimeout(500)
  await w.screenshot({ path: join(shots, 'about.png') })
  await w.locator('.pref-grid nav').getByText('播放', { exact: true }).click()
  await w.locator('.lx-panel').scrollIntoViewIfNeeded()
  await w.screenshot({ path: join(shots, 'lx.png') })
  await send('lxToggle')
  assert.equal((await state()).lxSource.enabled, false)
  await app.close()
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
  await send('lxRemove')
  assert.equal((await state()).lxSource, undefined)
  assert.ok(!existsSync(join(profile, 'lx-source.json')))
  console.log(
    'PASS LX import, isolation, blocked local network, disable, restore, invalid replacement, timeout, removal and About'
  )
} finally {
  await app?.close()
}
