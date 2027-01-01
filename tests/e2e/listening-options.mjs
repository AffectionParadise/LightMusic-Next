import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { temporaryProfile, ownApplication } from '../helpers/electron-session.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'

await using profile = await temporaryProfile('lm-listening-options-')
const ids = ['plain', 'tagged']
const data = Object.fromEntries(ids.map((id, index) => {
  const path = join(profile.path, id + '.wav')
  writeFileSync(path, guideWave(6))
  return [id, {
    id, path, duration: 6, format: 'WAV', title: '本地录音 ' + index, artist: '轻音', album: '测试',
    ...(index ? { bpm: 123 } : {}), qualityChecked: true, coverChecked: true
  }]
}))
// 两个录音重复入队，滚动后只能按位置键核对选中项和锚点。
const queue = Array.from({ length: 288 }, (_, i) => ({ key: 'row' + i, id: ids[i % ids.length] }))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, queue, current: queue[0].key,
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ],
  prefs: {
    language: 'zh', languageSystem: false, hotSearch: false, autoCheckUpdates: false,
    barLayout: 'covers,queue', wallFollow: false, wallFinite: true, wallSuite: 'grid',
    wallRadioHide: false, wallCard: true, wallLook: 'solid', onlineLyrics: false
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE

async function run(restart) {
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  await using session = ownApplication(app)
  const w = await session.firstWindow()
  w.setDefaultTimeout(7000)
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  const size = await app.browserWindow(w)
  await size.evaluate(win => win.setContentSize(1400, 900))
  const read = () => w.evaluate(() => window.light.initial())
  const preference = (key, value) => w.waitForFunction(async ([key, value]) =>
    (await window.light.initial()).prefs[key] === value, [key, value])
  const action = async name => {
    await w.locator('.dock-card .track-more').click()
    await w.getByRole('menuitem', { name }).click()
  }
  const close = async panel => {
    await w.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
  }
  await action('定时停止')
  const card = w.locator('.sleep-card')
  const minutes = card.locator('.sleep-content:not([inert]) [data-pref="sleepTimer"] input')
  const save = card.getByRole('button', { name: '设为默认' })
  assert.equal(await minutes.inputValue(), restart ? '47' : '30')
  if (!restart) {
    await minutes.fill('0')
    assert.ok(await save.isDisabled())
    await minutes.fill('47')
    await save.click()
    await preference('sleepDefaultMinutes', 47)
    assert.equal((await read()).tools.timer, undefined)
    await card.getByRole('button', { name: '开始计时' }).click()
    await card.getByRole('button', { name: '修改', exact: true }).click()
    const timer = (await read()).tools.timer
    assert.ok(timer > Date.now())
    assert.equal(await minutes.inputValue(), '47')
    await minutes.fill('15')
    await save.click()
    await preference('sleepDefaultMinutes', 15)
    assert.equal((await read()).tools.timer, timer)
    await minutes.fill('47')
    await save.click()
    await preference('sleepDefaultMinutes', 47)
    await card.getByRole('button', { name: '返回', exact: true }).click()
    await card.getByRole('button', { name: '取消定时' }).click()
    await w.waitForFunction(async () => !(await window.light.initial()).tools.timer)
  }
  if (await card.isVisible()) await close(card)
  console.log('PASS 定时器预填与运行中计划隔离', { restart })

  await action('播放工具')
  const tools = w.getByRole('dialog', { name: '播放工具' })
  const bpm = tools.getByRole('spinbutton', { name: 'BPM' })
  const beats = n => tools.locator('[data-pref="practiceBeats"]').getByRole('button', { name: n + ' 拍', exact: true })
  const keep = tools.locator('.practice-defaults button')
  const originalTempo = (await read()).tracks.plain.bpm
  assert.equal(await bpm.inputValue(), restart ? '92' : '100')
  assert.equal(await beats(restart ? 6 : 4).getAttribute('aria-pressed'), 'true')
  if (!restart) {
    await bpm.fill('92')
    await beats(6).click()
    await keep.click()
    await preference('practiceDefaultBpm', 92)
    await preference('practiceDefaultBeats', 6)
    assert.equal((await read()).tracks.plain.bpm, originalTempo)
    await tools.getByRole('button', { name: '倒数一小节后播放' }).click()
    await tools.getByRole('button', { name: '取消倒数' }).waitFor()
    assert.ok(await keep.isDisabled())
    assert.ok(await bpm.isDisabled())
    await tools.getByRole('button', { name: '取消倒数' }).click()
    assert.equal((await read()).playing, false)
  }
  console.log('PASS 练习拍数与速度预设', { restart })

  const check = (scope, key) => scope.locator('[data-pref="' + key + '"] input[type=checkbox]').first()
  const playback = () => tools.getByText('播放偏好', { exact: true }).first().click()
  const shared = [['playback', 'rememberLongMedia', true], ['desktop', 'privateControls', false]]
  await playback()
  for (const [, key, initial] of shared) {
    const box = check(tools, key)
    assert.equal(await box.isChecked(), initial)
    await box.click()
    await preference(key, !initial)
  }
  await close(tools)
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  for (const [page, key, initial] of shared) {
    await w.locator('.pref-grid nav [data-page="' + page + '"]').click()
    const box = check(w.locator('.pref-page[data-page="' + page + '"]'), key)
    assert.equal(await box.isChecked(), !initial)
    await box.click()
    await preference(key, initial)
  }
  await w.getByRole('button', { name: '完成', exact: true }).first().click()
  await w.locator('.pref-grid').waitFor({state: 'hidden'})
  await action('播放工具')
  await playback()
  for (const [, key, initial] of shared) assert.equal(await check(tools, key).isChecked(), initial)
  await close(tools)
  console.log('PASS 播放工具和设置页双向同步', { restart })

  await w.getByRole('button', { name: '选歌', exact: true }).first().click()
  const wall = w.locator('.cover-wall')
  const density = w.locator('.wall-density select')
  const tiles = wall.locator('.wall-tile')
  await tiles.first().waitFor()
  assert.equal(await density.inputValue(), restart ? 'compact' : 'standard')
  const frame = () => w.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const geometry = () => wall.evaluate(el => {
    const rows = [...el.querySelectorAll('.wall-row')]
    const stride = parseFloat(rows[1].style.top) - parseFloat(rows[0].style.top)
    const row = rows.find(r => +r.style.getPropertyValue('--wall-row') === Math.floor(el.scrollTop / stride))
    return {
      width: parseFloat(el.querySelector('.wall-surface').style.getPropertyValue('--tile-width')),
      stride, top: el.scrollTop, height: el.clientHeight,
      entries: [...row.querySelectorAll('.wall-tile')].map(tile => tile.dataset.entry)
    }
  })
  const change = async value => {
    await density.selectOption(value)
    await preference('wallDensity', value)
    await frame()
    return geometry()
  }
  if (!restart) {
    for (const [suite, label] of [['grid', '网格'], ['bravais', '布拉维'], ['poster', '海报'], ['radio', '电台']]) {
      await w.locator('.wall-choice').getByRole('button', { name: label, exact: true }).click()
      await w.locator('.cover-browser[data-suite=' + suite + ']').waitFor()
      await wall.evaluate(el => { el.scrollTop = 0 })
      await frame()
      await wall.locator('.wall-tile[aria-selected=true][data-entry=row0]').waitFor()
      assert.equal(await tiles.first().getAttribute('aria-setsize'), String(queue.length))
      const regular = await change('standard')
      await wall.evaluate((el, y) => { el.scrollTop = y }, regular.stride * 5.25)
      await frame()
      const anchor = await geometry()
      const compact = await change('compact')
      const spacious = await change('spacious')
      assert.ok(compact.width < regular.width && regular.width < spacious.width, suite + ' 封面尺寸')
      for (const target of [compact, spacious]) {
        assert.ok(target.entries.includes(anchor.entries[0]), suite + ' 保留原首行的队列键')
        if (target.height >= target.stride * 2)
          assert.ok(Math.abs(target.top % target.stride - target.stride / 4) <= 1, suite + ' 行内相对偏移')
      }
      await change('compact')
      assert.equal((await read()).current, queue[0].key)
      console.log('PASS 密度与首行定位', suite, [compact.width, regular.width, spacious.width])
    }
  }
  assert.deepEqual(errors, [])
}

await run(false)
await run(true)
console.log('PASS 静音重启恢复定时、预备拍和封面密度')
