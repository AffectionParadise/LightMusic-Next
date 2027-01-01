import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { checkEffectsLayout } from '../helpers/effects-layout.mjs'

const root = mkdtempSync(join(tmpdir(), 'lm-viper-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/viper')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: root, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const file = join(root, 'library.json')
const id = '7'.repeat(64)
const path = join(root, 'test.wav')
const rate = 48000
// 取播放器 1024 点 FFT 的两个频带，较弱者只有增强低音后才会占优。
const data = Buffer.alloc(44 + rate * 2 * 45)
data.write('RIFF')
data.writeUInt32LE(data.length - 8, 4)
data.write('WAVEfmt ', 8)
data.writeUInt32LE(16, 16)
data.writeUInt16LE(1, 20)
data.writeUInt16LE(1, 22)
data.writeUInt32LE(rate, 24)
data.writeUInt32LE(rate * 2, 28)
data.writeUInt16LE(2, 32)
data.writeUInt16LE(16, 34)
data.write('data', 36)
data.writeUInt32LE(data.length - 44, 40)
for (let i = 0; i < rate * 45; i++) {
  const phase = (2 * Math.PI * i) / 1024
  data.writeInt16LE(Math.round(260 * Math.sin(phase * 2) + 510 * Math.sin(phase * 21)), 44 + 2 * i)
}
writeFileSync(path, data)
writeFileSync(
  file,
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        filename: 'test.wav',
        format: 'WAV',
        title: 'Studio test',
        artist: 'LightMusic',
        duration: 45,
        qualityChecked: true
      }
    },
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids: [id] },
      { id: 'liked', title: '我喜欢', kind: 'collection', ids: [] }
    ],
    queue: [{ key: 'test', id }],
    current: 'test',
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false,
      autoResume: false,
      rate,
      autoRate: false,
      theme: 'default',
      followOS: false
    }
  })
)
let app, w
const errors = []
const read = () => w.evaluate(() => window.light.initial())
const patch = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
const wait = (patch) =>
  w.waitForFunction(async (patch) => {
    const { prefs } = await window.light.initial()
    return Object.entries(patch).every(([k, v]) => prefs[k] === v)
  }, patch)
async function launch() {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  w.on('pageerror', (e) => errors.push(e.message))
  await w.locator('main').waitFor()
}
async function close() {
  await app.close()
  app = undefined
}
const peak = async (hz) => {
  await w.waitForFunction(
    (hz) => Math.abs(Number(document.querySelector('#audio-system').dataset.peak) - hz) < 25,
    hz
  )
  console.log('Measured peak', await w.locator('#audio-system').getAttribute('data-peak'), 'Hz')
}
const tab = (id) => w.locator('.studio-tabs [data-page="' + id + '"]').click()
const row = (key) => w.locator('.studio [data-pref="' + key + '"]')
const choose = (label) =>
  w.locator('.viper-profiles').getByRole('button', { name: label, exact: true }).click()
