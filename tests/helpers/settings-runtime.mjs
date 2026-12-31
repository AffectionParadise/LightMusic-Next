import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
const read = (w) => w.evaluate(() => window.light.initial())
const send = (w, command) => w.evaluate((c) => window.light.send(c), command)
const set = (w, patch) => send(w, { type: 'settings', patch })
const page = (w, id) => w.locator('.pref-grid nav [data-page="' + id + '"]').click()

// 默认配置不会显示全部依赖控件。
export async function collectConditional(w, values) {
  const original = (await read(w)).prefs
  const patch = {
    transition: 'automix',
    cardMode: 'timed',
    islandLyricOnly: true,
    crossLyrics: 'best',
    romaji: true,
    translation: true
  }
  await set(w, patch)
  for (const [id, keys] of Object.entries({
    appearance: ['cardOnHome', 'cardInPlayer'],
    lyrics: ['keepWordLyrics'],
    mini: ['islandLyricBackground'],
    playback: [
      'mixStretch',
      'mixGlide',
      'mixVocals',
      'mixProtect',
      'mixBass',
      'mixLevel',
      'mixTail',
      'mixSkipIntro',
      'mixAlbum'
    ]
  })) {
    await page(w, id)
    for (const key of keys) {
      const box = w.locator('.pref-page [data-pref="' + key + '"] input[type=checkbox]').first()
      const before = await box.isChecked()
      await box.click()
      assert.equal((await read(w)).prefs[key], !before, key)
      values[key] = !before
      await box.click()
      assert.equal((await read(w)).prefs[key], before, key)
    }
  }
  // 罗马音顺序已移至普通歌词参数，保存前的草稿不应影响正在播放的歌词。
  await page(w, 'lyrics')
  await w.getByRole('button', { name: '样式与参数', exact: true }).click()
  const regular = w.locator('[data-edit=normal]')
  await regular.click()
  const order = w.frameLocator('.fx-parameters iframe[data-ready]')
    .locator('.st-row:has([data-regular=lyricReadingFirst]) input:enabled')
  assert.equal(await order.isChecked(), original.lyricReadingFirst)
  await order.click()
  values.lyricReadingFirst = !original.lyricReadingFirst
  assert.equal(await order.isChecked(), values.lyricReadingFirst)
  assert.equal((await read(w)).prefs.lyricReadingFirst, original.lyricReadingFirst)
  await w.getByRole('button', { name: original.style === 'normal' ? '保存' : '仅保存', exact: true }).click()
  // 保存当前样式直接关闭样式面板，保存非当前样式仅退回样式列表。
  if (original.style !== 'normal') {
    await regular.waitFor()
    await w.keyboard.press('Escape')
  }
  await w.locator('.pref-page[data-page=lyrics]').waitFor()
  const saved = (await read(w)).prefs
  assert.equal(saved.style, original.style)
  assert.equal(saved.lyricReadingFirst, values.lyricReadingFirst)
  await set(w, { ...Object.fromEntries(Object.keys(patch).map((k) => [k, original[k]])),
    lyricReadingFirst: original.lyricReadingFirst })
  assert.equal((await read(w)).prefs.lyricReadingFirst, original.lyricReadingFirst)
}

const actual = (s, key) => (['blur', 'shade'].includes(key) ? s.scenes.home?.[key] : s.prefs[key])
async function main(app) {
  const w = await app.firstWindow()
  await w.locator('main').waitFor({ timeout: 9500 })
  return w
}
async function check(w, values, stage) {
  const state = await read(w)
  const mismatches = Object.keys(values).filter((k) => !isDeepStrictEqual(actual(state, k), values[k]))
  for (const key of mismatches) console.log('mismatch', stage, key, values[key], actual(state, key))
  assert.deepEqual(mismatches, [], stage)
}

// 使用界面实测值，每测一行都恢复，避免开关隐藏下一项。通过正常命令重新应用，禁止序列化替代曲库。
// 启动前后逐字段比对。
export async function verifyRestart(launch, values) {
  const { home, blur, shade, rememberSort, ...prefs } = values
  delete values.home
  assert.ok(home && rememberSort === false)
  console.log('Collected', Object.keys(values).length, Object.keys(values).sort().join(' '))
  const app = await launch()
  try {
    const w = await main(app)
    await send(w, { type: 'picture', key: 'home', value: { ...home, blur, shade } })
    await set(w, { ...prefs, rememberSort: true })
    await check(w, { ...prefs, blur, shade }, 'applied')
  } finally {
    await app.close()
  }
  const again = await launch()
  try {
    const w = await main(again)
    await check(w, { ...prefs, blur, shade }, 'restarted')
    console.log('PASS restart', Object.keys(values).length - 1)
    await set(w, { rememberSort: false })
    await check(w, { sort: '', desc: false, rememberSort: false }, 'sort disabled')
  } finally {
    await again.close()
  }
  const last = await launch()
  try {
    const w = await main(last)
    await check(w, { sort: '', desc: false, rememberSort: false }, 'sort after restart')
    console.log('PASS disabling sort memory clears ordering and persists')
  } finally {
    await last.close()
  }
}
