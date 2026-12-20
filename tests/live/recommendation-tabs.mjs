// Run after the Electron build. Public catalogues, no login, playback or downloads.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { recommendationTab } from '../e2e/recommendation-tab.mjs'
import { sourceSections, sectionTerm } from '../../src/shared/sourceSections.ts'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-live-discover-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const scale = env.LIGHTMUSIC_TEST_SCALE || '1'
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale]
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(20000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.name))
  await w.waitForSelector('main')
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { language: 'zh', pageSize: 30, rememberLibraryPage: false }
    })
  )
  const win = await app.browserWindow(w)
  const size = async (width) => {
    await win.evaluate((b, x) => b.setContentSize(x, 720), width)
    await w.waitForFunction((x) => Math.abs(innerWidth - x) <= 2, width)
    await w.waitForTimeout(130)
  }
  // Observe the actual IPC handler. Do not substitute any responses.
  await app.evaluate(({ ipcMain }) => {
    const original = ipcMain._invokeHandlers.get('discover')
    const replies = (globalThis.sectionLog = [])
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', async (e, ...args) => {
      const [kind, term, page, source] = args
      const row = { kind, term, source, page }
      replies.push(row)
      try {
        const r = await original(e, ...args)
        row.ids = [...r.items.map((t) => [t.source, t.kind, t.id].join('-')), ...r.songs.map((t) => t.id)]
        row.more = r.more
        row.other = !!(
          r.xm?.station ||
          r.xm?.subjects?.length ||
          r.notes?.length ||
          r.kg?.collections?.length
        )
        return r
      } catch (e) {
        row.error = String(e).match(/catalog-\w+/)?.[0] || 'failed'
        throw e
      }
    })
  })
  const replies = () => app.evaluate(() => globalThis.sectionLog)
  const root = w.locator('.discover-page:visible')
  const source = root.locator('select.station')
  const list = root.locator('.catalogue-scroll')
  const rows = list.locator('[data-result-id]')
  const ids = () => rows.evaluateAll((els) => els.map((el) => el.dataset.resultId))
  const ready = async () => {
    await root.locator('.catalogue-scroll[aria-busy=false]').waitFor()
    await w.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  }
  const tail = list.locator('.lazy-tail')
  const toTop = () => list.evaluate((el) => (el.scrollTop = 0))
  const snap = () =>
    list.evaluate((el) => ({
      y: el.scrollTop,
      filters: [...el.querySelectorAll('select, .segments [aria-pressed=true]')].map(
        (n) => n.value || n.dataset.value || n.textContent
      )
    }))
  const shot = async (key) => {
    if (shots) await w.screenshot({ path: join(shots, key + '-' + scale + '.png'), animations: 'disabled' })
  }
  const problems = []
  let checked = 0
  const verify = (ok, msg) => {
    if (!ok) problems.push(msg)
  }
  const geometry = async (kind, width) => {
    const state = await root.evaluate((el) => {
      const sub = el.querySelector('.xm-panel,.kg-extras')
      const nav = el.querySelector('.browse-nav')
      const groups = [...el.querySelectorAll('.segment-nav')]
      return {
        width: innerWidth,
        overflow: [nav, sub, ...groups]
          .filter((x) => x && x.scrollWidth > x.clientWidth + 2)
          .map((x) => [x.className, x.scrollWidth - x.clientWidth]),
        outside: [
          ...el.querySelectorAll(
            '.catalogue-filters select,.catalogue-filters button,.kg-extras .segments button'
          )
        ].some((x) => {
          const r = x.getBoundingClientRect(),
            b = sub.getBoundingClientRect()
          return r.left < b.left - 1 || r.right > b.right + 1
        }),
        groups: groups.map((x) => Math.round(x.getBoundingClientRect().top)),
        navTop: nav.getBoundingClientRect().bottom,
        start: sub?.getBoundingClientRect().top
      }
    })
    verify(!state.overflow.length && !state.outside, kind + ' overflow ' + JSON.stringify(state))
    if (kind === 'xmHome') {
      verify(
        Math.abs(state.start - state.navTop - 12) < 1,
        kind + ' filter gap ' + (state.start - state.navTop)
      )
      verify(state.groups[1] > state.groups[0] + 32, kind + ' need independent rows')
      console.log('home layout', JSON.stringify(state))
      await shot(kind + width)
    }
  }
  async function change(kind) {
    const choose = async (label, value) => {
      const el = list.getByLabel(label, { exact: true })
      await el.selectOption(value ?? { index: 1 })
    }
    const option = async (label, index = 1) => {
      const el = list.getByRole('group', { name: label, exact: true }).getByRole('button').nth(index)
      await el.click()
    }
    switch (kind) {
      case 'xmHome':
        await option('分区')
        break
      case 'xmFm':
        await choose('分类', '14_0_0')
        break
      case 'xmLatest':
        await choose('分类', '2')
        break
      case 'xmCategory':
        await choose('细分', '2_811307')
        break
      case 'xmAnchors':
        await option('主播榜')
        break
      case 'kgBooksId':
        await choose('免费听书分类', '907')
        break
      case 'kgSheetsId':
        await choose('乐器', '3')
        break
      default:
        return false
    }
    await ready()
    return true
  }
  const lastFirst = async () => (await replies()).findLast((q) => q.page === 1)
  async function checkDetail(kind, index = 0) {
    const direct = list.locator('.credit[aria-label^="查看"]:visible')
    const tile = list.locator('.tile > button:visible > strong')
    const target =
      kind === 'xmLatest'
        ? list.getByRole('button', { name: '相邻节目', exact: true })
        : (await tile.count())
          ? tile.nth(index)
          : (await direct.count())
            ? direct.first()
            : list.locator('.credit:visible').first()
    if (!(await target.count())) throw Error('missing detail')
    const selectedId = await target.evaluate((el) => el.closest('.tile')?.dataset.resultId)
    await target.scrollIntoViewIfNeeded()
    const shift = await target.evaluate((el) => {
      const box = el.closest('.catalogue-scroll')
      const delta = Math.min(
        85,
        Math.max(0, el.getBoundingClientRect().top - box.getBoundingClientRect().top - 16)
      )
      box.scrollTop += delta
      return box.scrollTop
    })
    const before = await snap()
    const original = await ids()
    await target.click()
    await root.locator('.result-back').waitFor()
    await ready()
    const detail = await lastFirst()
    const hits = await rows.count()
    const detailRoutes = {
      xmFm: ['radioId'],
      xmHome: ['radioId'],
      xmCategory: ['radioId'],
      xmLatest: ['xmContext'],
      xmAnchors: ['userId'],
      qiRadio: ['artistId'],
      qiBanners: ['albumId', 'artistId', 'playlistId'],
      qiArtists: ['artistId'],
      qiVideos: ['artistId'],
      kgChartsId: ['rankId'],
      kgBooksId: ['albumId'],
      kgSheetsId: ['artistId'],
      qqRadar: ['artistId'],
      qqFeed: ['playlistId']
    }
    const valid = detailRoutes[kind]?.includes(detail?.kind) && !!(hits || detail?.other)
    if (
      selectedId &&
      ['radioId', 'albumId', 'userId', 'rankId', 'artistId', 'playlistId'].includes(detail?.kind)
    ) {
      const destination = [detail.source, detail.kind.slice(0, -2), detail.term].join('-')
      verify(selectedId === destination, kind + ' destination ' + selectedId + ' → ' + destination)
    }
    // A public album can have a restricted episode list. Verify the metadata
    // and Back path, then still require an actual episode list on a public sample.
    const limited =
      (kind === 'xmHome' || kind === 'xmCategory') &&
      detail?.kind === 'radioId' &&
      detail.error === 'catalog-restricted' &&
      selectedId === 'XM-radio-' + detail.term
    if (limited) {
      const header = list.locator('.playlist-summary[aria-busy=false]')
      await header.waitFor()
      assert.equal(await header.locator('.playlist-id').innerText(), 'ID ' + detail.term)
      assert.ok((await header.locator('h2').innerText()).trim())
      await root.getByText('喜马拉雅限制了此专辑的节目列表', { exact: true }).waitFor()
      await root.getByRole('button', { name: '重试', exact: true }).first().waitFor()
      assert.equal(hits, 0)
      console.log('RESTRICTED', kind, selectedId, 'metadata only')
      await shot('limited-' + kind)
    } else {
      verify(
        valid,
        kind + ' detail ' + detail?.kind + ' ' + (selectedId || '') + ' ' + (detail?.error || 'empty')
      )
    }
    await root.locator('.result-back').click()
    await ready()
    const after = await snap()
    const returned = await ids()
    verify(
      Math.abs(before.y - after.y) < 5 &&
        JSON.stringify(before.filters) === JSON.stringify(after.filters) &&
        original.every((id, i) => id === returned[i]),
      kind + ' return ' + JSON.stringify({ before, after })
    )
    if (limited) {
      assert.ok(index < 2 && (await tile.count()) > index + 1, 'no public episode list in sample')
      return checkDetail(kind, index + 1)
    }
    return detail?.kind + '(' + hits + ') scroll=' + Math.round(shift)
  }
  async function filterPage(kind) {
    await toTop()
    const opener = root.locator('.explore-heading .page-filter button')
    await opener.click()
    const input = root.locator('.explore-heading .page-filter input')
    await input.fill('LM_NO_MATCH_78445')
    await w.waitForTimeout(60)
    verify((await rows.count()) === 0, kind + ' no-match filter')
    await input.press('Escape')
    await rows.first().waitFor()
  }
  async function scrollMore(kind, first) {
    await toTop()
    const before = await ids()
    const count = (await replies()).length
    const pending = await tail.count()
    await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
    if (pending)
      await w.waitForFunction(
        (n) => {
          const box = document.querySelector('.discover-page .catalogue-scroll')
          return (
            box.querySelectorAll('[data-result-id]').length > n ||
            !box.querySelector('.lazy-tail') ||
            box.querySelector('.lazy-tail')?.textContent.includes('失败')
          )
        },
        before.length,
        { timeout: 18000 }
      )
    else await w.waitForTimeout(150)
    const after = await ids()
    const extra = (await replies()).slice(count).filter((q) => q.kind === kind)
    const pages = (await replies()).filter((q) => q.kind === first.kind && q.term === first.term)
    const server = pages.some((q) => q.page > 1)
    verify(
      before.every((x, i) => x === after[i]),
      kind + ' prefix'
    )
    verify(
      new Set(after).size === after.length,
      kind + ' duplicates ' + after.length + '/' + new Set(after).size
    )
    verify(
      !pending || after.length > before.length || extra.at(-1)?.more === false,
      kind + ' no growth ' + JSON.stringify(extra.map((x) => [x.page, x.error, x.ids?.length]))
    )
    verify(!first.more || server, kind + ' missing page 2')
    verify(first.more !== false || !server, kind + ' unnecessary request')
    verify(!extra.some((q) => q.error), kind + ' page failure')
    await toTop()
    return [before.length, after.length, server ? 'server' : pending ? 'local' : 'end']
  }
  await size(1100)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  for (const id of ['XM', 'QI', 'KG', 'QQ']) {
    const entries = sourceSections(id).filter(
      (s) => !env.LIGHTMUSIC_SECTIONS || env.LIGHTMUSIC_SECTIONS.split(',').includes(s.kind)
    )
    if (!entries.length) continue
    await source.selectOption(id)
    await ready()
    for (const { kind, zh } of entries) {
      checked++
      const start = problems.length
      let step = 'open'
      try {
        await recommendationTab(w, zh)
        await ready()
        const first = (await replies()).findLast((r) => r.kind === kind && r.page === 1)
        assert.equal(first?.kind, kind)
        assert.equal(await root.locator('.browse-nav [aria-current]').innerText(), zh)
        assert.equal(first.term, sectionTerm(id, kind))
        assert.equal(first.source, id)
        if (!first.ids?.length) throw Error(first.error || 'no rows')
        const painted = await ids()
        verify(
          painted.length > 0 && painted.slice(0, 5).every((t) => first.ids.includes(t)),
          kind + ' mismatched results'
        )
        step = 'layout'
        for (const width of [1100, 720, 920]) {
          if (width !== 1100) await size(width)
          await geometry(kind, width)
        }
        await size(1100)
        step = 'page filter'
        await filterPage(kind)
        step = 'lazy load'
        const growth = await scrollMore(kind, first)
        step = 'source filter'
        const changed = await change(kind)
        if (changed) {
          const next = await lastFirst()
          verify(
            next?.kind === kind && next.term !== first.term && (await rows.count()) > 0 && !next.error,
            kind + ' filter ' + (next.error || next.term)
          )
        }
        if (kind === 'xmLatest' && changed) {
          const filtered = await lastFirst()
          const nextGrowth = await scrollMore(kind, filtered)
          console.log('latest category', JSON.stringify(nextGrowth))
          await shot('category-updates')
          const pick = list.getByLabel('选择单期', { exact: true })
          await pick.selectOption({ index: 1 })
          await ready()
        }
        step = 'detail'
        const target = await checkDetail(kind)
        step = 'tab return'
        await list.evaluate((el) => (el.scrollTop = Math.min(117, (el.scrollHeight - el.clientHeight) / 2)))
        await ready()
        const before = await snap()
        const previous = await ids()
        const fallback = id === 'XM' ? '热门电台' : '榜单'
        await recommendationTab(w, fallback)
        await ready()
        const n = (await replies()).length
        await recommendationTab(w, zh)
        await ready()
        const after = await snap()
        const restored = await ids()
        verify(
          Math.abs(before.y - after.y) < 5 &&
            JSON.stringify(before.filters) === JSON.stringify(after.filters) &&
            previous.every((x, i) => x === restored[i]) &&
            (await replies()).length === n,
          kind + ' tab state'
        )
        console.log(
          problems.length === start ? 'PASS' : 'FAIL',
          kind,
          first.ids.length,
          JSON.stringify(growth),
          changed ? 'filtered' : 'page filter',
          target,
          problems.slice(start)
        )
      } catch (e) {
        const reason = kind + ' ' + step + ' ' + e.message.split('\n').slice(0, 2).join(' ').slice(0, 154)
        console.log('FAIL', reason)
        problems.push(reason)
        await shot('fail-' + kind)
        if (await root.locator('.result-back').isVisible()) await root.locator('.result-back').click()
        await size(1100)
        await ready()
      }
    }
  }
  assert.equal(checked, env.LIGHTMUSIC_SECTIONS ? env.LIGHTMUSIC_SECTIONS.split(',').length : 14)
  console.log('SUMMARY', checked, 'sections', problems.length, 'issues', errors.length, 'renderer errors')
  assert.deepEqual(errors, [])
  assert.equal(problems.length, 0)
} finally {
  await app.close()
  profile.remove()
}