const section = (index) => w.locator('.viper-nav .segments button').nth(index).click()
// 两个等强抽头相隔 0.5 毫秒，在 1 kHz 附近抑制较高音调。
const kernel = Buffer.from(data.subarray(0, 44 + 48 * 2))
kernel.fill(0, 44)
kernel.writeUInt32LE(kernel.length - 8, 4)
kernel.writeUInt32LE(kernel.length - 44, 40)
kernel.writeInt16LE(16000, 44)
kernel.writeInt16LE(16000, 44 + 24 * 2)
const ir = { name: 'Dual tap.irs', mimeType: 'audio/wav', buffer: kernel }
async function shot(name) {
  await w.mouse.move(2, 2)
  const studio = w.locator('.effects .studio')
  await studio.screenshot({ path: join(shots, name + '.png'), animations: 'disabled' })
  await checkEffectsLayout(studio, name)
  if (['viper', 'viper-dynamics', 'viper-space'].includes(name)) {
    const size = await studio.locator('.studio-body').evaluate((el) => [el.clientHeight, el.scrollHeight])
    if (size[0] >= 565) assert(size[1] <= size[0] + 1, 'Full-size panel should fit: ' + size)
  }
  const overflow = await studio
    .locator('.studio-tabs,.studio-body,.viper-bar,.setting-line,.studio-footer,.segments button')
    .evaluateAll((els) =>
      els
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => [el.className, el.innerText, el.scrollWidth, el.clientWidth])
    )
  assert.deepEqual(overflow, [])
  const overlap = await studio.locator('.viper-panel .studio-column').evaluateAll((columns) =>
    columns.some((column) => {
      const boxes = [...column.children].map((child) => child.getBoundingClientRect())
      return boxes.some((box, i) => i > 0 && box.top < boxes[i - 1].bottom - 1)
    })
  )
  assert.equal(overlap, false, 'Effect controls overlap in ' + name)
}
const ddcFile = process.env.LIGHTMUSIC_DDC_DB
const ddcOnline = process.env.LIGHTMUSIC_DDC_DOWNLOAD === '1'
const official = !!ddcFile || ddcOnline
async function exerciseDdc() {
  await section(3)
  const pick = w.locator('.ddc-actions input')
  await w.locator('.ddc-actions button:enabled').first().waitFor()
  await shot('ddc-empty')
  const vdc = (text) =>
    pick.setInputFiles({ name: 'Test filter.vdc', mimeType: 'text/plain', buffer: Buffer.from(text) })
  await vdc('SR_44100:1,0,0,2,1')
  await w.getByText(/文件不匹配/).waitFor()
  // 合成单极点低通对 984 Hz 的衰减强于 94 Hz。
  await vdc('SR_44100:0.05,0,0,0.95,0\nSR_48000:0.05,0,0,0.95,0')
  await w.getByText('校正已生效').waitFor()
  await wait({ ddcEnabled: true, viperEnabled: false })
  const filter = w.locator('.ddc-search input')
  for (let i = 0; i < 3; i++) {
    await filter.fill('no-such-headphone')
    await w.locator('.ddc-results:not([inert]) .ddc-note').waitFor()
    await filter.press('ArrowDown')
    assert.ok(await filter.evaluate(el => document.activeElement === el))
    await filter.fill('')
    await filter.press('ArrowDown')
    await w.locator('.ddc-results:not([inert]) .ddc-models button:focus').waitFor()
  }
  await w.locator('.ddc-results[inert]').waitFor({ state: 'detached' })
  await peak(94)
  await row('ddcEnabled').locator('input').click()
  await peak(984)
  await row('ddcEnabled').locator('input').click()
  await peak(94)
  if (official) {
    if (ddcOnline) {
      await w.locator('.ddc-get').click()
      await w.locator('.ddc-actions button:enabled').filter({ hasText: '导入' }).waitFor({ timeout: 30000 })
    } else {
      await pick.setInputFiles(resolve(ddcFile))
    }
    await w.getByText('41 个品牌 · 446 款耳机').waitFor()
    const search = w.locator('.ddc-search input')
    await search.fill('no-such-headphone')
    await w.getByText(/没有匹配/).waitFor()
    await search.fill('bose triport ie')
    await search.press('Enter')
    await wait({ ddcId: 'stock:2688503423' })
    await peak(984)
    await search.fill('ath ckx35')
    await search.press('ArrowDown')
    await w.keyboard.press('Enter')
    await wait({ ddcId: 'stock:2513313260' })
    await peak(94)
    await search.fill('')
    await w.locator('.ddc-models button[aria-pressed=true]').scrollIntoViewIfNeeded()
    await shot('ddc')
    await row('ddcHeadroom').locator('input').click()
    await wait({ ddcHeadroom: false })
    await row('ddcHeadroom').locator('input').click()
    await wait({ ddcHeadroom: true })
  }
  const active = (await read()).prefs.ddcId
  await row('effectsOn').locator('input').click()
  await peak(984)
  await row('effectsOn').locator('input').click()
  await peak(94)
  await row('ddcEnabled').locator('input').click()
  await peak(984)
  await section(0)
  return active
}
try {
  await launch()
  assert.equal((await read()).prefs.viperEnabled, false)
  await w.evaluate((id) => window.light.send({ type: 'play', ids: [id] }), id)
  await peak(984)
  const session = (await read()).session
  await w.getByRole('button', { name: '音效', exact: true }).first().click()
  await tab('viper')
  const calibration = await exerciseDdc()
  const profileFile = w.locator('.viper-actions input[type=file]')
  const xml = Buffer.from(`<?xml version="1.0" encoding="utf-8"?>
    <map>
      <boolean name="viper4android.headphonefx.enable" value="true"/>
      <boolean name="viper4android.headphonefx.fidelity.bass.enable" value="true"/>
      <string name="viper4android.headphonefx.fidelity.bass.freq">78</string>
      <string name="viper4android.headphonefx.fidelity.bass.gain">600</string>
      <boolean name="viper4android.headphonefx.viperddc.enable" value="true"/>
    </map>`)
  const pickProfile = (buffer) =>
    profileFile.setInputFiles({ name: 'Demo.headset.xml', mimeType: 'application/xml', buffer })
  const importPanel = w.locator('.viper-import')
  await pickProfile(Buffer.from('<map/>'))
  await importPanel.getByText(/未更改音效/).waitFor()
  await pickProfile(xml)
  await importPanel.getByRole('button', { name: '取消' }).click()
  await wait({ viperEnabled: false, ddcId: calibration })
  assert.equal(await w.evaluate(() => document.activeElement.textContent.trim()), '导入 V4A')
  await pickProfile(xml)
  await importPanel.getByText(/需在本机另行选择/).waitFor()
  await shot('viper-import')
  await importPanel.getByRole('button', { name: '应用预设' }).click()
  await wait({ viperEnabled: true, viperBassHz: 78, viperBass: 17, ddcId: calibration, ddcEnabled: false })
  // 校准后的 78 Hz 搁架在 94 Hz 探针以下滚降。用完全相同的导入设置做对照，保留原搁架检查。
  await wait({ viperReference: true })
  await section(6)
  await row('viperLatency').locator('input').click()
  await wait({ viperLatency: true })
  await row('viperLatency').locator('input').press('Space')
  await wait({ viperLatency: false })
  await section(0)
  await patch({ viperReference: false })
  await peak(94)
  await patch({ viperReference: true })
  await peak(984)
  await patch({ viperReference: false })
  await peak(94)
  await importPanel.getByRole('button', { name: '恢复导入前' }).click()
  await wait({ viperEnabled: false, ddcId: calibration })
  await peak(984)
  assert.ok(
    await w.locator('.studio-tabs').evaluate((el) => parseFloat(getComputedStyle(el).columnGap) <= 4)
  )
  await section(4)
  const curveButton = w.locator('.viper-curves button').nth(1)
  await curveButton.scrollIntoViewIfNeeded()
  const curveBounds = await curveButton.boundingBox()
  await curveButton.hover()
  assert(await curveButton.evaluate((el, before) => {
    const r = el.getBoundingClientRect()
    const g = el.querySelector('svg').getBoundingClientRect()
    return el.matches(':hover') && Math.abs(before.width - r.width) < 1 && Math.abs(before.height - r.height) < 1 &&
      g.left >= r.left && g.right <= r.right && g.top >= r.top && g.bottom <= r.bottom &&
      el.contains(document.elementFromPoint(g.x + g.width / 2, g.y + g.height / 2))
  }, curveBounds))
  await curveButton.click()
  await wait({ viperEq: true })
  await shot('viper-eq')
  await w.locator('.viper-bands input').first().press('End')
  assert.equal((await read()).prefs.viperBands[0], 12)
  await section(5)
  await row('viperVerb').locator('input').click()
  await wait({ viperVerb: true })
  const area = row('viperArea').locator('input[type=range]')
  await area.press('End')
  await wait({ viperArea: 10 })
  assert.equal(await area.getAttribute('aria-valuetext'), '1200 m²')
  await shot('viper-room')
  await section(6)
  await row('viperFet').locator('input').click()
  await row('viperAutoGain').locator('input').click()
  await wait({ viperFet: true, viperAutoGain: true })
  await shot('viper-fet')
  await section(1)
  await w.locator('.viper-model').click()
  await w.locator('.preset-menu [role="menuitemradio"]').first().click()
  await wait({ viperMonitor: 'model1' })
  await patch({ viperCeiling: -2, viperTrim: 5.5 })
  await row('viperCeiling').locator('input[type=range]').press('ArrowRight')
  await wait({ viperCeiling: -1.9 })
  await section(0)
  await row('viperTrim').locator('input[type=range]').press('ArrowRight')
  await wait({ viperTrim: 5.6 })
  await choose('鼓点')
  await wait({ viperEnabled: true, viperBassMode: 'punch', viperBass: 6 })
  const curve = w.locator('.viper-curve polyline')
  const initial = await curve.getAttribute('points')
  await row('viperBass').getByRole('slider').press('End')
  await wait({ viperBass: 17 })
  await peak(94)
  assert.notEqual(await curve.getAttribute('points'), initial)
  await row('viperEnabled').locator('input').click()
  await peak(984)
  await wait({ viperEnabled: false, viperBass: 17 })
  await row('viperEnabled').locator('input').click()
  await peak(94)
  await row('effectsOn').locator('input').click()
  await peak(984)
  await row('effectsOn').locator('input').click()
  await peak(94)
  assert.equal((await read()).session, session)
  await choose('经典')
  await wait({ viperBassMode: 'pure', viperClarityMode: 'ozone', viperDynamic: 33 })
  await shot('viper')
  await row('viperBassMode').getByRole('button', { name: '低音炮' }).click()
  await row('viperClarityMode').getByRole('button', { name: 'XHiFi' }).click()
  await wait({ viperBassMode: 'subwoofer', viperClarityMode: 'xhifi' })
  await section(1)
  await row('viperFet').locator('input').click()
  await row('viperAgc').getByRole('slider').press('ArrowRight')
  await row('viperMonitor').getByRole('button', { name: '头戴' }).click()
  await wait({ viperAgc: 1, viperFet: true, viperMonitor: 'phones' })
  await shot('viper-dynamics')
  await choose('均衡')
  await peak(984)
  await section(2)
  const filePicker = () => w.locator('.viper-ir input[type="file"]')
  await w.locator('.ir-action button:enabled').waitFor()
  await filePicker().setInputFiles({ ...ir, buffer: Buffer.from('invalid') })
  await w.getByText(/无法读取。请选择有效/).waitFor()
  await wait({ viperImpulse: '' })
  await filePicker().setInputFiles(ir)
  await w.locator('.viper-ir[data-status="ready"]').waitFor()
  const identity = (await read()).prefs.viperImpulse
  assert.match(identity, /^[a-f0-9]{64}$/)
  await peak(94)
  await shot('viper-space')
  await row('viperWet').getByRole('slider').press('Home')
  await peak(984)
  await row('viperWet').getByRole('slider').press('End')
  await peak(94)
  await row('viperEnabled').locator('input').click()
  await peak(984)
  await row('viperEnabled').locator('input').click()
  await peak(94)
  await row('viperRoom').getByRole('button', { name: '影院' }).click()
  await wait({ viperRoom: 'cinema' })
  assert.equal((await read()).session, session)
  await patch({ subBass: 4 })
  await wait({ subBass: 4 })
  await choose('耳机')
  await wait({ viperCrossfeed: 50, viperBassMode: 'harmonic', subBass: 4 })
  await wait({ viperImpulse: '' })
  await w.locator('.ir-item button').first().press('Shift+F10')
  await w.getByRole('menuitem', { name: '删除副本', exact: true }).waitFor()
  await w.getByRole('menuitem', { name: '使用', exact: true }).click()
  await wait({ viperImpulse: identity })
  await section(0)
  await row('viperClarityMode').getByRole('button', { name: '人声' }).click()
  await wait({ viperClarityMode: 'vocal' })
  await row('viperTube').getByRole('slider').press('ArrowRight')
  await wait({ viperTube: 13 })
  await w.locator('.studio-save').click()
  await w.getByPlaceholder('预设名称').fill('A/B')
  await w.locator('.studio-presets form button.studio-done').click()
  await w.locator('.fx-saved').filter({ hasText: 'ViPER 风格' }).waitFor()
  await tab('viper')
  await w.getByRole('button', { name: '重置 ViPER 风格' }).click()
  await wait({ viperEnabled: false, viperTube: 0, subBass: 4 })
  await tab('saved')
  await w.locator('.fx-saved button').first().click()
  await wait({ viperEnabled: true, viperTube: 13, viperClarityMode: 'vocal' })
  await tab('viper')
  await patch({ mono: true, theme: 'day', language: 'en', reduce: true })
  await w.getByText(/Mono is on/).waitFor()
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  await row('viperEnabled').locator('.setting-info').click()
  await shot('viper-narrow')
  await row('viperEnabled').locator('.setting-info').click()
  await section(1)
  await shot('viper-narrow-dynamics')
  await profileFile.setInputFiles({
    name: 'Demo.prf',
    mimeType: 'text/plain',
    buffer: Buffer.from('profile_name=Demo\nviper4android.headphonefx.tube.enable=boolean=true')
  })
  const cancelProfile = importPanel.getByRole('button', { name: 'Cancel' })
  await cancelProfile.waitFor()
  await importPanel.getByText(/1 parameter$/).waitFor()
  await shot('viper-narrow-import')
  await cancelProfile.press('Escape')
  await importPanel.waitFor({ state: 'hidden' })
  await wait({ viperTube: 13, viperImpulse: identity })
  await section(4)
  await shot('viper-narrow-eq')
  await section(5)
  await shot('viper-narrow-room')
  await section(6)
  await row('viperReference').locator('input').click()
  await wait({ viperReference: false })
  await row('viperReference').locator('input').press('Space')
  await wait({ viperReference: true })
  await shot('viper-narrow-fet')
  await section(7)
  await shot('viper-narrow-devices')
  await section(3)
  await wait({ ddcId: calibration, ddcEnabled: false })
  await shot('ddc-narrow')
  await row('ddcEnabled').locator('input').click()
  await wait({ ddcEnabled: true })
  await section(2)
  await row('viperDelay').locator('.setting-info').press('Space')
  await row('viperDelay').locator('.setting-info[aria-expanded="true"]').waitFor()
  await shot('viper-help')
  await patch({ mono: false, language: 'zh' })
  await wait({ viperImpulse: identity })
  await w.keyboard.press('Escape')
  await w.locator('.studio').waitFor({ state: 'hidden' })
  await close()
  const library = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(library.presets[0].values.viperTube, 13)
  for (const key of Object.keys(library.presets[0].values)) {
    if (key.startsWith('viper')) delete library.presets[0].values[key]
  }
  writeFileSync(file, JSON.stringify(library))
  await launch()
  await wait({ viperEnabled: true, viperTube: 13, ddcId: calibration, ddcEnabled: true })
  await w.getByRole('button', { name: '设置', exact: true }).click()
  const find = w.locator('.pref-search input')
  await find.waitFor()
  // 旧设置布局将音效放在主题与样式下，可搜索布局还索引 ViPER 的中英文别名。
  if (await w.locator('.pref-page[data-page]').count()) {
    await find.fill('蝰蛇音效')
    assert.deepEqual(await w.locator('.pref-results strong').allTextContents(), ['音效与均衡器'])
    await find.press('Enter')
    await w.locator('.pref-page[data-page="output"]').getByRole('button', { name: '音效与均衡器' }).click()
  } else {
    await find.fill('主题与样式')
    await find.press('Enter')
    await w.locator('.pref-page').getByRole('button', { name: '音效', exact: true }).click()
  }
  await tab('viper')
  await section(2)
  await w.getByText('Dual tap.irs').waitFor()
  await wait({ viperImpulse: identity })
  await w.getByRole('button', { name: '删除副本 Dual tap.irs' }).click()
  await w.getByRole('button', { name: '确认删除 Dual tap.irs' }).click()
  await wait({ viperImpulse: '' })
  await patch({ viperImpulse: identity })
  await w.getByText(/样本缺失/).waitFor()
  await filePicker().setInputFiles(ir)
  await w.locator('.viper-ir[data-status="ready"]').waitFor()
  await filePicker().setInputFiles(ir)
  await w.locator('.ir-action button:enabled').waitFor()
  assert.equal(await w.locator('.ir-item').count(), 1)
  await wait({ viperImpulse: identity })
  await tab('saved')
  await w.locator('.fx-saved button').first().click()
  await wait({ viperEnabled: false, viperTube: 0, viperImpulse: '', ddcId: calibration })
  await tab('viper')
  await section(3)
  await w.locator('.ddc-models button[aria-pressed=true]').waitFor()
  await w.locator('.ddc-status[data-active=true]').waitFor()
  await w.locator('.studio-reset').click()
  await wait({ ddcId: '', ddcEnabled: false, ddcHeadroom: true })
  await w.locator('.ddc-models button').first().waitFor()
  await patch({ ddcId: calibration, ddcEnabled: true })
  await w.locator('.ddc-status[data-active=true]').waitFor()
  if (official) {
    await w.getByRole('button', { name: '移除原版库', exact: true }).click()
    await w.getByRole('button', { name: '确认移除原版库' }).click()
    await wait({ ddcId: '' })
  }
  await w.locator('.ddc-models button').first().click()
  await w.getByRole('button', { name: '移除这个 VDC' }).click()
  await w.getByRole('button', { name: '确认移除', exact: true }).click()
  await wait({ ddcId: '', ddcEnabled: false })
  await exerciseDevices()
  console.log(
    'PASS DDC',
    official ? '446 original devices + VDC' : 'synthetic VDC',
    'stereo graph, bypass, preset isolation, restart and removal'
  )
  assert.deepEqual(errors, [])
  console.log(
    'PASS live spectrum, IRS notch, IR library, stage/master bypass, profiles, localized layout, restart and legacy presets'
  )
} catch (error) {
  if (w && !w.isClosed())
    console.error(
      'Last player state',
      await w.evaluate(() => ({
        devices: document.querySelector('.viper-devices')?.innerText,
        audio: document.querySelector('#audio-system')?.dataset.peak,
        status: document.querySelector('.viper-nav [role=status]')?.textContent,
        impulse: document.querySelector('.viper-ir [role=status]')?.textContent
      })),
      errors
    )
  throw error
} finally {
  if (app) await close()
  rmSync(root, { recursive: true, force: true, maxRetries: 3 })
}

