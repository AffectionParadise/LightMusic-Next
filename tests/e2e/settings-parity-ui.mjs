import { _electron as electron } from 'playwright'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { collectConditional, verifyRestart } from '../helpers/settings-runtime.mjs'
const replay = process.argv.includes('--restart') ? {} : undefined
const dir = mkdtempSync(join(tmpdir(), 'lightmusic-settings-'))
const id = 'a'.repeat(64)
const path = join(dir, id + '.wav')
const rate = 44100
const data = Buffer.alloc(rate * 2 * 30 + 44)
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
writeFileSync(path, data)
writeFileSync(
  join(dir, id + '.lrc'),
  '[00:00]<0,900>今<900,900>日<1800,600>は<2400,1000>青い<3400,700>空\n[00:05]夜空を見上げる\n[00:10]東京\n[00:15]今天天气很好\n[00:20]ありがとう'
)
writeFileSync(join(dir, id + '.roma.lrc'), '[00:00]supplied')
writeFileSync(join(dir, id + '.trans.lrc'), '[00:00]今天的蓝天')
writeFileSync(
  join(dir, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        filename: id + '.wav',
        format: 'WAV',
        title: 'Test',
        artist: 'Test',
        duration: 30,
        qualityChecked: true
      }
    },
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    queue: [{ key: 'entry', id }],
    current: 'entry',
    time: 1.3,
    prefs: {
      hotSearch: false,
      suggest: false,
      autoResume: false,
      reduce: true,
      wordByWord: true,
      translation: false,
      romaji: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const shots = resolve('.scratch/runs/settings-audit')
mkdirSync(shots, { recursive: true })
// 通过键盘或指针操作已渲染控件，再向主进程读取生效值。IPC 校验可能忽略更新，仅看
// React 受控输入不足以证明生效。
async function exerciseSettings(w) {
  const read = () => w.evaluate(() => window.light.initial())
  const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const initial = (await read()).prefs
  const keys = new Set()
  const failures = []
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  if (replay) await collectConditional(w, replay)
  const tabs = w.locator('.pref-grid nav button')
  for (const n of [
    'appearance', 'lyrics', 'themes', 'mini', 'graphics', 'playback', 'output', 'sources', 'local',
    'downloads', 'general', 'search', 'network', 'storage', 'shortcuts', 'lyrics', 'themes',
    'playback', 'sources', 'output', 'downloads', 'general', 'spectrum', 'effects'
  ]) {
    if (n === 'lyrics' && keys.has('fontSize')) {
      await set({
        deskBackground: 'soft',
        desktopIndependent: true,
        verbatimTimeline: true,
        transition: 'crossfade',
        autoRate: false,
        volumeMode: 'fixed',
        material: 'mica',
        output: 'shared'
      })
    }
    const nested = n === 'spectrum' || n === 'effects'
    if (nested) {
      if (n === 'effects') {
        await w.keyboard.press('Escape')
        await w.locator('.backdrop.spectrum').waitFor({ state: 'hidden' })
        if (!(await tabs.first().isVisible()))
          await w.getByRole('button', { name: '设置', exact: true }).first().click()
      }
      const owner = n === 'effects' ? 'output' : 'appearance'
      await w.locator('.pref-grid nav [data-page="' + owner + '"]').click()
      await w
        .locator('.pref-page button.link')
        .filter({ hasText: n === 'effects' ? '音效' : '频谱设置' })
        .first()
        .click()
    } else await w.locator('.pref-grid nav [data-page="' + n + '"]').click()
    const page = w.locator(nested ? '.backdrop.' + n : '.pref-page')
    await page.locator('[data-pref]').first().waitFor()
    const baseline = (await read()).prefs
    if (n === 'spectrum') {
      await set({ reduce: false, powerSave: false })
      await page.locator('[data-pref="spectrumFps"] select:enabled').waitFor()
      await page.locator('.spectrum-modes input').nth(1).click()
      await w.waitForFunction(() => document.querySelectorAll('.spectrum-modes input')[1]?.checked)
      assert.equal((await read()).prefs.spectrumType, 'above')
      keys.add('spectrumType')
      if (replay) replay.spectrumType = 'above'
    }
    if (n === 'effects') {
      await page.locator('.eq input').first().press('ArrowRight')
      assert.equal((await read()).prefs.eq[0], 1)
      keys.add('eq')
      await page.getByRole('button', { name: '参数均衡器', exact: true }).click()
      assert.equal((await read()).prefs.parametric, true)
      keys.add('parametric')
      for (const [i, k] of ['centers', 'widths', 'peaks'].entries()) {
        const field = page.locator('.param-grid input').nth(i)
        const next = baseline[k][0] + 1
        await field.fill(String(next))
        await field.press('Enter')
        assert.equal((await read()).prefs[k][0], next, k)
        keys.add(k)
      }
      await page.locator('.studio-tabs [data-page=dynamics]').click()
      await set({ fir: true })
      await page.locator('textarea').fill('1,0.25')
      await page.getByRole('button', { name: /应用系数/ }).click()
      assert.deepEqual((await read()).prefs.taps, [1, 0.25])
      keys.add('taps')
      if (replay) {
        const { eq, parametric, centers, widths, peaks, taps } = (await read()).prefs
        Object.assign(replay, { eq, parametric, centers, widths, peaks, taps })
      }
    }
    for (const panel of n === 'effects' ? ['equalizer', 'space', 'dynamics'] : [null]) {
      if (panel) await page.locator('.studio-tabs [data-page="' + panel + '"]').click()
      const items = await page.locator('[data-pref]').evaluateAll((els) => els.map((el) => el.dataset.pref))
      for (const key of new Set(items)) {
        if (!(key in initial) || keys.has(key)) continue
        // 只探测列出的设备，输出模式和系统材质另有集成测试。
        if (
          [
            'output',
            'material',
            'language',
            'coverAccent',
            'customTemplate',
            'appearanceMode',
            'theme'
          ].includes(key)
        )
          continue
        const row = page.locator('[data-pref="' + key + '"]').first()
        // 快捷键编辑器同时包含旧字段和命令表绑定。
        const input = key === 'commandKeys'
          ? row.locator('[data-binding="palette"] input.hotkey')
          : row.locator(
              'input.hotkey, button[data-color], input[type=checkbox]:enabled, input[type=range]:enabled, ' +
              '.lm-spinner input[type=number]:enabled, select:enabled, .segments button[aria-pressed=false]:enabled'
            ).first()
        if (!(await input.isVisible())) continue
        // 背景编辑器写入首页场景，旧值只作回退。
        const scene = n === 'themes' && (key === 'blur' || key === 'shade')
        const saved = await read()
        const valueOf = (state) => scene ? state.scenes.home?.[key] ?? state.prefs[key] : state.prefs[key]
        const before = valueOf(saved)
        const changed = await input.evaluate((el, chord) => {
          if (el.type === 'number') return 'number'
          if (el.matches('input.hotkey')) {
            el.dispatchEvent(
              new KeyboardEvent('keydown', {
                bubbles: true, ctrlKey: true, shiftKey: true, altKey: chord === 'palette',
                key: chord === 'palette' ? 'F12' : chord
              })
            )
          } else if (el.matches('button[data-color]')) {
            el.click()
            return 'color'
          } else if (el instanceof HTMLSelectElement) {
            const to = [...el.options].find((option) => !option.disabled && option.value !== el.value)
            if (!to) return false
            el.value = to.value
            el.dispatchEvent(new Event('change', { bubbles: true }))
          } else if (el.type === 'range') {
            el.dispatchEvent(
              new KeyboardEvent('keydown', {
                bubbles: true,
                key: +el.value >= +el.max ? 'ArrowLeft' : 'ArrowRight'
              })
            )
          } else el.click()
          return true
        }, !replay ? 'F12' : key === 'commandKeys' ? 'palette' :
          'F' + (1 + Object.keys(replay).filter(k => /^key[A-Z]/.test(k)).length))
        if (!changed) continue
        if (key === 'offset') {
          // 确认前标尺与滑杆只调整毫秒预览值。
          const ms = Number(await input.inputValue())
          assert.notEqual(ms, Math.round(before * 1000))
          assert.equal(valueOf(await read()), before)
          await page.getByRole('button', { name: '应用偏移', exact: true }).click()
          assert.equal(valueOf(await read()), ms / 1000)
        }
        if (changed === 'number') {
          // 原生 stepUp 不派发输入事件，必须走实际微调键与偏好提交链路。
          const key = await input.evaluate(el => el.valueAsNumber >= Number(el.max) ? 'ArrowDown' : 'ArrowUp')
          await input.press(key)
        }
        if (changed === 'color') {
          const hex = w.getByLabel('HEX', { exact: true })
          await hex.fill('#11cc77')
          await hex.press('Enter')
        }
        let value = valueOf(await read())
        if (isDeepStrictEqual(value, before)) {
          await w.waitForTimeout(100)
          value = valueOf(await read())
        }
        if (isDeepStrictEqual(value, before)) failures.push(key)
        else {
          keys.add(key)
          if (replay) replay[key] = value
        }
        const restore = { [key]: before }
        if (key === 'rememberSort') Object.assign(restore, { sort: baseline.sort, desc: baseline.desc })
        if (scene) {
          if (replay) replay.home = (await read()).scenes.home
          assert.equal((await read()).prefs[key], saved.prefs[key])
          await w.evaluate((value) => window.light.send({ type: 'picture', key: 'home', value }), saved.scenes.home)
        } else await set(restore)
        assert.deepEqual(valueOf(await read()), before, key)
      }
    }
  }
  const results = [...keys].sort()
  writeFileSync(join(shots, 'controls.json'), JSON.stringify(results, null, 2))
  console.log('Live controls checked', results.length, 'unchanged', failures)
  assert.deepEqual(failures, [])
  assert(keys.size >= 180)
}

const app = await launch()
const errors = []
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(9500)
  w.on('pageerror', (e) => errors.push(e.message))
  const state = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const set = (patch) => send({ type: 'settings', patch })
  const page = w.locator('.pref-page')
  const tabs = w.locator('.pref-grid nav button')
  const row = (key) => page.locator('[data-pref="' + key + '"]')
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  const option = (key, name) => row(key).getByRole('button', { name, exact: true }).click()
  async function toggle(key, checked) {
    const box = row(key).locator('input')
    if ((await box.isChecked()) !== checked) await box.click()
    await w.waitForFunction(
      ([key, value]) => window.light.initial().then((s) => s.prefs[key] === value),
      [key, checked]
    )
    assert.equal(await box.isChecked(), checked, key)
  }
  const expectPref = async (k, v) => assert.deepEqual((await state()).prefs[k], v, k)
  await w.locator('main').waitFor()
  await click('设置')
  await w.locator('.pref-grid nav [data-page="graphics"]').click()
  await toggle('reduceListMotion', true)
  await w.locator('main.still-lists').waitFor()
  await toggle('reduceListMotion', false)
  await tabs.nth(2).click()
  const mode = row('appearanceMode').locator('.segments')
  for (const value of ['light', 'dark', 'auto', 'system', 'theme']) {
    await mode.locator(`[data-value="${value}"]`).click()
    await expectPref('followOS', value === 'system')
    if (value !== 'system') await expectPref('appearanceMode', value)
    if (value === 'light' || value === 'dark') await w.locator('main.' + value).waitFor()
  }
  for (const value of ['封面', '融合', '主题']) {
    await option('coverAccent', value)
    await expectPref('coverAccent', value !== '主题')
    await expectPref('blendCover', value === '融合')
  }
  await tabs.nth(1).click()
  await expectPref('furigana', false)
  await toggle('furigana', true)
  await expectPref('furigana', true)
  await tabs.filter({ hasText: '音频输出' }).click()
  await page.getByRole('button', { name: '音效与均衡器' }).click()
  const effects = w.locator('.effects [data-pref="effectsOn"] input')
  assert.equal(await effects.isChecked(), true)
  await effects.click()
  await w.waitForFunction(async () => !(await window.light.initial()).prefs.effectsOn)
  assert.equal(await effects.isChecked(), false)
  await expectPref('effectsOn', false)
  await w.keyboard.press('Escape')
  await w.locator('.backdrop.effects').waitFor({ state: 'hidden' })
  if (!(await tabs.first().isVisible())) await click('设置')
  await w.locator('.pref-grid nav [data-page="local"]').click()
  const select = row('sort').locator('select')
  for (const v of [
    'name',
    'title',
    'artist',
    'album',
    'filename',
    'duration',
    'created',
    'modified',
    'accessed',
    'bytes'
  ]) {
    await select.selectOption(v)
    await expectPref('sort', v)
  }
  await option('desc', '降序')
  await expectPref('desc', true)
  await toggle('rememberSort', false)
  await expectPref('desc', false)
  await expectPref('sort', '')
  await toggle('rememberSort', true)
  await select.selectOption('artist')
  await option('desc', '降序')
  await w.locator('.pref-grid nav [data-page="downloads"]').click()
  await option('customTemplate', '自定义')
  const pattern = row('downloadPattern').locator('input')
  await pattern.fill('{title} · {id}')
  await pattern.press('Enter')
  await expectPref('downloadPattern', '{title} · {id}')
  await option('customTemplate', '标题在前')
  await expectPref('downloadPattern', '{title} - {artist}')
  await option('customTemplate', '歌手在前')
  await expectPref('downloadPattern', '{artist} - {title}')
  await option('customTemplate', '自定义')
  await expectPref('downloadPattern', '{title} · {id}')
  await toggle('verbatimTimeline', false)
  await row('lyricLrcCopy').waitFor({ state: 'hidden' })
  await expectPref('verbatimTimeline', false)
  await w.locator('.pref-grid nav [data-page="storage"]').click()
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, dir)
  await row('cacheLocation').getByText('选择目录', { exact: true }).click()
  await page.getByText(/重启后使用/).waitFor()
  const location = JSON.parse(await send({ type: 'cacheLocation' }))
  assert.equal(location.next, join(dir, 'LightMusic Media Cache'))
  assert.notEqual(location.active, location.next)
  await toggle('diskCache', true)
  await option('cachePolicy', '仅手动')
  await row('cacheLimit').locator('input').fill('128')
  await row('cacheLimit').locator('input').press('Enter')
  await expectPref('cacheLimit', 128)
  console.log('PASS settings UI, sorting, template restore, timing, cache location and audio bypass')
  await w.locator('.pref-grid nav [data-page="engine"]').click()
  await page.locator('.engine-trend').waitFor()
  assert.equal(await page.locator('.engine-flow > div').count(), 3)
  assert.equal(await page.evaluate((el) => el.scrollWidth > el.clientWidth), false)
  await option('decoderCheck', '检测')
  assert.equal(await page.locator('.engine-report li').count(), 9)
  assert.equal(await page.getByText('复制诊断').count(), 0)
  await page.getByText('诊断详情', { exact: true }).click()
  const text = page.getByLabel('诊断报告', { exact: true })
  await w.waitForFunction(() => document.querySelector('.engine-diagnostics textarea')?.value)
  await text.press('Control+a')
  assert(await text.evaluate((el) => el.selectionEnd === el.value.length && el.readOnly))
  const report = await text.inputValue()
  assert.match(report, /Chromium.*Web Audio/)
  assert.match(report, /已旁路/)
  assert.match(report, /FLAC/)
  assert(!report.includes(dir))
  assert.match(report, /Buffered · /)
  assert.match(report, /Cache hits · /)
  await tabs.nth(1).click()
  await row('foliaProfiles').waitFor()
  assert.equal(await page.locator('[data-pref^=tune]').count(),0)
  assert.match(await page.locator('.folia-panel-guide').innerText(),/单独设置/)
  await click('样式与参数')
  await w.locator('[data-edit=tune]').click()
  const effect = w.frameLocator('.fx-parameters iframe')
  await effect.getByText('雪地',{exact:true}).click()
  await effect.getByText('Folia',{exact:true}).click()
  const words = effect.getByLabel('着色词语', {exact:true})
  await words.fill('夜空，海，光')
  await click('仅保存')
  await w.locator('.styles').waitFor()
  await expectPref('tuneScene', 'snow')
  await expectPref('tuneCharacter', 'folia')
  await expectPref('tuneKeywords', '夜空，海，光')
  console.log(
    'PASS five brightness modes, three color sources, independent list motion, codec query and private diagnostic report'
  )
  await w.keyboard.press('Escape')
  await w.locator('.styles').waitFor({ state: 'hidden' })
  await w.locator('.pref-page[data-page=lyrics]').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.pref-grid').waitFor({ state: 'hidden' })
  await click('打开播放页')
  await send({ type: 'seek', session: (await state()).session, time: 1.3 })
  const lead = w.locator('.line.now .line-body').first()
  await lead.locator('.word ruby rt').first().waitFor()
  const notes = () => lead.locator('rt').allTextContents()
  const original = await state()
  assert.equal(original.lines[1].furigana.map((x) => x.reading).join(''), 'よぞらみあ')
  assert.equal((await notes()).join(''), 'きょうあおそら')
  assert.equal(original.lines[0].roman, undefined)
  assert.equal(original.lines[2].furigana[0].reading, 'とうきょう')
  assert.equal(original.lines[3].furigana, undefined)
  assert.equal(original.lines[4].furigana, undefined)
  assert.equal(await lead.locator('.word').count(), 5)
  // 原文行本身可能已有 data-track="text"，此时不应出现其他轨道。
  assert.equal(original.lines[0].text, '今日は青い空')
  assert.equal(await lead.locator('[data-track]:not([data-track=text])').count(), 0)
  await w.waitForTimeout(450)
  const snap = (window, name) => window.screenshot({ path: join(shots, name + '.png') })
  await snap(w, 'timed')
  await set({ romaji: true, translation: true })
  await lead.locator('rt').first().waitFor()
  assert.equal(await lead.locator('[data-track=roman]').textContent(), 'supplied')
  assert.equal(await lead.locator('[data-track=sub]').textContent(), '今天的蓝天')
  await snap(w, 'bilingual')
  if ('lyricReadingFirst' in original.prefs) {
    const tracks = () => lead.locator('[data-track]').evaluateAll((els) => els.map((el) => el.dataset.track))
    assert.deepEqual(await tracks(), ['text', 'roman', 'sub'])
    await set({ lyricReadingFirst: true })
    await lead.locator('div[data-track=roman]').waitFor()
    assert.deepEqual(await tracks(), ['roman', 'text', 'sub'])
    await set({ lyricHideOriginal: true })
    await lead.locator('[data-track=text]').waitFor({ state: 'detached' })
    assert.deepEqual(await tracks(), ['roman', 'sub'])
    assert.equal((await state()).lines[0].text, '今日は青い空')
    await set({ lyricReadingFirst: false, lyricHideOriginal: false })
    await lead.locator('div[data-track=text]').waitFor()
    assert.deepEqual(await tracks(), ['text', 'roman', 'sub'])
    console.log('PASS romanization order, hidden original and restoring all three tracks')
  }
  const next = app.waitForEvent('window', { timeout: 8500 })
  await send({ type: 'desktop' })
  const desk = await next
  await desk.locator('.desk-lines rt').first().waitFor({ timeout: 8000 })
  await desk.waitForTimeout(400)
  await snap(desk, 'desktop')
  await send({ type: 'desktop' })
  await set({ wordByWord: false })
  await lead.locator('.word').first().waitFor({ state: 'hidden' })
  assert.equal((await notes()).join(''), 'きょうあおそら')
  await click('歌词选项')
  await w.locator('.popup-menu').getByText('日语假名注音', { exact: true }).click()
  await w.locator('.line rt').first().waitFor({ state: 'hidden' })
  await expectPref('furigana', false)
  await expectPref('romaji', true)
  assert.equal((await state()).lines[0].text, '今日は青い空')
  await set({ furigana: true })
  await set({ furigana: false })
  await w.waitForTimeout(650)
  assert.equal(await w.locator('.line rt').count(), 0)
  await set({ furigana: true, romaji: false })
  await lead.locator('rt').first().waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS live Japanese ruby, timed / plain, independent romanization and translation, desktop, cancelled work and lyric menu'
  )
} finally {
  await app.close()
}
const again = await launch()
try {
  const w = await again.firstWindow()
  await w.locator('main').waitFor({ timeout: 10000 })
  const { prefs } = await w.evaluate(() => window.light.initial())
  for (const [k, v] of Object.entries({
    furigana: true,
    romaji: false,
    sort: 'artist',
    desc: true,
    downloadPattern: '{title} · {id}',
    verbatimTimeline: false,
    effectsOn: false,
    cacheLimit: 128
  }))
    assert.equal(prefs[k], v, k)
  const folder = JSON.parse(await w.evaluate(() => window.light.send({ type: 'cacheLocation' })))
  assert.equal(folder.active, join(dir, 'LightMusic Media Cache'))
  console.log('PASS restart and active cache location')
  w.setDefaultTimeout(7000)
  await exerciseSettings(w)
} finally {
  await again.close()
}
if (replay) await verifyRestart(launch, replay)
