import '../helpers/test-output.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-commons-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })

// 旧版资料同时保留曲目和选源偏好。检查元数据即可，不向平台请求示例录音。
const file = join(profile.path, 'library.json')
const key = '37_' + 'c'.repeat(40)
const id = 'WM-' + createHash('sha256').update(key).digest('hex')
const title = '旧版无损录音'
const artist = '测试演奏者'
const remote = { id: key, source: 19, name: title, artist, albumName: '', duration: 175, qualityType: 1, fileSize: 16000000 }
const track = {
  id, title, artist, album: '', duration: 175, source: 'WM', format: 'WM', remote,
  video: false, qualityChecked: true, coverChecked: true
}
writeFileSync(file, JSON.stringify({
  version: 1,
  data: { [id]: track },
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [id] }
  ],
  queue: [{ id, key: 'entry' }],
  current: 'entry',
  sourceMemory: { music: 'WM', discover: 'WM', artist: 'QQ' },
  prefs: {
    language: 'zh', followOS: false, theme: 'default', rememberSources: true, rememberLibraryPage: false,
    defaultSource: 'WM', fixedPage: 'discover', fixedSource: 'WM', autoCheckUpdates: false, onlineLyrics: false,
    hotSearch: false, suggest: false, autoResume: false, reduce: true, output: 'browser'
  }
}))

for (const restart of [false, true]) {
  const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  try {
    const w = await app.firstWindow()
    w.setDefaultTimeout(12000)
    const errors = []
    w.on('pageerror', error => errors.push(error.message))
    const nav = name => w.locator('aside .nav').filter({ hasText: name }).first().click()
    const shot = async name => {
      if (shots && !restart) await w.screenshot({ path: join(shots, 'wm-' + name + '.png') })
    }
    const picker = async (label, expected) => {
      const box = w.getByLabel(label, { exact: true })
      await box.waitFor()
      const choices = await box.evaluate(el => Array.from(el.options, o => o.value))
      console.log(label, await box.inputValue(), choices.join(','))
      assert.ok(choices.includes('NC') && choices.includes('ALL') && !choices.includes('WM'))
      assert.equal(await box.inputValue(), expected)
      assert.equal(await box.locator('..').getAttribute('data-source'), expected)
      return box
    }
    await w.locator('aside .nav').first().waitFor()
    await w.keyboard.press('Escape')
    const s = await w.evaluate(() => window.light.initial())
    assert.equal(s.prefs.defaultSource, restart ? 'QQ' : 'ALL')
    assert.equal(s.prefs.fixedSource, '')
    assert.equal(s.sourceMemory.music, restart ? 'KG' : undefined)
    assert.equal(s.sourceMemory.discover, undefined)
    assert.equal(s.sourceMemory.artist, 'QQ')
    assert.equal(s.tracks[id].source, 'WM')
    assert.ok(s.lists.find(list => list.id === 'liked').ids.includes(id))
    assert.ok(s.queue.some(item => item.id === id && item.key === s.current))
    await picker('推荐音源', 'NC')
    await w.locator('footer .track-more').click()
    await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).click()
    const info = w.getByRole('dialog', { name: '音频信息' })
    assert.equal(await info.locator('h3').innerText(), title)
    assert.equal(await info.locator('.info-origin strong').innerText(), '维基共享')
    await shot('saved')
    await w.keyboard.press('Escape')
    await nav('搜索')
    await picker('搜索音源', restart ? 'KG' : 'ALL')
    if (!restart) {
      await w.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
      const dialog = w.locator('dialog.command-palette')
      await dialog.getByRole('combobox').fill('搜索 测试')
      const rail = dialog.getByRole('group', { name: '搜索音源', exact: true })
      await rail.waitFor()
      const labels = (await rail.locator('button').allTextContents()).join(',')
      console.log('命令面板', labels)
      assert.match(labels, /网易云/)
      assert.doesNotMatch(labels, /维基共享|WM/)
      await shot('commands')
      await dialog.getByRole('combobox').fill('搜索 @WM 测试')
      await dialog.locator('[data-command=search][aria-disabled=true]').waitFor()
      await dialog.getByRole('button', { name: '关闭', exact: true }).click()
      await dialog.waitFor({ state: 'hidden' })
    }
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    if (!restart) {
      await w.locator('.pref-grid nav [data-page=general]').click()
      const fixed = w.locator('[data-pref=fixedSource] select')
      const values = await fixed.evaluate(el => Array.from(el.options, o => o.value))
      console.log('固定推荐页', await fixed.inputValue(), values.join(','))
      assert.equal(await fixed.inputValue(), 'NC')
      assert.ok(values.includes('NC') && !values.includes('WM'))
      await w.locator('.pref-grid nav [data-page=search]').click()
      const included = w.locator('.lookup-source-options')
      await included.scrollIntoViewIfNeeded()
      const labels = (await included.locator('label').allTextContents()).join(',')
      console.log('综合搜索', labels)
      assert.match(labels, /网易云/)
      assert.doesNotMatch(labels, /维基共享|WM/)
      await shot('combined')
    }
    await w.locator('.pref-grid nav [data-page=sources]').click()
    const defaults = await picker('默认搜索来源', restart ? 'QQ' : 'ALL')
    if (!restart) {
      await defaults.selectOption('QQ')
      await defaults.locator('option[value=QQ]:checked').waitFor({ state: 'attached' })
      assert.equal(await w.evaluate(async () => (await window.light.initial()).prefs.defaultSource), 'QQ')
      await w.keyboard.press('Escape')
      await w.locator('.pref-grid').waitFor({ state: 'hidden' })
      await nav('搜索')
      const search = await picker('搜索音源', 'QQ')
      await search.selectOption('KG')
      await search.locator('option[value=KG]:checked').waitFor({ state: 'attached' })
      assert.equal(await w.evaluate(async () => (await window.light.initial()).sourceMemory.music), 'KG')
    }
    assert.deepEqual(errors, [])
  } finally {
    await app.close()
  }
  const saved = JSON.parse(readFileSync(file, 'utf8')).data[id]
  assert.equal(saved.remote.id, key)
  assert.equal(saved.remote.source, 19)
  console.log('PASS', restart ? '重启后的偏好和曲目' : '旧版选源回退和曲目信息')
}