async function exerciseDevices() {
  await section(7)
  const simulate = (label) =>
    w.evaluate((label) => {
      const endpoints = ['Studio Headphones', 'Desktop Speakers'].map((label, i) => ({
        kind: 'audiooutput',
        label,
        groupId: 'test-' + i,
        deviceId: 'output-' + i
      }))
      const current = endpoints.find((d) => d.label === label)
      Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', {
        configurable: true,
        value: async () => [{ ...current, deviceId: 'default' }, ...endpoints]
      })
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    }, label)
  const phones = 'Studio Headphones',
    speakers = 'Desktop Speakers'
  await simulate(phones)
  const panel = w.locator('.viper-devices')
  await panel.locator('.device-detail strong').filter({ hasText: phones }).waitFor()
  await patch({ viperEnabled: true, viperBassHz: 78, viperBass: 6, viperTrim: -6 })
  await wait({ viperEnabled: true, viperBassHz: 78 })
  const link = panel.locator('.device-actions .device-main')
  await link.click()
  await panel.getByText('已保存设备配置').waitFor()
  await simulate(speakers)
  await panel.locator('.device-detail strong').filter({ hasText: speakers }).waitFor()
  await wait({ viperEnabled: false })
  await patch({ viperEnabled: true, viperBassHz: 66, viperBass: 8 })
  await wait({ viperBassHz: 66 })
  await link.click()
  await panel.locator('.device-bindings .device-detail').nth(1).waitFor()
  await simulate(phones)
  await wait({ viperBassHz: 78, viperBass: 6, viperTrim: -6 })
  await panel.locator('.device-detail strong').filter({ hasText: phones }).waitFor()
  await shot('viper-devices')
  await patch({ viperBass: 8 })
  await panel.getByRole('button', { name: '重新载入' }).click()
  await wait({ viperBass: 6 })
  const saveDialog = async (filePath, canceled = false) =>
    app.evaluate(
      ({ dialog }, { filePath, canceled }) => {
        dialog.showSaveDialog = async (_window, options) => {
          if (!filePath.endsWith(options.defaultPath)) throw Error('Unexpected profile name')
          return { canceled, filePath }
        }
      },
      { filePath, canceled }
    )
  const save = panel.locator('.device-export .device-main')
  await app.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] })
  }, root)
  await save.click()
  await panel.getByText('预设已导出').waitFor()
  for (const route of ['headset', 'bluetooth', 'usb', 'speaker']) {
    const contents = readFileSync(
      join(root, 'LightMusic', 'com.vipercn.viper4android_v2.' + route + '.xml'),
      'utf8'
    )
    assert.ok(contents.includes(route === 'speaker' ? 'speakerfx.enable' : 'headphonefx.enable'))
  }
  await save.click()
  await panel.getByText(/未使用的预设名称/).waitFor()
  await panel.getByRole('button', { name: 'XML', exact: true }).click()
  const xml = join(root, 'com.vipercn.viper4android_v2.headset.xml')
  await saveDialog(xml, true)
  await save.click()
  await panel.getByText(/已取消，未写入文件/).waitFor()
  assert.throws(() => readFileSync(xml), { code: 'ENOENT' })
  await saveDialog(xml)
  await save.click()
  await panel.getByText('预设已导出').waitFor()
  assert.match(readFileSync(xml, 'utf8'), /fidelity\.bass\.freq">78</)
  await panel.getByRole('button', { name: 'PRF', exact: true }).click()
  const name = panel.getByRole('textbox', { name: '预设名称' })
  await name.fill('bad/name')
  assert.equal(await save.isDisabled(), true)
  await name.fill('试听')
  const legacy = join(root, '试听.prf')
  await saveDialog(legacy)
  await save.click()
  await panel.getByText('预设已导出').waitFor()
  assert.match(readFileSync(legacy, 'utf8'), /fidelity\.bass\.gain=string=100/)
  await close()
  const stored = JSON.parse(readFileSync(file, 'utf8')).deviceEffects
  assert.equal(stored.bindings.length, 2)
  await launch()
  await simulate(speakers)
  await wait({ viperEnabled: true, viperBassHz: 66, viperBass: 8 })
  await simulate(phones)
  await wait({ viperBassHz: 78, viperBass: 6 })
  console.log(
    'PASS output profile recall across simulated hotplug and restart, XML, PRF and save cancellation'
  )
}
