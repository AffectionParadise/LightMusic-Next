import { answerPrompt } from '../helpers/decision.mjs'
import { checkDisclosure } from '../helpers/disclosure.mjs'
import assert from 'node:assert/strict'

export async function testGuide({ w, click, snap }) {
  const guide = w.getByRole('dialog', { name: '首次使用指南' })
  const close = async () => {
    await w.keyboard.press('Escape')
    await w.locator('.settings.backdrop').waitFor({ state: 'detached' })
  }
  await click('首次使用指南')
  await guide.getByText('添加和播放').waitFor()
  await w.mouse.move(18, 20)
  await w.waitForTimeout(400)
  await snap('guide')
  await guide.locator('.legacy-link').click()
  await w.getByRole('button', { name: '导入旧版目录', exact: true }).waitFor()
  await close()
  await click('首次使用指南')
  await click('快捷键设置')
  await w.getByText('恢复默认快捷键', { exact: true }).waitFor()
  await close()
  await click('首次使用指南')
  await guide.getByRole('button', { name: '选择文件' }).click()
  console.log('PASS quick start, legacy import and shortcuts links, choose files')
}

export async function testPlayerUi({ app, w, click, snap, send, read }) {
  const $ = (s) => w.locator(s)
  const frame = async (name) => {
    await w.mouse.move(16, 20)
    await w.waitForTimeout(410)
    await snap(name)
  }
  assert.equal(await $('footer').getByRole('button', { name: '歌词', exact: true }).count(), 0)
  assert.equal(await $('footer .queue-trigger').getAttribute('title'), '播放队列')
  const shortcuts = $('.now-actions')
  assert.equal(await shortcuts.count(), 1)
  assert.equal(await shortcuts.locator('button').count(), 2)
  await shortcuts.locator('.track-more').click()
  const menu = w.getByRole('menu', { name: '更多操作' })
  assert.equal(await menu.getByRole('menuitem', { name: '下载歌曲' }).isDisabled(), true)
  assert.match(await menu.locator('.track-download').getAttribute('title'), /本地/)
  assert.equal(await menu.getByRole('menuitem', { name: '歌曲评论' }).isDisabled(), true)
  await frame('track-menu')
  await w.keyboard.press('Escape')
  await click('Now playing')
  await $('.album-meta').waitFor()
  assert.equal(await $('.album-meta .now-actions button').count(), 2)
  assert.equal(await shortcuts.count(), 1)
  await frame('player-meta')
  const artwork = $('.playpage .album .cover')
  assert.equal(await artwork.getAttribute('role'), null)
  await artwork.click()
  assert.ok(await $('.playpage .album-meta').isVisible())
  const state = await read()
  const playing = state.tracks[state.queue.find((entry) => entry.key === state.current).id]
  assert.equal(await $('.album-meta .song span').textContent(), '林屿 · 山海之间')
  await $('.album-meta .track-more').click()
  await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).click()
  const info = w.getByRole('dialog', { name: '音频信息' })
  await info.locator('.info-record img').waitFor()
  assert.equal(await info.locator('h3').innerText(), playing.title)
  assert.match(await info.locator('.info-specs').innerText(), /44\.1 kHz/)
  const offset = info.getByRole('slider', { name: '歌词偏移' })
  await offset.press('ArrowRight')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.offset === 0.1)
  await info.getByRole('button', { name: '重置偏移' }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.offset === 0)
  await frame('track-info')
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await checkDisclosure(info.locator('details.info-output'), 'summary')
  await info.locator('summary').click()
  await info.getByText('Web Audio', { exact: true }).waitFor()
  await frame('track-output')
  assert.ok(await info.locator('.body').evaluate((node) => node.scrollWidth <= node.clientWidth + 1))
  await w.keyboard.press('Escape')
  await info.waitFor({ state: 'detached' })
  assert.ok(
    await $('.album-meta').evaluate((el) => {
      const song = el.querySelector('.song')
      const a = el.querySelector('.heart-button').getBoundingClientRect()
      const b = el.querySelector('.end button:last-child').getBoundingClientRect()
      return (
        getComputedStyle(song).textAlign === 'left' &&
        song.getBoundingClientRect().right <= a.left &&
        a.right <= b.left &&
        Math.abs(a.y - b.y) < 1 &&
        Math.abs(b.right - el.getBoundingClientRect().right) < 1
      )
    })
  )
  await click('Back')
  await click('新建歌单')
  await w.getByLabel('歌单名称').fill('城市夜行')
  await frame('playlist-create')
  await click('保存')
  await send({ type: 'create', name: '周末的公路' })
  const longName = '清晨与晚风 · 沿海公路上的日出与星光'
  await send({ type: 'create', name: longName })
  const playlist = w.getByRole('button', { name: '城市夜行', exact: true })
  assert.equal(await playlist.locator('small').innerText(), '0')
  const longList = w.getByRole('button', { name: longName, exact: true })
  assert.ok(
    await longList.evaluate((el) => {
      const title = el.querySelector('span')
      const count = el.querySelector('small').getBoundingClientRect()
      return (
        title.scrollWidth > title.clientWidth &&
        title.getBoundingClientRect().right < count.left &&
        count.right <= el.getBoundingClientRect().right
      )
    })
  )
  const row = $('[data-track="晚风来信"]')
  await row.click({ button: 'right', position: { x: 100, y: 20 } })
  const trigger = $('.track-menu').getByText('添加到歌单')
  await trigger.hover()
  const child = $('.child-menu')
  await child.waitFor()
  await w.waitForTimeout(270)
  await snap('playlist-menu')
  const a = await $('.track-menu').boundingBox(),
    b = await child.boundingBox()
  assert.ok(b.x >= a.x + a.width - 1)
  const choice = child.getByText('城市夜行')
  await choice.hover()
  await w.waitForTimeout(300)
  await choice.click()
  await w.waitForFunction(
    async () => (await window.light.initial()).lists.find((l) => l.title === '城市夜行')?.ids.length === 1
  )
  await playlist.locator('small:text-is("1")').waitFor()
  assert.equal(await playlist.getAttribute('aria-description'), '1 首')
  await frame('playlist-counts')
  const bounds = await row.boundingBox()
  await row.click({ button: 'right', position: { x: bounds.width - 20, y: 20 } })
  await trigger.hover()
  await child.waitFor()
  await w.waitForTimeout(220)
  assert.ok(
    await child.evaluate(
      (el) =>
        el.getBoundingClientRect().right <=
        document.querySelector('.track-menu').getBoundingClientRect().left + 1
    )
  )
  await w.keyboard.press('Escape')
  await child.waitFor({ state: 'hidden' })
  await w.keyboard.press('Escape')
  await click('城市夜行')
  await w.getByPlaceholder('搜索列表').fill('无匹配项')
  await row.waitFor({ state: 'hidden' })
  assert.equal(await playlist.locator('small').innerText(), '1')
  await click('清除输入')
  await click('管理歌单')
  await click('删除')
  const confirm = w.locator('dialog.decision')
  await confirm.waitFor()
  await frame('playlist-removal')
  assert.match(await confirm.innerText(), /城市夜行/)
  assert.equal(await w.evaluate(() => document.activeElement.innerText), '取消')
  await w.keyboard.press('Escape')
  await confirm.waitFor({ state: 'detached' })
  assert.equal(await w.evaluate(() => document.activeElement.innerText), '删除')
  await click('删除')
  await click('移除歌单')
  await w.waitForFunction(
    async () => !(await window.light.initial()).lists.some((l) => l.title === '城市夜行')
  )
  assert.equal((await read()).lists[0].ids.length, 2)
  await send({ type: 'settings', patch: { theme: 'day', followOS: false } })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setContentSize(690, 490)
  )
  await click('主菜单')
  await $('.popup-menu').getByText('首次使用指南').click()
  await frame('guide-small')
  await w.keyboard.press('Escape')
  await click('Now playing')
  await frame('player-small')
  assert.equal(await $('footer [title="切换歌词样式"]').count(), 0)
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  assert.equal(await $('footer [title="Style"]').count(), 0)
  const writing = send({ type: 'tags', ids: [playing.id], patch: { title: '山谷里的风与海面上的云'.repeat(6) } })
  await answerPrompt(w, 'edit')
  await writing
  await $('footer .track-more').click()
  await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).click()
  await info.locator('h3').waitFor()
  await frame('track-info-small')
  assert.ok(await info.locator('h3').evaluate((el) => el.scrollWidth > el.clientWidth))
  assert.ok(await info.locator('.body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await info.locator('summary').click()
  await info.getByText('Web Audio', { exact: true }).waitFor()
  await info.getByRole('slider').scrollIntoViewIfNeeded()
  await w.keyboard.press('Escape')
  await info.waitFor({ state: 'detached' })
  console.log('PASS album alignment, tooltips, hover, left/right flyouts, cancel and remove one playlist')
}
