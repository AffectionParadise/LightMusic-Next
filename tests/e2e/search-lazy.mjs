import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), '轻音 搜索续载 ')) }
delete env.ELECTRON_RUN_AS_NODE
const packaged = process.argv.includes('--packaged')
const app = await electron.launch({
  env,
  executablePath: packaged
    ? resolve(process.env.PACKAGED_EXE || 'dist/win-unpacked/LightMusic.exe')
    : undefined,
  args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio']
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  await app.evaluate(() => {
    globalThis.searchCalls = []
    let fail = true
    globalThis.fetch = async (input) => {
      const u = new URL(input)
      if (u.pathname === '/revision/search/main' && u.searchParams.get('core') === 'track') {
        if (!globalThis.recoverXm) return new Response(null, { status: 503 })
        const page = Number(u.searchParams.get('page'))
        globalThis.searchCalls.push(['XM', page])
        const docs = [{ id: 500 + page, title: '恢复的节目 ' + page, nickname: '测试', duration: 150 }]
        return Response.json({ data: { track: { docs } } })
      }
      if (u.pathname === '/sound/getcatalogleaves')
        return Response.json([
          { son: { a: { catalog_name: '有声书', id: 91 }, b: { catalog_name: '广播剧', id: 92 } } }
        ])
      if (u.pathname === '/sound/getsearch') {
        const page = Number(u.searchParams.get('p')),
          cat = u.searchParams.get('cid')
        globalThis.searchCalls.push(['ME', cat, page])
        const data = Array.from({ length: page === 1 ? 30 : 1 }, (_, i) => ({
          id: page * 100 + i,
          soundstr: (cat || '全部') + ' 节目 ' + ((page - 1) * 30 + i + 1),
          username: '测试主播',
          duration: 118000
        }))
        return Response.json({ info: { Datas: data } })
      }
      if (u.hostname !== 'search.kuwo.cn' || u.pathname !== '/r.s')
        return new Response(null, { status: 403 })
      const page = Number(u.searchParams.get('pn')),
        term = u.searchParams.get('all')
      globalThis.searchCalls.push([term, page])
      if (page === 1 && fail) {
        fail = false
        return new Response(null, { status: 503 })
      }
      if (term === '旧搜索' && page === 1)
        await new Promise((resolve) => {
          globalThis.finishSearch = resolve
        })
      const offset = Math.min(1, page) * 30
      const abslist = Array.from({ length: 30 }, (_, i) => ({
        DC_TARGETID: String(offset + i + 1),
        SONGNAME: term + ' ' + (offset + i + 1),
        ARTIST: '测试乐团',
        DURATION: 121
      }))
      return Response.json({ abslist })
    }
  })
  const calls = () => app.evaluate(() => globalThis.searchCalls)
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const picker = w.getByLabel('搜索音源', { exact: true })
  await picker.selectOption('KW')
  const input = w.getByLabel('搜索在线歌曲', { exact: true })
  const search = async (text) => {
    await input.fill(text)
    await input.press('Enter')
    await w
      .getByText(text + ' 1', { exact: true })
      .first()
      .waitFor()
  }
  const scroll = w.locator('.search-page .scroll:has(.track.item)')
  const end = async (root) => root.evaluate((el) => (el.scrollTop = el.scrollHeight))
  // The API provides 30 items per request. This test exercises scroll and
  // manual retry at that boundary. Larger display batches prefill automatically.
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { pageSize: 30 } }))
  assert.equal((await w.evaluate(() => window.light.initial())).prefs.pageSize, 30)
  await search('酷我')
  assert.deepEqual(await calls(), [['酷我', 0]])
  await end(scroll)
  const retry = scroll.locator('.lazy-tail[data-state="failed"]')
  const marker = scroll.locator('.list-end')
  await retry.waitFor()
  assert.equal(await marker.count(), 0)
  await w.getByText('酷我 30', { exact: true }).first().waitFor()
  await retry.click()
  await w.getByText('酷我 31', { exact: true }).first().waitFor()
  assert(await scroll.evaluate((el) => el.scrollTop > 0))
  await end(scroll)
  await w.getByText('酷我 60', { exact: true }).first().waitFor()
  await scroll.locator('.lazy-tail').waitFor({ state: 'detached' })
  await marker.waitFor()
  assert.equal(await marker.count(), 1)
  assert.match(await marker.innerText(), /到底/)
  assert.deepEqual(await w.evaluate(async () => (await window.light.initial()).partial), [])
  await end(scroll)
  assert.ok(await marker.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    return el.tabIndex < 0 && el.scrollWidth <= el.clientWidth &&
      rect.bottom <= el.parentElement.getBoundingClientRect().bottom + 1 &&
      rect.bottom <= document.querySelector('main > footer').getBoundingClientRect().top + 1
  }), 'end marker stays above the player without adding a tab stop')
  await scroll.evaluate((el) => (el.scrollTop = 0))
  await w.getByText('酷我 1', { exact: true }).first().waitFor()
  assert.deepEqual(await calls(), [
    ['酷我', 0],
    ['酷我', 1],
    ['酷我', 1],
    ['酷我', 2]
  ])
  console.log('PASS Kuwo scroll, failed request retry, original order and repeated last page')
  await search('旧搜索')
  await end(scroll)
  await scroll.locator('.lazy-tail[data-state="busy"]').waitFor()
  assert.equal(await marker.count(), 0)
  await search('新搜索')
  await app.evaluate(() => globalThis.finishSearch())
  assert.deepEqual((await calls()).slice(-2), [
    ['旧搜索', 1],
    ['新搜索', 0]
  ])
  await w.getByText('新搜索 1', { exact: true }).first().waitFor()
  assert.equal(await marker.count(), 0)
  assert.equal(await w.getByText('旧搜索 31', { exact: true }).count(), 0)
  assert.deepEqual((await w.evaluate(() => window.light.initial())).searches, ['新搜索', '旧搜索', '酷我'])
  await w.getByLabel('搜索类型', { exact: true }).selectOption('programSearch')
  await picker.selectOption('ME')
  const category = w.getByLabel('筛选节目分类', { exact: true })
  await category.selectOption('广播剧')
  await w.getByText('92 节目 1', { exact: true }).first().waitFor()
  await end(w.locator('.catalogue-scroll'))
  await w.getByText('92 节目 31', { exact: true }).first().waitFor()
  assert.equal(await w.locator('.resource-song').count(), 31)
  assert.deepEqual((await calls()).slice(-3), [
    ['ME', '', 1],
    ['ME', '92', 1],
    ['ME', '92', 2]
  ])
  await category.selectOption('有声书')
  await w.getByText('91 节目 1', { exact: true }).first().waitFor()
  assert.equal(await w.locator('.resource-song').count(), 30)
  await picker.selectOption('ALL')
  await w.getByText('全部 节目 1', { exact: true }).first().waitFor()
  assert.match(await category.locator('option[value="广播剧"]').innerText(), /猫耳/)
  const callsBefore = (await calls()).length
  await category.selectOption('广播剧')
  await w.getByText('92 节目 1', { exact: true }).first().waitFor()
  await end(w.locator('.catalogue-scroll'))
  await w.getByText('92 节目 31', { exact: true }).first().waitFor()
  assert.deepEqual((await calls()).slice(callsBefore), [
    ['ME', '92', 1],
    ['ME', '92', 2]
  ])
  assert.equal(await picker.inputValue(), 'ALL')
  await category.selectOption('')
  await w.getByText('全部 节目 1', { exact: true }).first().waitFor()
  assert.equal(await w.locator('.resource-song').count(), 30)
  assert.equal(await category.inputValue(), '')
  assert.equal(await picker.inputValue(), 'ALL')
  console.log('PASS aggregate programme category, paging, reset and retained source')
  await app.evaluate(() => {
    globalThis.recoverXm = true
  })
  await end(w.locator('.catalogue-scroll'))
  await w.getByText('恢复的节目 2', { exact: true }).first().waitFor()
  assert.equal(await w.locator('.catalogue-scroll .list-end').count(), 0)
  await w.getByLabel('单独重试', { exact: true }).selectOption('XM')
  await w.getByText('恢复的节目 1', { exact: true }).first().waitFor()
  assert.equal(await w.locator('.resource-song').count(), 33)
  assert.deepEqual(
    (await calls()).filter(([key]) => key === 'XM'),
    [
      ['XM', 2],
      ['XM', 1]
    ]
  )
  assert.equal(await w.locator('.failed-sources option[value="XM"]').count(), 0)
  console.log('PASS retry failed first page after another source and page two have succeeded')
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { pageSize: 50 } }))
  await w.getByLabel('搜索类型', { exact: true }).selectOption('music')
  await picker.selectOption('KW')
  await search('补齐批次')
  await w.waitForFunction(async () =>
    Object.values((await window.light.initial()).tracks).some((t) => t.title === '补齐批次 60')
  )
  assert.deepEqual(
    (await calls()).filter(([term]) => term === '补齐批次'),
    [
      ['补齐批次', 0],
      ['补齐批次', 1]
    ]
  )
  assert.equal(await marker.count(), 0)
  console.log('PASS 50-row batch fetches the next 30-item provider page automatically')
  assert.deepEqual(errors, [])
  console.log('PASS stale responses, history, Missevan categories, scroll and reset')
} finally {
  await app.close()
}
