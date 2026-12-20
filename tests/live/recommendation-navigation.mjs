// Run after the Electron build. Public catalogues, no login, playback or downloads.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { recommendationTab } from '../e2e/recommendation-tab.mjs'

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
  w.setDefaultTimeout(17000)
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
        row.ids = [
          ...r.items.map((t) =>
            [t.source === 'NC' ? null : t.source, t.kind, t.id].filter(Boolean).join('-')
          ),
          ...r.songs.map((t) => t.id)
        ]
        row.more = r.more
        row.notes = r.notes?.length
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

  // The rapid switch tests observe the live response for the final selection.
  // Keep the source list independent of the desktop language.
  await size(1160)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  const active = root.locator('.browse-nav [aria-current]')
  const tab = async (name) => {
    if ((await active.innerText()) !== name) await recommendationTab(w, name)
    await ready()
  }
  const matches = async (s, k, t) => {
    await ready()
    const page = (await replies()).findLast((x) => x.page === 1)
    assert.deepEqual([page.source, page.kind, page.term], [s, k, t])
    const visible = await ids()
    assert.ok(visible.length > 0)
    assert.deepEqual(visible.slice(0, 5), page.ids.slice(0, 5))
    return page
  }
  const site = async (id) => {
    if ((await source.inputValue()) !== id) await source.selectOption(id)
    await ready()
  }
  // Optionally use the recorded set of public roots, never the recorded responses.
  if (env.LIGHTMUSIC_ROOTS) {
    await size(1040)
    const names = {
      rank: '榜单',
      hotSongs: '热门歌曲',
      new: '新歌',
      hot: '精选歌单',
      newAlbum: '新碟',
      singers: '热门歌手',
      recommended: '推荐歌单',
      allPlaylists: '全部歌单',
      latestPlaylists: '最新歌单',
      rising: '飙升',
      hotRadio: '热门电台',
      newRadio: '新晋电台',
      program: '节目',
      mvTop: '新 MV',
      tags: '分类'
    }
    const sources = new Map()
    for (const line of readFileSync(env.LIGHTMUSIC_ROOTS, 'utf8').trim().split('\n').filter(Boolean)) {
      const { s, k, t } = JSON.parse(line)
      if (t || !Object.hasOwn(names, k)) continue
      if (!sources.has(s)) sources.set(s, new Set())
      sources.get(s).add(k)
    }
    assert.ok(sources.size, 'missing root cases')
    sources.set('ALL', Object.keys(names))
    sources.set('YY', [])
    for (const [id, items] of sources) {
      if (env.LIGHTMUSIC_SITES && !env.LIGHTMUSIC_SITES.split(',').includes(id)) continue
      await site(id)
      for (const k of [...items, 'saved']) {
        const label = k === 'saved' ? '已收藏' : id === 'DB' && k === 'hotRadio' ? '电影与游戏' : names[k]
        const row = { id, k, label }
        try {
          await tab(label)
          if (k !== 'saved') {
            const called = (await replies()).findLast(
              (q) => q.kind === k && q.source === id && q.page === 1
            )
            const paint = await ids()
            row.n = paint.length || called?.notes
            if (!called || called.error || !row.n || paint.slice(0, 6).some((x) => !called.ids.includes(x)))
              row.fail = called?.error || 'mismatch'
          } else if ((await active.innerText()) !== label) row.fail = 'saved'
          const n = (await replies()).length
          await active.click()
          await ready()
          row.reselect = (await replies()).slice(n).filter((x) => x.page === 1).length
          if (row.reselect) row.fail = 'duplicate page 1'
        } catch (e) {
          row.fail = e.message.slice(0, 88)
        }
        if (row.fail) {
          problems.push(id + ' ' + label + ' ' + row.fail)
          await shot('fail-' + id + k)
        }
        console.log('ROOT', JSON.stringify(row))
      }
    }
  } else {
    try {
      for (const id of ['QQ', 'NC', 'KG', 'MG', 'XM', 'KG', 'QQ', 'XM']) await source.selectOption(id)
      await matches('XM', 'xmHome', '')
      console.log('PASS quick source switching')
      await list.getByRole('button', { name: '频道', exact: true }).click()
      await matches('XM', 'xmHome', 'channels')
      assert.equal(await list.getByText('子频道', { exact: true }).count(), 0)
      await w.waitForTimeout(300)
      await shot('channel')
      await tab('分类专辑')
      const category = list.getByLabel('分类', { exact: true })
      const topic = list.getByLabel('细分', { exact: true })
      for (const v of ['3', '2', '3', '2', '3']) await category.selectOption(v)
      await matches('XM', 'xmCategory', '3')
      for (const v of ['3_5163', '3_5162', '3_5163']) await topic.selectOption(v)
      await matches('XM', 'xmCategory', '3_5163')
      assert.equal(await topic.inputValue(), '3_5163')
      await w.waitForTimeout(350)
      await shot('women')
      console.log('PASS female fiction and rapid category changes')
      for (const name of ['最近更新', '主播榜', '热门电台', '精选与频道', '分类专辑'])
        await recommendationTab(w, name)
      await ready()
      assert.equal(await topic.inputValue(), '3_5163')
      assert.ok((await ids()).length)
      console.log('PASS quick tabs and filter restore')
      await site('QQ')
      await tab('新歌')
      const group = root.getByRole('group', { name: '筛选推荐分类' })
      const buttons = group.locator('.choice-item')
      const tags = await buttons.allInnerTexts()
      assert.ok(tags.length >= 3)
      for (const i of [1, 2, 1, 2, 1]) await buttons.nth(i).click()
      const last = (await matches('QQ', 'new', tags[1])).term
      const n = (await replies()).length
      await buttons.nth(1).click()
      await ready()
      assert.equal((await replies()).slice(n).filter((q) => q.page === 1).length, 0)
      console.log('PASS rapid tags', last)
    } catch (e) {
      console.log('FAIL rapid', e.message.slice(0, 275))
      problems.push('rapid')
      await shot('rapid-error')
    }
    for (const [id, name] of [
      ['XM', '分类专辑'],
      ['KG', '免费听书'],
      ['QQ', '精选歌单'],
      ['KW', '精选歌单'],
      ['NC', '新碟'],
      ['QI', '精选歌单'],
      ['MG', '最新歌单']
    ]) {
      try {
        await site(id)
        await tab(name)
        if (id === 'XM') {
          await list.getByLabel('分类', { exact: true }).selectOption('2')
          await ready()
        }
        const first = await ids()
        const pages = [first.length]
        for (let i = 0; i < 3; i++) {
          const n = await rows.count()
          if (!(await tail.count())) break
          await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
          await w.waitForFunction((n) => {
            const box = document.querySelector('.discover-page .catalogue-scroll')
            return (
              box.querySelectorAll('[data-result-id]').length > n ||
              !box.querySelector('.lazy-tail') ||
              box.querySelector('.lazy-tail')?.dataset.state === 'failed'
            )
          }, n)
          await ready()
          pages.push(await rows.count())
          if (pages.at(-1) <= n) break
        }
        const previous = await ids()
        assert.ok(previous.length > first.length, 'no new rows')
        assert.equal(new Set(previous).size, previous.length)
        const target = rows
          .nth(Math.floor(previous.length * 0.68))
          .locator('button strong')
          .first()
        await target.scrollIntoViewIfNeeded()
        const before = await snap()
        const n = (await replies()).length
        await target.click()
        await root.locator('.result-back').waitFor()
        await ready()
        const detail = (await replies()).slice(n).find((x) => x.page === 1)
        assert.ok(detail)
        await root.locator('.result-back').click()
        await ready()
        const after = await snap()
        const current = await ids()
        const repeats = (await replies()).slice(n).filter(
          (q) =>
            q.kind ===
            {
              XM: 'xmCategory',
              KG: 'kgBooksId',
              QQ: 'hot',
              KW: 'hot',
              NC: 'newAlbum',
              QI: 'hot',
              MG: 'latestPlaylists'
            }[id]
        )
        console.log(
          'return',
          id,
          name,
          pages,
          before.y,
          after.y,
          detail.kind,
          detail.error || detail.ids.length,
          'refetch',
          repeats.map((q) => q.page)
        )
        assert.deepEqual(current, previous)
        assert.deepEqual(before.filters, after.filters)
        assert.ok(Math.abs(before.y - after.y) <= 3, 'scroll position')
        assert.equal(repeats.length, 0)
        if (detail.error || !(detail.ids?.length || detail.other))
          throw Error('detail ' + (detail.error || 'empty'))
        if (await tail.count()) {
          await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
          await w.waitForFunction(
            (n) =>
              document.querySelectorAll('.discover-page .catalogue-scroll [data-result-id]').length > n,
            previous.length
          )
          const more = await ids()
          assert.deepEqual(more.slice(0, previous.length), previous)
          assert.equal(new Set(more).size, more.length)
          console.log('continued', id, more.length)
        }
      } catch (e) {
        problems.push(id)
        console.log('FAIL', id, e.message.slice(0, 189))
        await shot('detail-' + id)
        if (await root.locator('.result-back').isVisible()) {
          await root.locator('.result-back').click()
          await ready()
        }
      }
    }
  }
  console.log('SUMMARY', problems, errors)
  assert.deepEqual([...problems, ...errors], [])
} finally {
  await app.close()
  profile.remove()
}
