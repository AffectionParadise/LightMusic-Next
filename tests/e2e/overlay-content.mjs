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
    ipcMain.handle('discover', (_, kind) => ({
      more: false,
      items: [],
      total: 2,
      commentSource: 'NC',
      songs: kind === 'mv' ? tracks.map((t) => ({ ...t, video: true, source: 'NC' })) : [],
      threads: tracks.map(({ title }, i) => ({
        id: 'item' + i,
        author: title,
        likes: i + 1,
        location: '杭州',
        timestamp: Date.now() - 60000,
        text: '旋律响起',
        runs: [
          { text: '旋律响起', marks: ['strong'] },
          { text: ' #晚风', marks: ['topic'] }
        ],
        replies: [{ author: '林屿', likes: 0, text: '这段是钢琴独奏', replies: [] }]
      }))
    }))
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
        await $('.comment-panel details summary').click()
        await $('.comment-replies').waitFor()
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
}
