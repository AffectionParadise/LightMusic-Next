import assert from 'node:assert/strict'

// Seed content normally supplied by remote sources without contacting them.
// All views use the two real test tracks and their embedded covers.
export async function testOverlayContent({ app, w, read, click, modes, audit, open }) {
  const state = await read()
  await app.evaluate(({ ipcMain }, tracks) => {
    ipcMain.removeHandler('discover')
    ipcMain.removeHandler('sheets')
    ipcMain.handle('sheets', () => ({
      images: [],
      rows: tracks.map(({ title }, i) => ({
        id: String(i + 1),
        name: title,
        version: '钢琴版',
        difficulty: '简单',
        key: 'C',
        chords: 'C Am F G',
        bpm: 106,
        pages: 3,
        credit: '林屿'
      }))
    }))
    const reply = (id, text) => ({ id, author: '林屿', likes: 0, text, replies: [] })
    const first = reply('31', '这段是钢琴独奏')
    ipcMain.handle('discover', async (_, kind, term, page, source) => {
      if (kind === 'comments' && term.startsWith('floor.')) {
        const calls = globalThis.floorCalls
        calls.push([source, term, page])
        if (term === 'floor.8.12.42') return { threads: [], more: false }
        if (page === 1) {
          await new Promise((resolve) => {
            globalThis.releaseFloor = resolve
          })
          return { threads: [first, first], more: true }
        }
        if (calls.length === 2) throw Error('offline')
        return { threads: [first, reply('32', '第二段加入了弦乐')], more: false }
      }
      if (kind === 'comments') globalThis.floorCalls = []
      return {
        more: false,
        items: [],
        total: 3,
        commentSource: 'KG',
        songs: kind === 'mv' ? tracks.map((t) => ({ ...t, video: true, source: 'NC' })) : [],
        threads: [
          ...tracks.slice(0, 2).map(({ title }, i) => ({
            id: String(11 + i),
            author: title,
            likes: i + 1,
            location: '杭州',
            timestamp: Date.now() - 60000,
            text: '旋律响起',
            runs: [
              { text: '旋律响起', marks: ['strong'] },
              { text: ' #晚风', marks: ['topic'] }
            ],
            floor: { term: 'floor.8.' + (11 + i) + '.42', count: i ? 1 : 2 },
            replies: []
          })),
          { ...reply('13', '这场演出是哪一天？'), replies: [reply('33', '去年的夏至')] }
        ]
      }
    })
  }, Object.values(state.tracks))
  const $ = (selector) => w.locator(selector).first()
  const close = async (selector) => {
    await w.keyboard.press('Escape')
    await $(selector).waitFor({ state: 'hidden' })
  }
  for await (const mode of modes()) {
    const shot = (name, selector) => audit(mode + '-' + name, selector)
    const dialog = '.backdrop > [role="dialog"]'
    for (const tool of ['comments', 'sheets', 'mv']) {
      await open(tool)
      if (tool === 'comments') {
        const panel = $('.comment-panel')
        const triggers = panel.locator('.body > article > .comment-content > details > summary')
        const first = triggers.first()
        const calls = () => app.evaluate(() => globalThis.floorCalls)
        await first.waitFor()
        assert.deepEqual(await calls(), [])
        await first.click()
        await panel.getByText('正在获取回复…').waitFor()
        await first.press('Enter')
        await panel.locator('details[open]').waitFor({ state: 'detached' })
        await first.press('Enter')
        await panel.getByText('正在获取回复…').waitFor()
        assert.deepEqual(await calls(), [['KG', 'floor.8.11.42', 1]])
        await app.evaluate(() => globalThis.releaseFloor())
        const text = panel.getByText('这段是钢琴独奏')
        const more = panel.getByRole('button', { name: '更多回复', exact: true })
        await more.waitFor()
        assert.equal(await text.count(), 1)
        await more.locator('[data-icon=moreReplies]').waitFor()
        await shot('comment-more', dialog)
        await more.click()
        const retry = panel.getByRole('button', { name: '重试', exact: true })
        await retry.waitFor()
        assert.ok(await text.isVisible())
        await shot('comment-retry', dialog)
        await retry.click()
        await panel.getByText('第二段加入了弦乐').waitFor()
        await first.click()
        await text.waitFor({ state: 'hidden' })
        await first.click()
        await text.waitFor()
        assert.equal(await text.count(), 1)
        assert.deepEqual((await calls()).map((row) => row[2]), [1, 2, 2])
        await triggers.last().click()
        await panel.getByText('去年的夏至').waitFor()
        assert.equal((await calls()).length, 3)
        await triggers.nth(1).click({ button: 'right' })
        const show = w.getByRole('menuitem', { name: '展开回复' })
        await show.locator('[data-icon=showReplies]').waitFor()
        await show.click()
        await panel.getByText('暂无公开回复').waitFor()
        assert.deepEqual((await calls()).slice(3), [['KG', 'floor.8.12.42', 1]])
        assert.equal(await panel.locator('details button.pill').count(), 0)
        assert.equal(await triggers.nth(1).locator('.reply-count').innerText(), '0')
        await triggers.nth(1).click({ button: 'right' })
        const hide = w.getByRole('menuitem', { name: '收起回复' })
        await hide.locator('[data-icon=hideReplies]').waitFor()
        await hide.click()
        await panel.getByText('暂无公开回复').waitFor({ state: 'hidden' })
      } else {
        await $('.tool-row').waitFor()
      }
      await shot(tool, dialog)
      await close(dialog)
    }
    const list = state.lists.find((list) => list.title === '背景测试')
    await open('rename:' + list.id)
    await shot('rename', dialog)
    await close(dialog)
    const menu = async (name) => {
      await $('[data-track="晚风来信"]').click({ button: 'right' })
      await w.getByRole('menuitem', { name, exact: true }).click()
    }
    await menu('音乐资料与维护')
    await $('.music-care dl').waitFor()
    await shot('music-care', dialog)
    const caution = $('.music-care .music-caution:enabled')
    await caution.hover()
    await shot('care-hover', dialog)
    await w.mouse.down()
    try {
      await shot('care-pressed', dialog)
    } finally {
      await w.mouse.move(4, 4)
      await w.mouse.up()
    }
    await caution.waitFor()
    await close(dialog)
    await menu('编辑文件标签')
    await shot('tags', '.tag-editor')
    await click('从文件名提取标签')
    await shot('tag-pattern', '.popup-menu')
    await close('.popup-menu')
    await w.getByRole('tab', { name: '详细信息' }).click()
    await shot('tag-detail', '.tag-editor')
    await close(dialog)
    await click('智能歌单')
    await shot('smart', dialog)
    await $('.smart-presets button').press('Shift+F10')
    await shot('smart-menu', '.popup-menu')
    await close('.popup-menu')
    await close(dialog)
  }
  // Exercise a compact English layout, including a remaining page and an
  // embedded quote. This is the last view in the isolated test window.
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en' } }))
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().endsWith('#main'))
    win.setMinimumSize(480, 500)
    win.setContentSize(530, 620)
  })
  await open('comments')
  const panel = $('.comment-panel')
  await panel.getByText('Replies and quotes').first().click()
  await panel.getByText('Loading replies…').waitFor()
  await app.evaluate(() => globalThis.releaseFloor())
  await panel.getByRole('button', { name: 'More replies' }).waitFor()
  await panel.locator('.reply-toggle').last().click()
  await panel.getByText('去年的夏至').waitFor()
  const layout = await panel.evaluate((root) => ({
    width: root.clientWidth,
    overflow: [...root.querySelectorAll('.body, .reply-toggle, .comment-replies, .reply-footer')].some(
      (el) => el.scrollWidth > el.clientWidth + 1
    )
  }))
  assert.ok(layout.width < 530)
  assert.equal(layout.overflow, false)
  await audit('compact-comments', '.comment-panel')
  await close('.comment-panel')
}
