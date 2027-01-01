import assert from 'node:assert/strict'
import { writeFileSync, readFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// 真实窗口配合离线服务返回，避免访问外部账号、写入用户资料或遥控真实设备。
const root = resolve('.scratch/runs')
mkdirSync(root, { recursive: true })
const dir = mkdtempSync(join(root, 'panel-options-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const item = {
  id: 'NC-9001', source: 'NC', format: 'NC', remote: { id: 9001 }, title: '评论排序样本',
  artist: '测试', album: '测试', duration: 32, qualityChecked: true, coverChecked: true
}
const data = { [item.id]: item }
const prefs = { language: 'zh', languageSystem: false, autoResume: false, reduce: true,
  hotSearch: false, onlineLyrics: false, autoCheckUpdates: false, annualTabEnabled: true }
writeFileSync(join(dir, 'library.json'), JSON.stringify({
  version: 1, prefs, data, queue: [{key: 'entry', id: item.id}], current: 'entry',
  lists: [{ id: 'local', title: '本地音乐', kind: 'local', ids: [item.id] },
    { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] }]
}))
async function run(restart) {
  const app = await electron.launch({args: [resolve('.'), '--mute-audio'], env})
  let w
  try {
    await app.evaluate(() => {
      globalThis.sessionQueries = 0
      globalThis.fetch = async input => {
        const url = new URL(input.url || input)
        if (url.pathname.endsWith('/v2/resource/comments'))
          return Response.json({code: 200, data: {comments: [], totalCount: 0, hasMore: false}})
        if (url.hostname === 'library.test') {
          const user = 'a'.repeat(32)
          if (url.pathname.endsWith('/Users/Me')) return Response.json({Id: user})
          if (url.pathname.endsWith('/Items')) return Response.json({Items: [], TotalRecordCount: 0})
          if (url.pathname.endsWith('/Sessions')) {
            globalThis.sessionQueries++
            return Response.json([{
              Id: 'c'.repeat(32), UserId: user, DeviceName: '离线测试设备', SupportsRemoteControl: true
            }])
          }
        }
        return new Response(null, { status: 403 })
      }
    })
    w = await app.firstWindow()
    w.setDefaultTimeout(9000)
    const errors = []
    w.on('pageerror', e => errors.push(e.message))
    const state = () => w.evaluate(() => window.light.initial())
    const preference = (key, value) => w.waitForFunction(async ([key, value]) =>
      (await window.light.initial()).prefs[key] === value, [key, value])
    const button = (scope, name) => scope.getByRole('button', { name, exact: true }).first()
    const option = name => w.getByRole('menuitemradio', { name, exact: true }).click()
    const dialog = w.locator('.media-hub')
    const open = async name => {
      await button(w, '主菜单').click()
      await w.getByRole('menuitem', { name, exact: true }).click()
      await dialog.waitFor()
    }
    const close = async () => {
      await button(dialog, '关闭').click()
      await dialog.waitFor({state: 'detached'})
    }
    await w.locator('main').waitFor()
    await open('播客订阅')
    await button(dialog, '下载设置').click()
    const confirm = w.locator('dialog.decision[open] [data-answer="confirm"]')
    const toggle = dialog.getByRole('checkbox')
    const days = dialog.locator('select[aria-label="听完后保留"]')
    const waitDays = async n => {
      await w.waitForFunction(async n => {
        const {podcasts} = await window.light.initial()
        return !podcasts.busy && (podcasts.retentionDays || 0) === n
      }, n)
      if (n) assert.equal(await days.inputValue(), String(n))
    }
    if (!restart) {
      await toggle.click()
      await confirm.waitFor()
      await w.keyboard.press('Escape')
      await confirm.waitFor({state: 'hidden'})
      await waitDays(0)
      await toggle.click()
      await confirm.click()
      await waitDays(7)
      await days.selectOption('30')
      await waitDays(30)
      await days.selectOption('14')
      await confirm.click()
      await waitDays(14)
      assert.equal(readFileSync(join(dir, 'podcast-retention'), 'utf8'), '14d-trash')
    } else {
      await waitDays(14)
      await toggle.click()
      await waitDays(0)
      assert.equal(readFileSync(join(dir, 'podcast-retention'), 'utf8'), 'off')
    }
    await close()
    console.log('PASS 播客保留、取消和重启', restart)

    const connection = await w.evaluate(() => window.light.send({
      type:'home', action:'connect', protocol:'jellyfin', address:'https://library.test', token:'test-token'
    }))
    assert.equal(connection, '')
    await open('家庭媒体库')
    if (restart) await button(dialog, '刷新设备').waitFor()
    else await button(dialog, '遥控设备').click()
    await dialog.getByText('离线测试设备').first().waitFor()
    const period = dialog.locator('[data-pref=homeRefreshSeconds] select')
    assert.equal(await period.inputValue(), restart ? '30' : '0')
    await period.selectOption(restart ? '0' : '30')
    await preference('homeRefreshSeconds', restart ? 0 : 30)
    assert.equal(await app.evaluate(() => globalThis.sessionQueries), 1)
    await close()
    await button(w, '设置').click()
    await w.locator('.pref-grid [data-page=general]').first().click()
    const other = w.locator('.pref-page [data-pref=homeRefreshSeconds] select')
    assert.equal(await other.inputValue(), restart ? '0' : '30')
    await button(w, '完成').click()
    await w.locator('.pref-grid').waitFor({state: 'hidden'})
    console.log('PASS 遥控设备双入口', restart)

    await w.locator('.dock-card .track-more').click()
    await w.getByRole('menuitem', {name: /歌曲评论/}).first().click()
    const discussion = w.getByRole('dialog', {name: '评论'})
    const order = discussion.locator('.comment-toolbar .segments [aria-pressed=true]')
    assert.equal(await order.innerText(), restart ? '热门' : '最新')
    await button(discussion, '评论初始排序').click()
    await option(restart ? '默认最新' : '默认热门')
    await preference('commentInitialOrder', restart ? 'latest' : 'hot')
    assert.equal(await order.innerText(), restart ? '热门' : '最新')
    await button(discussion, '关闭').click()
    await discussion.waitFor({state: 'hidden'})
    console.log('PASS 评论初始排序', restart)

    await button(w, '听歌报告').click()
    const selected = w.locator('[data-range][aria-pressed=true]')
    assert.equal(await selected.first().getAttribute('data-range'), restart ? 'month' : 'year')
    await button(w, '报告默认周期').click()
    await option(restart ? '本年' : '本月')
    await preference('reportInitialPeriod', restart ? 'year' : 'month')
    assert.equal(await selected.first().getAttribute('data-range'), restart ? 'month' : 'year')
    assert.equal((await state()).playing, false)
    assert.deepEqual(errors, [])
    console.log('PASS 听歌报告默认周期', restart)
  } catch (error) {
    console.error(dir, await w?.locator('body').innerText().then(t => t.slice(-430)).catch(() => ''))
    await w?.screenshot({path: join(dir, 'failure.png')}).catch(() => {})
    throw error
  } finally {
    await app.close()
  }
}
await run(false)
await run(true)
