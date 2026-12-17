import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import core from 'fonteditor-core'
import { deflateSync } from 'node:zlib'
const dir = mkdtempSync(join(tmpdir(), 'lm-fonts-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: join(dir, 'profile'), LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const path = resolve('resources/fonts/MiSans-Demibold.ttf')
const data = new Uint8Array(readFileSync(path)).buffer
const files = [path, resolve('resources/fonts/SourceHanSansCN-Medium.otf')]
const create = (name, bytes) => {
  const file = join(dir, name)
  writeFileSync(file, typeof bytes === 'string' ? bytes : new Uint8Array(bytes))
  files.push(file)
}
// Build a single-face OpenType collection from the bundled CFF font.
const otf = readFileSync(files[1])
for (let t = 0; t < otf.readUInt16BE(4); t++) {
  const off = 12 + t * 16 + 8
  otf.writeUInt32BE(otf.readUInt32BE(off) + 16, off)
}
const header = Buffer.alloc(16)
header.write('ttcf')
header.writeUInt32BE(0x10000, 4)
header.writeUInt32BE(1, 8)
header.writeUInt32BE(16, 12)
create('CFF.otc', Buffer.concat([header, otf]))
create('valid.woff', core.ttf2woff(data.slice(0), { deflate: (x) => deflateSync(Buffer.from(x)) }))
create('valid.eot', core.ttf2eot(data.slice(0)))
create(
  'valid.svg',
  '<svg xmlns="http://www.w3.org/2000/svg"><defs><font id="Fixture" horiz-adv-x="512"><font-face font-family="Fixture" units-per-em="1024" ascent="850" descent="-174"/><missing-glyph/><glyph glyph-name="A" unicode="A" d="M0 0L200 500L450 0Z"/></font></defs></svg>'
)
const folia = resolve('out/folia/assets')
const woff2 = readdirSync(folia).find((x) => x.endsWith('.woff2'))
if (woff2) files.push(join(folia, woff2))
const ttc = join(process.env.SystemRoot || dir, 'Fonts/cambria.ttc')
if (existsSync(ttc)) {
  files.push(ttc)
  create('duplicate.ttc', readFileSync(ttc))
}
const classic = Buffer.alloc(4 + data.byteLength + 256 + 60)
const map = classic.length - 60
classic.writeUInt32BE(256)
classic.writeUInt32BE(map, 4)
classic.writeUInt32BE(data.byteLength + 4, 8)
classic.writeUInt32BE(60, 12)
classic.writeUInt32BE(data.byteLength, 256)
Buffer.from(data).copy(classic, 260)
classic.writeUInt16BE(28, map + 24)
classic.write('sfnt', map + 30)
classic.writeUInt16BE(10, map + 36)
create('legacy.dfont', classic)
create('broken.ttf', 'Not a font file!')
files.push(path)
let app, w
async function launch() {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  w = await app.firstWindow()
  w.setDefaultTimeout(15000)
  await w.waitForSelector('main')
}
const send = (type) => w.evaluate((type) => window.light.send({ type }), type)
const read = () => w.evaluate(() => window.light.initial())
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
async function open() {
  await click('设置')
  await w.locator('.pref-anchors').getByText('字体', { exact: true }).click()
  await w.waitForTimeout(400)
}
try {
  await launch()
  await open()
  await w.locator('.type-toolbar button').nth(1).click()
  await w.locator('.type-item').first().waitFor()
  const count = await w.locator('.type-item').count()
  const first = await w.locator('.type-name').first().innerText()
  console.log('System families', count)
  await w.getByRole('textbox', { name: '搜索字体' }).fill(first)
  await w.locator('.type-item').first().getByText('界面', { exact: true }).click()
  assert.equal((await read()).prefs.uiFont, 'local:' + first)
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async () => ({ filePaths, canceled: false })
  }, files)
  await click('导入字体')
  await w
    .locator('.type-library [role=status]')
    .filter({ hasText: /broken|无法读取/ })
    .waitFor({ timeout: 50000 })
  const note = await w.locator('.type-library [role=status]').innerText()
  console.log(note)
  assert.match(note, /broken/)
  assert.equal(note.split('\n').length, 2)
  const list = JSON.parse(await send('fontList'))
  console.log(
    'Library',
    list.map((x) => x.name)
  )
  assert(list.length >= 4 + (woff2 ? 1 : 0) + (existsSync(ttc) ? 2 : 0))
  const row = w.locator('.type-item').filter({ hasText: 'MiSans' })
  await row.locator('.type-name').click()
  await row.getByText('歌词', { exact: true }).click()
  const key = (await read()).prefs.lyricFont
  assert.match(key, /^file:/)
  const ready = () =>
    w.waitForFunction(
      (key) => [...document.fonts].some((f) => f.family.includes(key.slice(5)) && f.status === 'loaded'),
      key
    )
  await ready()
  if (process.env.LIGHTMUSIC_SHOTS)
    await w.screenshot({ path: join(process.env.LIGHTMUSIC_SHOTS, 'font-library.png') })
  await app.close()
  await launch()
  await ready()
  assert.equal((await read()).prefs.lyricFont, key)
  await open()
  const item = w.locator('.type-item').filter({ hasText: 'MiSans' })
  await item.getByRole('button', { name: /移除/ }).click()
  await click('确认移除')
  await item.waitFor({ state: 'detached' })
  assert.equal((await read()).prefs.lyricFont, 'inherit')
  assert(existsSync(path))
  console.log('PASS font discovery, mixed batch, dedupe, preview, application, restart and removal')
} finally {
  await app.close()
}
