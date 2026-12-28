// 在隔离 Electron 构建上按需启用。保留真实渲染进程、IPC、网络和来源逻辑，只拦截系统浏览器启动。
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
const profile = mkdtempSync(join(tmpdir(), 'lm-recovery-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
const paths = [
  ['XM', 'programSearch'],
  ['XM', 'radio'],
  ['XM', 'user'],
  ['DB', 'album'],
  ['DB', 'radio'],
  ['DB', 'user'],
  ['HK', 'mv'],
  ['HK', 'user'],
  ['YY', 'mv'],
  ['HK', 'user', 'id:1607486455288241']
]
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(15000)
  await w.waitForSelector('main')
  await app.evaluate(({ shell }) => {
    globalThis.opened = []
    shell.openExternal = async (url) => {
      globalThis.opened.push(url)
    }
  })
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { reduce: true, suggest: false, hotSearch: false, rememberSources: false }
    })
  )
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const type = w.locator('.lookup-more select')
  const picker = w.locator('.source-picker select')
  const input = w.locator('.lookup-field input')
  const scroll = w.locator('.catalogue-scroll')
  const count = w.locator('.lookup-count')
  const loaded = async () => Number((await count.innerText()).match(/\d+/)?.[0])
  async function external(button, host) {
    await app.evaluate(() => {
      globalThis.opened = []
    })
    await button.press('Enter')
    for (let i = 0; i < 30; i++) {
      const url = await app.evaluate(() => globalThis.opened[0])
      if (url) {
        const destination = new URL(url)
        assert.equal(destination.hostname, host)
        return destination
      }
      await w.waitForTimeout(50)
    }
    throw Error('No external command')
  }
  const only = process.argv.slice(2)
  for (const [source, kind, q = '周杰伦'] of paths) {
    if (only.length && !only.includes(source)) continue
    const label = source + ' ' + kind + (q === '周杰伦' ? '' : ' ID')
    console.log('check', label)
    try {
      await input.fill('')
      await type.selectOption(kind)
      await picker.selectOption(source)
      await input.fill(q)
      await input.press('Enter')
      await w.waitForFunction(
        () =>
          document.querySelector('.catalogue-scroll[aria-busy=false]') &&
          document.querySelector('.lookup-count')
      )
      const n = await loaded()
      if (!n) {
        const web = w.locator('.search-website')
        if (await web.count()) {
          const site = source === 'HK' ? 'haokan.baidu.com' : 'www.yinyuetai.com'
          const dst = await external(web, site)
          assert.equal(dst.searchParams.get(source === 'HK' ? 'query' : 'keyword'), q)
          await w.getByLabel('单独重试', { exact: true }).selectOption(source)
          await w.locator('.catalogue-scroll[aria-busy=false]').waitFor()
          console.log(label, 'website + retry', await loaded())
        } else {
          console.log(label, 'unavailable')
          process.exitCode = 1
        }
        continue
      }
      const first = scroll.locator('.tile>button:first-child,.resource-song').first()
      await first.waitFor()
      const identity = async () =>
        first.evaluate(
          (el) => el.querySelector('img[data-entity-key]')?.dataset.entityKey || el.innerText.trim()
        )
      const text = await identity()
      assert.ok(text)
      await scroll.evaluate((el) => {
        el.scrollTop = el.scrollHeight
      })
      if (source === 'XM')
        await w.waitForFunction(
          (before) =>
            Number(document.querySelector('.lookup-count')?.textContent.match(/\d+/)?.[0]) > before,
          n
        )
      else await w.waitForTimeout(350)
      // 每页 30 行可能跨越配置的 50 行渲染批次。再滚过下一批后才比对资源 ID。
      const fetched = await loaded()
      const rows = scroll.locator('.tile,.resource-song')
      if ((await rows.count()) < fetched) {
        await scroll.evaluate((el) => {
          el.scrollTop = el.scrollHeight
        })
        await rows.nth(fetched - 1).waitFor({ state: 'attached' })
      }
      // 先回到列表顶部，等待可见批次已触发的补页结束，避免把请求途中的数量当作返回基准。
      await scroll.evaluate((el) => { el.scrollTop = 0 })
      await scroll.locator('.lazy-tail[data-state="busy"]').waitFor({ state: 'detached' })
      const total = await loaded()
      assert.ok(total >= n)
      if (source === 'XM') assert.ok(total > n)
      if (source === 'DB' && !(await scroll.locator('.lazy-tail').count())) assert.equal(total, n)
      if (q !== '周杰伦') assert.equal(total, 1)
      if (kind === 'radio' || kind === 'user' || kind === 'album') {
        const keys = await scroll
          .locator('img[data-entity-key]')
          .evaluateAll((rows) => rows.map((t) => t.dataset.entityKey))
        assert.ok(keys.length >= fetched)
        assert.equal(new Set(keys).size, keys.length)
      }
      if (source === 'DB' && kind === 'album') {
        const target = await external(first, 'music.douban.com')
        assert.equal(target.pathname.split('/')[2], text.split('-').pop())
        assert.match(target.pathname, /^\/subject\/\d+\/?$/)
      } else if (kind === 'mv') {
        await first.click({ button: 'right' })
        const url = await external(
          w.getByRole('menuitem', { name: '打开来源网页' }).first(),
          source === 'HK' ? 'haokan.baidu.com' : 'www.yinyuetai.com'
        )
        if (source === 'HK') assert.match(url.searchParams.get('vid'), /^\d+$/)
        else assert.match(url.pathname, /^\/watch\/[1-9]\d{0,23}$/)
      } else {
        const destinations = kind === 'programSearch' ? await first.locator('.credit').count() : 1
        assert.ok(destinations > 0)
        for (let i = 0; i < destinations; i++) {
          const button = kind === 'programSearch' ? first.locator('.credit').nth(i) : first
          console.log(label, 'open', i + 1, await button.getAttribute('data-kind') || kind)
          await button.press('Enter')
          await w.locator('.entity-detail').waitFor()
          await w.locator('.catalogue-scroll[aria-busy=false]').waitFor()
          if (kind === 'user') {
            await scroll.locator('.playlist-summary[aria-busy=false] .playlist-name').waitFor()
            assert.equal(
              (await scroll.locator('.playlist-id').first().innerText()).trim(),
              'ID ' + text.split('-').pop()
            )
          }
          if (kind === 'radio' && source === 'DB') {
            const poster = scroll.locator('.photo-grid img').first()
            await poster.waitFor()
            assert.match(await poster.getAttribute('src'), /^light:\/\/art\/(?:gallery-|tile-DB-radio-)/)
            await poster.click()
            await w.locator('.photo-view').waitFor()
            await w.keyboard.press('Escape')
          }
          const contents = await scroll
            .locator('.resource-song,.photo-grid button,.playlist-summary,.tile')
            .count()
          console.log(label, 'detail', i + 1, contents)
          assert.ok(contents, label + ' missing detail')
          await w.keyboard.press('Alt+ArrowLeft')
          await first.waitFor()
          assert.equal(await identity(), text)
          assert.equal(await loaded(), total)
        }
      }
      console.log(label, n, total)
    } catch (e) {
      console.error(label, String(e).slice(0, 190), await scroll.evaluate(el => ({
        loading: el.getAttribute('aria-busy'), lookup: el.getAttribute('data-lookup'),
        detail: !!el.querySelector('.playlist-summary'), tail: el.querySelector('.lazy-tail')?.getAttribute('data-state')
      })).catch(() => undefined))
      process.exitCode = 1
      if (await w.locator('.entity-detail').count()) await w.keyboard.press('Alt+ArrowLeft')
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
