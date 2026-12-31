import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { answerPrompt } from './decision.mjs'

// 用内置命令面板触发歌词写入，只替换网络响应，不向外部服务发送样本。
async function verifyFiles(t) {
  await t.app.evaluate(() => {
    globalThis.fetch = async input => {
      if (!new URL(input).pathname.includes('song/lyric')) return new Response(null, { status: 404 })
      return Response.json({ code: 200, yrc: { lyric: '[1000,500](1000,500,0)Marker' } })
    }
  })
  await t.w.keyboard.press('Control+k')
  const menu = t.w.locator('dialog.command-palette')
  await menu.getByRole('combobox').fill('下载歌词')
  await menu.locator('[data-command=downloadLyric]').click()
  await t.w.waitForFunction(async () => (await window.light.initial()).jobs.some(
    job => job.id === 'lyric-NC-41' && job.state === '已完成'
  ))
  const files = readdirSync(t.folder)
  const yrc = files.find(name => name.endsWith('.yrc'))
  assert.ok(yrc, files.join(', '))
  const lrc = yrc.slice(0, -4) + '.lrc'
  assert.ok(files.includes(lrc), files.join(', '))
  assert.match(readFileSync(join(t.folder, yrc), 'utf8'), /\(1000,500,0\)Marker/)
  const copy = readFileSync(join(t.folder, lrc), 'utf8')
  assert.match(copy, /\[00:01[^\]]*\]Marker/)
  assert.doesNotMatch(copy, /1000,500|<\d+,\d+>/)
  console.log('PASS lyric file pair', yrc, lrc)
}

export async function libraryFields(t) {
  const order = () => t.row('fillOrder').locator('..').locator('.action-order button[data-order]')
  const read = () => order().evaluateAll(nodes => nodes.map(node => node.dataset.order))
  const checkbox = key => t.row(key).locator('input[type=checkbox]')
  await t.open('local')
  await t.hint('fillOrder', /首选音源/)
  const original = await read()
  const split = original.indexOf('float')
  assert.ok(split > 0)
  const divider = t.w.locator('.pref-page button[data-order=float]')
  await divider.press('Home')
  assert.deepEqual(await read(), original)
  assert.equal((await t.prefs()).fillOrder, '')
  const expected = original.slice()
  const moved = split > 1 ? 1 : 2
  const source = order().nth(moved)
  const label = (await source.getAttribute('aria-label')).split(' · ')[0]
  expected.unshift(...expected.splice(moved, 1))
  await source.press('Home')
  await t.mark('fillOrder', expected.join(','))
  assert.deepEqual(await read(), expected)
  assert.equal(await order().first().evaluate(el => el === document.activeElement), true)
  await checkbox('fillAlbum').check()
  await t.button('开始补全', t.row('fillLocal')).click()
  const { detail } = await answerPrompt(t.w, 'settings', 'cancel')
  assert.ok(detail.includes('发送给 ' + label), detail)
  assert.deepEqual(await read(), expected)
  await t.open('downloads')
  await checkbox('verbatimTimeline').check()
  await t.hint('lyricLrcCopy', /逐行|行时间/)
  await checkbox('lyricLrcCopy').check()
  await t.mark('lyricLrcCopy', true)
  await checkbox('verbatimTimeline').uncheck()
  await t.w.locator('[data-pref=lyricLrcCopy]').waitFor({ state: 'detached' })
  await checkbox('verbatimTimeline').check()
  assert.equal(await checkbox('lyricLrcCopy').isChecked(), true)
  await t.close()
  await verifyFiles(t)
  await t.restart()
  await t.open('downloads')
  await t.shown('lyricLrcCopy', await checkbox('lyricLrcCopy').isChecked())
  await t.open('local')
  await order().first().waitFor()
  await t.shown('fillOrder', (await read()).join(','))
  await t.button('恢复顺序', t.row('fillOrder')).click()
  await t.row('fillOrder').locator('button.pill:disabled').waitFor()
  assert.deepEqual(await read(), original)
  assert.equal((await t.prefs()).fillOrder, '')
}
