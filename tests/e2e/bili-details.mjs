import { watchHover } from '../helpers/hover-return.mjs'
import { checkDisclosure } from '../helpers/disclosure.mjs'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// Built main, preload, catalogue adapter and renderer. Only synthetic metadata,
// account feed and (at the end) media commands, never a login or media transfer.
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-bili-details-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    prefs: {
      autoResume: false,
      autoCheckUpdates: false,
      suggest: false,
      hotSearch: false,
      reduce: false,
      reduceOverlays: false,
      pageSize: 30,
      onlineLyrics: false,
      language: 'zh'
    }
  })
)
let app
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const page = await app.firstWindow()
  const win = await app.browserWindow(page)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(7000)
  await page.waitForSelector('main')
  await app.evaluate(({ ipcMain }) => {
    const accounts = [
      {
        source: 'BI',
        phase: 'active',
        name: '测试',
        revision: 2,
        checked: Date.now(),
        feeds: ['watchLater']
      }
    ]
    ipcMain.removeHandler('source-account')
    ipcMain.handle('source-account', (_, q) =>
      q.op !== 'feed'
        ? { accounts }
        : {
            accounts,
            page: {
              more: false,
              items: [
                {
                  key: 'clip',
                  kind: 'song',
                  video: true,
                  videoId: 'BV1234567890',
                  title: '分集',
                  artistLink: '作者',
                  duration: 60
                }
              ]
            }
          }
    )
    const success = (data) => Response.json({ code: 0, data })
    let attempt = 0
    globalThis.fetch = async (input) => {
      const url = new URL(input)
      const path = url.pathname
      const bvid = url.searchParams.get('bvid') || 'BV1234567890'
      if (path.endsWith('/web-interface/view/detail')) {
        if (bvid === 'BV0000000001' && !attempt++) return Response.json({ code: -403 })
        if (bvid === 'BV0000000002')
          await new Promise((resolve) => {
            globalThis.releaseDetails = resolve
          })
        const View = {
          bvid,
          aid: 42,
          cid: 123,
          title: bvid === 'BV1234567890' ? '第一集 ' + 'LiveSession'.repeat(8) : '续集 ' + bvid,
          owner: { name: '作者', mid: 111 },
          duration: 64,
          desc: bvid === 'BV1234567891' ? '\u115f'.repeat(512) : '示例资料' + '\u115f'.repeat(400) + '简介结尾',
          stat: { view: 125, reply: 1 },
          rights: { download: bvid === 'BV1234567890' ? 1 : 0 },
          pages: [{ page: 2, cid: 456, part: '第二段', duration: 63 }],
          ugc_season: {
            sections: [
              {
                episodes: [
                  { bvid: 'BV1234567891', title: '续集' },
                  { bvid: 'BV1234567892', title: '分集标题'.repeat(12) + 'LiveSession'.repeat(5) },
                  { bvid: 'BV0000000002', title: '延迟返回' }
                ]
              }
            ]
          }
        }
        return success({ View, Tags: [{ tag_name: '示例标签' }] })
      }
      if (path.endsWith('/web-interface/view'))
        return success({
          bvid,
          aid: 42,
          title: '关联作品',
          owner: { name: '作者' },
          stat: { reply: 1 }
        })
      if (path.endsWith('/web-interface/nav')) {
        const image = 'https://example.invalid/' + 'a'.repeat(32) + '.png'
        return success({ wbi_img: { img_url: image, sub_url: image } })
      }
      if (path.endsWith('/reply/wbi/main')) {
        const next = JSON.parse(url.searchParams.get('pagination_str')).offset === 'page-two'
        return success({
          cursor: { all_count: 31, is_end: next, pagination_reply: { next_offset: 'page-two' } },
          replies: Array.from({ length: next ? 1 : 30 }, (_, i) => ({
            oid: 42,
            type: 1,
            rpid: next ? 99 : 7 + i,
            member: { mid: '17', uname: '观众' },
            content: { message: next ? '第二页评论' : i ? '评论 ' + i : '测试评论' }
          }))
        })
      }
      if (path.endsWith('/song/info')) {
        const id = url.searchParams.get('sid')
        return success({
          id,
          title: '示例音频',
          author: '作者',
          duration: 95,
          limit: id === '99' ? 1 : 0,
          bvid: 'BV1234567891'
        })
      }
      return success([])
    }
  })
  await page.reload()
  await page.locator('main').waitFor()
  const modal = page.locator('.bili-details-dialog')
  const button = (root, name) => root.getByRole('button', { name, exact: true })
  const open = (term) => page.evaluate((id) => window.light.openBiliDetails(id), term)
  const close = () => page.evaluate(() => window.light.closeBiliDetails())
  const heading = (title) => modal.locator('h1').filter({ hasText: title }).waitFor()
  const dismissed = () => modal.waitFor({ state: 'detached' })
  const layout = async () => {
    assert.equal(await modal.count(), 1)
    assert.equal(await modal.getAttribute('aria-modal'), 'true')
    assert.ok(
      await modal.evaluate(
        (el) =>
          el.contains(document.activeElement) &&
          el.getBoundingClientRect().height <= innerHeight &&
          el.getBoundingClientRect().width <= innerWidth &&
          [
            ...el.querySelectorAll(
              '.bili-window-scroll,.bili-window-hero,.bili-window-toolbar,.bili-info,.bili-episode-grid'
            )
          ].every((child) => child.scrollWidth <= child.clientWidth + 1)
      )
    )
  }
  assert.equal(await close(), false)
  for (const id of [
    '',
    42,
    '0',
    'av01',
    '42_p2',
    'BV12_p0',
    'av42_p2_7',
    'BV12_p1_0',
    'BV' + 'a'.repeat(41),
    'https://example.invalid/',
    'BV1234567890\n'
  ])
    assert.equal(await open(id), false)
  for (const title of [true, '长'.repeat(241)]) {
    assert.equal(await page.evaluate((t) => window.light.openBiliDetails('av42', t), title), false)
  }
  assert.equal(await modal.count(), 0)
  console.log('Rejected invalid resource IDs and titles')

  await page.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const field = page.locator('.search-page .lookup-field input')
  await field.fill('https://www.bilibili.com/video/BV1234567890?p=2')
  await field.press('Enter')
  await heading('第二段')
  await layout()
  assert.equal(await modal.locator('.bili-info > p[dir="auto"]').textContent(), '示例资料 简介结尾')
  assert.equal(await modal.locator('.bili-window-cover-badge').textContent(), '01:03')
  assert.equal(app.windows().filter((p) => p.url().endsWith('#bili')).length, 0)
  assert.equal(await button(modal, '评论').getAttribute('aria-expanded'), 'false')
  await button(modal, '评论').click()
  await modal.getByText('测试评论', { exact: true }).waitFor()
  assert.equal(await button(modal, '评论').getAttribute('aria-expanded'), 'true')
  await page.keyboard.press('Escape')
  await modal.locator('.comment-embedded').waitFor({ state: 'detached' })
  assert.equal(await button(modal, '评论').getAttribute('aria-expanded'), 'false')
  assert.ok(await button(modal, '评论').evaluate((el) => el === document.activeElement))
  await modal.locator('.bili-episodes summary').click()
  const longTitle = modal.locator('.bili-episode-title').filter({ hasText: '分集标题' })
  const checkTitle = async () => {
    const episode = modal.locator('.bili-episode-card').filter({ hasText: '分集标题' })
    await page.mouse.move(1, 1)
    await longTitle.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const rest = () =>
      episode.evaluate(async (el) => {
        await Promise.allSettled(
          el.getAnimations({ subtree: true })
            .filter((a) => a instanceof CSSTransition)
            .map((a) => a.finished)
        )
        return [
          getComputedStyle(el).translate,
          getComputedStyle(el).backgroundColor,
          getComputedStyle(el.querySelector('.video-launch')).opacity,
          getComputedStyle(el.querySelector('.resource-more')).opacity
        ]
      })
    const initial = await rest()
    await episode.locator('.resource-more').focus()
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await page.keyboard.press('Tab')
    assert.ok(await longTitle.evaluate((el) => document.activeElement === el))
    const size = await longTitle.evaluate((el) => ({
      lines: Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)),
      fits: el.scrollWidth <= el.clientWidth + 1
    }))
    assert.deepEqual(size, { lines: 2, fits: true })
    await page.getByRole('tooltip').filter({ hasText: await longTitle.textContent() }).waitFor()
    assert.notDeepEqual(await rest(), initial)
    await page.mouse.move(12, 12)
    assert.deepEqual(await rest(), initial)
    await episode.locator('.video-poster').hover()
    await episode.locator('.resource-more').click()
    const actions = page.locator('.popup-menu').last()
    await actions.waitFor()
    await page.keyboard.press('Escape')
    await actions.waitFor({ state: 'detached' })
    await page.mouse.move(10, 10)
    assert.deepEqual(await rest(), initial)
  }
  await checkTitle()
  await button(modal, '续集').click()
  await heading('续集 BV1234567891')
  assert.equal(await modal.locator('.bili-info > p[dir="auto"]').count(), 0)
  assert.equal(await button(modal, '下载').count(), 0)
  await page.keyboard.press('Escape')
  await dismissed()
  assert.ok(await field.evaluate((el) => document.activeElement === el))
  console.log('Search link, part, comments, episodes, restrictions and focus')

  await page.locator('.account-nav[data-source="BI"]').press('Enter')
  const trigger = button(page.locator('[data-item="clip"]'), '视频详情 · 分集')
  await trigger.press('Enter')
  await heading('第一集')
  await layout()
  assert.deepEqual(
    await app.evaluate(async ({ BrowserWindow }, preload) => {
      const guest = new BrowserWindow({ show: false, webPreferences: { preload, contextIsolation: true } })
      try {
        await guest.loadURL('data:text/html,<body>fixture</body>')
        return await guest.webContents.executeJavaScript(
          'Promise.all([window.light.openBiliDetails("av42"), window.light.closeBiliDetails()])'
        )
      } finally {
        guest.destroy()
      }
    }, resolve('out/preload/index.cjs')),
    [false, false]
  )
  assert.equal(await close(), true)
  await dismissed()
  // An IPC acknowledgement can precede React's commit. Inspect the actual
  // transitions and interrupt the exit before the layer has been removed.
  const motion = await trigger.evaluate(async (origin) => {
    const surface = () => document.querySelector('.bili-details-backdrop')
    const sample = async (exiting) => {
      for (let frame = 0; frame < 30; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const el = surface()
        if (!el || !!el.closest('[inert]') !== exiting) continue
        const opacity = Number(getComputedStyle(el).opacity)
        // Reverse mid-exit. Near opacity 1 the CSS reversal can finish in
        // less than one frame, leaving no intermediate frame to inspect.
        if (opacity > 0 && opacity < (exiting ? 0.65 : 1)) return opacity
      }
    }
    origin.click()
    const entering = await sample(false)
    const original = surface()
    await Promise.allSettled(original.getAnimations().map((a) => a.finished))
    original.querySelector('.bili-window-icon').click()
    const exiting = await sample(true)
    const restored = origin === document.activeElement && !!original.closest('[aria-hidden="true"]')
    origin.click()
    const reversing = await sample(false)
    const same = original === surface() && !original.closest('[inert]')
    await Promise.allSettled(original.getAnimations().map((a) => a.finished))
    return { entering, exiting, restored, reversing, same, final: getComputedStyle(original).opacity }
  })
  assert.ok(
    motion.entering && motion.exiting && motion.restored && motion.reversing && motion.same,
    JSON.stringify(motion)
  )
  assert.equal(motion.final, '1')
  await heading('第一集')
  assert.equal(await close(), true)
  await dismissed()
  assert.ok(await trigger.evaluate((el) => document.activeElement === el))
  assert.equal(await close(), false)
  console.log('Account details, rejected foreign sender and idempotent close')

  assert.equal(await open('BV0000000001'), true)
  await modal.getByRole('alert').waitFor()
  await button(modal, '重新加载').click()
  await heading('续集 BV0000000001')
  assert.equal(await open('99'), true)
  await modal.getByRole('alert').waitFor()
  assert.equal(await modal.locator('.bili-window-hero').count(), 0)
  await button(modal, '关联视频').click()
  await heading('续集 BV1234567891')
  assert.equal(await open('BV1234567890_p2_456'), true)
  await heading('第二段')
  assert.equal(await close(), true)
  await dismissed()
  console.log('Failure, retry, unavailable audio and explicit CID')

  await page.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: {
        language: 'en',
        reduce: true,
        theme: 'day',
        appearanceMode: 'light'
      }
    })
  )
  await win.evaluate((b) => {
    b.setSize(720, 530)
  })
  await page.waitForTimeout(330) // wait for the native resize zoom policy
  await win.evaluate((b) => b.webContents.setZoomFactor(2))
  await page.waitForFunction(() => innerWidth <= 365)
  await page.locator('main.reduce').waitFor()
  assert.equal(await open('42'), true)
  await heading('示例音频')
  await layout()
  assert.match(await modal.getAttribute('aria-label'), /Audio details/)
  assert.equal(await modal.evaluate((el) => el.parentElement.getAnimations().length), 0)
  await button(modal, 'Close').press('Enter')
  await dismissed()
  assert.equal(await open('BV1234567890'), true)
  await heading('第一集')
  const title = modal.locator('.bili-window-title h1')
  const fits = () => title.evaluate((node) =>
    node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1)
  assert.equal(await fits(), false)
  await button(modal, 'Expand title').press('Enter')
  assert.ok(await button(modal, 'Collapse title').evaluate(el => document.activeElement === el))
  assert.equal(await fits(), true)
  await layout()
  await button(modal, 'Collapse title').click()
  assert.equal(await fits(), false)
  await page.evaluate(() => window.light.send({ type: 'settings', patch: { reduce: false } }))
  await page.locator('main:not(.reduce)').waitFor()
  await checkDisclosure(modal.locator('.bili-window-title'), 'button', 'h1')
  await page.evaluate(() => window.light.send({ type: 'settings', patch: { reduce: true } }))
  await page.locator('main.reduce').waitFor()
  await modal.locator('.bili-episodes summary').click()
  await checkTitle()
  await layout()
  const comments = button(modal, 'Comments')
  await comments.click()
  const embedded = modal.locator('.comment-panel-embedded')
  await embedded.getByText('测试评论', { exact: true }).waitFor()
  await embedded.locator('.lazy-tail').waitFor({ state: 'attached' })
  assert.ok(await embedded.evaluate((el) => {
    const body = el.querySelector('.body')
    const viewport = el.closest('.bili-window-scroll')
    return viewport.scrollHeight > viewport.clientHeight &&
      [el, body].every((node) =>
        node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1
      ) &&
      el.querySelectorAll('.comment-row').length === 30
  }), 'Only the details viewport should scroll, with the second page still pending')
  await embedded.locator('.lazy-tail').scrollIntoViewIfNeeded()
  await embedded.getByText('第二页评论').waitFor()
  await button(modal, 'Hide').click()
  await embedded.waitFor({ state: 'detached' })
  assert.ok(await comments.evaluate((el) => el === document.activeElement))
  await button(modal, 'Close').press('Enter')
  await dismissed()
  await win.evaluate((b) => {
    b.webContents.setZoomFactor(1)
    b.setSize(1150, 780)
  })
  console.log('English audio dialog at 200% zoom with reduced motion')

  await app.evaluate(({ ipcMain }) => {
    globalThis.commands = []
    ipcMain.removeHandler('command')
    ipcMain.handle('command', (_, command) => {
      if (command.ids) globalThis.commands.push(command)
      return ''
    })
  })
  assert.equal(await open('av42'), true)
  await heading('第一集')
  for (const name of ['Play next', 'Add to queue', 'Download']) {
    await button(modal, name).click()
    await modal.locator('.bili-window-feedback').waitFor()
  }
  await modal.locator('.bili-episodes summary').click()
  await modal.locator('.bili-episode-card').last().locator('.video-poster').click()
  await page.waitForFunction(() => document.querySelector('.bili-details-dialog')?.ariaBusy === 'true')
  assert.equal(await open('BV1234567891'), true)
  await heading('续集 BV1234567891')
  await app.evaluate(() => globalThis.releaseDetails())
  const cover = modal.locator('.bili-window-cover-wrap')
  const coverExit = await watchHover(cover, { part: '.bili-window-cover', properties: ['scale', 'filter'] })
  await cover.click()
  await dismissed()
  assert.equal(await open('BV1234567891'), true)
  await heading('续集 BV1234567891')
  await coverExit()
  await button(modal, 'Play now').click()
  await dismissed()
  const commands = await app.evaluate(() => globalThis.commands)
  assert.deepEqual(
    commands.map((c) => c.type),
    ['insert', 'append', 'queueDownloads', 'play', 'play']
  )
  assert.deepEqual(
    commands.slice(0, 3).map((c) => c.ids),
    Array(3).fill(commands[0].ids)
  )
  assert.equal(commands[0].ids.length, 1)
  assert.notEqual(commands[3].ids[0], commands[0].ids[0])
  assert.deepEqual(commands[3].ids, commands[4].ids)
  assert.deepEqual(errors, [])
  console.log('Verified action targets and cancellation of a stale episode command')
} finally {
  await app?.close()
  profile.remove()
}
