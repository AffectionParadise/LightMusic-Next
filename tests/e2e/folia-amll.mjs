import assert from 'node:assert/strict'

export async function testAmll(app, w, zoom, language) {
  const en = language === 'en'
  if (zoom === 1) await app.evaluate(() => {
    const previous = globalThis.fetch
    globalThis.fetch = async (path, options) => {
      if (!String(path).startsWith('https://api.amll.dev/')) return previous(path, options)
      const query = new URL(path).searchParams
      if (query.get('q') === 'slow') return new Promise((_, reject) => {
        options.signal.addEventListener('abort', () => reject(Error('cancel')), {once:true})
      })
      if (query.get('q') === 'error') return new Response(null, {status:429})
      const candidate = {
        id: 81, musicNames:['Fixture'], artistNames:['Test'], albumNames:['One'], qqMusicIds:['88']
      }
      const alternate = { ...candidate, id: 82, albumNames: ['Other' + 'A'.repeat(150)] }
      const data = query.get('id') === '82' ? {
        ...alternate, format:'ttml',
        lyrics:'<tt><body><div><p begin="00:00:01.000" end="00:00:02.000">Test</p></div></body></tt>'
      } : { items: query.get('q') === 'empty' ? [] : [candidate,alternate] }
      return Response.json({status:200,data})
    }
  })
  const box = w.locator('.fia-offline')
  const toggle = box.locator('button[aria-expanded]').first()
  await toggle.click()
  const input = box.locator('input').first()
  const online = box.getByRole('button',{ name: en ? 'Search online' : '联网查找', exact:true })
  async function run(q) {
    await input.fill(q)
    await online.click()
  }
  if (zoom === 1) {
    assert.ok(await online.isDisabled())
    await run('slow')
    await box.getByRole('button',{ name:'取消',exact:true }).click()
    await run('error')
    await box.getByText(/AMLL 请求失败/).waitFor()
    await run('empty')
    await box.getByText(/在线候选 0/).waitFor()
  }
  await run('Fixture')
  const rows = box.locator('.fia-results button')
  await rows.last().waitFor()
  assert.equal(await rows.count(), 2)
  await rows.last().scrollIntoViewIfNeeded()
  assert.deepEqual(await box.evaluate(el => [el, ...el.querySelectorAll('.fia-tools, button, .fia-results, p')]
    .filter(item => item.scrollWidth > item.clientWidth + 1).map(item => item.className)), [], 'AMLL ' + zoom)
  if (zoom === 2) {
    await rows.last().click()
    const close = w.getByRole('button',{name:'Close project', exact:true})
    await close.waitFor()
    await close.click()
  } else await toggle.click()
  await input.waitFor({state:'detached'})
  console.log('PASS AMLL candidates',language,zoom)
}
