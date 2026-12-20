import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

const app = await electron.launch({
  args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio'],
  env: {
    ...process.env,
    LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-browse-')),
    LIGHTMUSIC_TEST_WINDOWS: 'hidden'
  }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  await w.waitForSelector('main')
  await app.evaluate(() => {
    const requests = (globalThis.homeRequests = [])
    globalThis.fetch = async (input) => {
      const url = new URL(input.url || input)
      if (url.hostname !== 'library.test') return new Response(null, { status: 404 })
      if (url.pathname.endsWith('/Users/Me')) return Response.json({ Id: 'a'.repeat(32) })
      if (!url.pathname.endsWith('/Items')) return new Response(null, { status: 404 })
      const offset = Number(url.searchParams.get('startIndex'))
      const query = url.searchParams.get('searchTerm')
      requests.push([offset, query])
      if (offset === 40 && requests.length === 2) return new Response(null, { status: 503 })
      return Response.json({
        TotalRecordCount: query ? 1 : 42,
        Items: Array.from({ length: query ? 1 : offset ? 2 : 40 }, (_, i) => ({
          Id: String(offset + i).padStart(32, '0'),
          Name: query || 'Track ' + (offset + i),
          Type: 'Audio'
        }))
      })
    }
  })
  await w.getByRole('button', { name: '主菜单', exact: true }).click()
  await w.getByRole('menuitem', { name: '家庭媒体库', exact: true }).click()
  const panel = w.getByRole('dialog', { name: '家庭媒体库' })
  await panel.getByLabel('服务器地址').fill('https://library.test')
  await panel.getByLabel('用户令牌').fill('test-only')
  await panel.getByRole('button', { name: '连接服务器' }).click()
  const track = (i) => panel.getByText('Track ' + i, { exact: true })
  await track(39).waitFor()
  assert.equal(await panel.getByRole('button', { name: /上一页|下一页/ }).count(), 0)
  await panel.locator('.tool-body').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const retry = panel.getByRole('button', { name: /点击重试/ })
  await retry.waitFor()
  assert.equal(await panel.locator('.list-end').count(), 0)
  await track(0).waitFor()
  await retry.click()
  await track(41).waitFor()
  await track(0).waitFor()
  assert.equal(await panel.getByText(/^Track \d+$/).count(), 42)
  await panel.locator('.lazy-tail').waitFor({ state: 'detached' })
  await panel.locator('.list-end').waitFor()
  const query = panel.getByLabel('搜索家庭媒体库')
  await query.fill('New result')
  await query.press('Enter')
  await panel.getByText('New result', { exact: true }).waitFor()
  assert.equal(await track(0).count(), 0)
  assert.deepEqual(await app.evaluate(() => globalThis.homeRequests), [
    [0, ''],
    [40, ''],
    [40, ''],
    [0, 'New result']
  ])
  console.log('PASS home library continuous loading, one retry, retained earlier tracks and search reset')
} finally {
  await app.close()
}
