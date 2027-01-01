import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { temporaryProfile, ownApplication } from '../helpers/electron-session.mjs'

// 在服务边界记录调用。保留真实的输入、计时、查询、翻页、主进程历史写入和页面生命周期。
await using profile = await temporaryProfile('lm-search-options-')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data: {}, lists: [], searches: ['已有记录'],
  prefs: { language: 'zh', languageSystem: false, reduce: true, autoCheckUpdates: false,
    suggest: true, hotSearch: false, pageSize: 30, autoLoadNetworkPages: false,
    suggestionDelayMs: 600, pauseSearchHistoryInPrivate: true, pauseSuggestionsInPrivate: true }
}))
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
await using session = ownApplication(app)
await app.evaluate(() => {
  globalThis.calls = { tips: [], pages: [] }
  globalThis.fetch = async input => {
    const url = new URL(input.url || input)
    if (url.hostname === 'wapi.kuwo.cn' && url.pathname.endsWith('/searchKey')) {
      const key = url.searchParams.get('key')
      globalThis.calls.tips.push([key, Date.now()])
      if (key === '迟到') await new Promise(resolve => { globalThis.late = resolve })
      return Response.json({ data: ['RELWORD=' + key + '的建议'] })
    }
    if (url.hostname === 'search.kuwo.cn' && url.pathname === '/r.s') {
      const page = Number(url.searchParams.get('pn'))
      const term = url.searchParams.get('all')
      globalThis.calls.pages.push([term, page])
      const abslist = Array.from({ length: page ? 1 : 30 }, (_, i) => {
        const id = page * 30 + i + 1
        return { DC_TARGETID: String(id), SONGNAME: term + ' ' + id, ARTIST: '测试', DURATION: 121 }
      })
      return Response.json({ abslist })
    }
    return new Response(null, { status: 403 })
  }
})
const w = await session.firstWindow()
w.setDefaultTimeout(8000)
const calls = () => app.evaluate(() => globalThis.calls)
const send = command => w.evaluate(c => window.light.send(c), command)
const privacy = enabled => send({ type: 'history', action: 'privacy', enabled })
const history = () => w.evaluate(async () => (await window.light.initial()).searches)
const errors = []
w.on('pageerror', error => errors.push(error.message))
await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
await w.getByLabel('搜索音源', { exact: true }).selectOption('KW')
const input = w.getByLabel('搜索在线歌曲', { exact: true })
const tips = w.locator('#lookup-suggestions')
const start = Date.now()
await input.fill('短')
await input.fill('停顿')
await tips.getByText('停顿的建议', { exact: true }).waitFor()
const initial = (await calls()).tips
assert.deepEqual(initial.map(([key]) => key), ['停顿'])
assert.ok(initial[0][1] - start >= 580)
await input.fill('迟到')
// 等到服务实际收到请求再切入私密播放，避免把尚未发出的请求误当成迟到回包。
await app.evaluate(async () => {
  const deadline = Date.now() + 8000
  while (!globalThis.late && Date.now() < deadline)
    await new Promise(resolve => setTimeout(resolve, 20))
  if (!globalThis.late) throw Error('未收到待挂起的搜索建议请求')
})
assert.deepEqual((await calls()).tips.map(([key]) => key), ['停顿', '迟到'])
await privacy(true)
await app.evaluate(() => globalThis.late())
await input.fill('私密查询')
await w.waitForTimeout(750)
assert.equal(await tips.count(), 0)
assert.equal((await calls()).tips.length, 2)
assert.ok(await input.evaluate(el => el === document.activeElement))
await input.press('Enter')
await w.getByText('私密查询 1', { exact: true }).first().waitFor()
const scroll = w.locator('.search-page .scroll:has(.track.item)')
await scroll.evaluate(el => { el.scrollTop = el.scrollHeight })
await w.getByText('私密查询 30', { exact: true }).first().waitFor()
await w.waitForTimeout(220)
assert.deepEqual((await calls()).pages, [['私密查询', 0]])
assert.deepEqual(await history(), ['已有记录'])
await scroll.locator('.lazy-tail').click()
await w.getByText('私密查询 31', { exact: true }).first().waitFor()
assert.deepEqual((await calls()).pages, [['私密查询', 0], ['私密查询', 1]])
assert.deepEqual(await history(), ['已有记录'])
await privacy(false)
await w.waitForTimeout(750)
assert.equal((await calls()).tips.length, 2)
await input.fill('普通查询')
await tips.getByText('普通查询的建议', { exact: true }).waitFor()
await input.press('Enter')
await w.getByText('普通查询 1', { exact: true }).first().waitFor()
assert.deepEqual(await history(), ['普通查询', '已有记录'])
assert.deepEqual(errors, [])
console.log('PASS 私密播放取消迟到建议、主动搜索与历史隔离、停顿时间和手动分页', await calls())
