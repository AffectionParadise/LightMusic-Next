import { answerPrompt } from '../helpers/decision.mjs'
import { checkDisclosure } from '../helpers/disclosure.mjs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

export async function testGuide({ app, w, click, snap, read, send, dir }) {
  const guide = w.getByRole('dialog', { name: '首次使用指南' })
  const closeSettings = async (parentTrigger) => {
    await w.keyboard.press('Escape')
    await w.locator('.settings.backdrop').waitFor({ state: 'detached' })
    // 迁移入口已导航到本地曲库。快捷键与扫描设置是指南的子窗口，退出时先回到原按钮。
    if (parentTrigger) {
      const trigger = guide.getByRole('button', { name: parentTrigger, exact: true })
      await trigger.waitFor()
      assert.ok(await trigger.evaluate(el => document.activeElement === el && !el.closest('[inert]')))
      await w.keyboard.press('Escape')
    }
    // 退场中的图层会先离开无障碍树，必须等到真实节点卸载后再测试新一轮展开。
    await w.locator('.guide.backdrop').waitFor({ state: 'detached' })
    assert.ok(await w.locator('.library-wrap').evaluate(el => !el.inert))
  }
  await w.locator('.qs-inline').waitFor()
  await snap('guide-start')
  await click('首次使用指南')
  await guide.getByRole('heading', { name: '先选一首喜欢的歌' }).waitFor()
  await w.mouse.move(18, 20)
  await w.waitForTimeout(400)
  await snap('guide')
  assert.equal(await w.evaluate(() => document.activeElement.innerText), '选择文件')
  await w.keyboard.press('Escape')
  await guide.waitFor({ state: 'detached' })
  assert.equal(await w.evaluate(() => document.activeElement.getAttribute('aria-label')), '首次使用指南')
  await click('首次使用指南')
  await guide.getByRole('button', { name: /在线搜索/ }).click()
  await w.waitForFunction(() => document.activeElement.matches('.search-page input[role="combobox"]'))
  await click('本地音乐')
  await click('首次使用指南')
  await guide.locator('.legacy-link').click()
  await w.getByRole('button', { name: '导入旧版目录', exact: true }).waitFor()
  await w.waitForFunction(() => {
    const button = document.querySelector('[data-pref="legacyFolder"] .import-action')
    if (!button) return false
    const rect = button.getBoundingClientRect()
    return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  })
  await closeSettings()
  await click('首次使用指南')
  await guide.locator('summary').click()
  await click('快捷键设置')
  await w.getByText('恢复默认快捷键', { exact: true }).waitFor()
  await closeSettings('快捷键设置')
  await send({ type: 'settings', patch: { language: 'en', reduce: true, shortcutsOn: false } })
  await click('Quick start')
  const en = w.getByRole('dialog', { name: 'Quick start' })
  await en.locator('summary').click()
  await en.getByText('Enable or assign shortcuts in Settings.').waitFor()
  await en.getByRole('button', { name: 'Lyrics & favorites' }).click()
  await en.getByRole('button', { name: 'Add a song first' }).click()
  await send({ type: 'settings', patch: { shortcutsOn: true } })
  await en.locator('kbd').first().waitFor()
  await w.mouse.move(18, 20)
  await snap('guide-en')
  const zoomedWidth = await w.evaluate(() => {
    const limit = Math.floor(Math.min(innerWidth / 690, innerHeight / 490) * 100)
    return innerWidth * 100 / Math.max(100, Math.min(125, limit))
  })
  await send({ type: 'settings', patch: { uiZoomEnabled: true, uiZoomStep: 125 } })
  await w.waitForFunction(width => Math.abs(innerWidth - width) <= 2, zoomedWidth)
  assert.ok(await en.locator('.body').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await w.keyboard.press('Escape')
  await en.waitFor({ state: 'detached' })
  await send({ type: 'settings', patch: { language: 'zh', reduce: false, uiZoomEnabled: false } })
  await click('首次使用指南')
  const empty = join(dir, '空目录')
  mkdirSync(empty)
  await app.evaluate(({ dialog }, empty) => {
    const select = dialog.showOpenDialog
    let count = 0
    dialog.showOpenDialog = async (...args) => {
      if (!count++) return { canceled: true, filePaths: [] }
      if (count === 2) return { canceled: false, filePaths: [empty] }
      dialog.showOpenDialog = select
      return select(...args)
    }
  }, empty)
  await guide.getByRole('button', { name: '选择文件' }).click()
  await guide.getByText(/已取消选择/).waitFor()
  await guide.getByRole('button', { name: '添加文件夹' }).click()
  await guide.getByText(/没有可导入的音乐/).waitFor()
  assert.equal((await read()).lists[0].ids.length, 0)
  await guide.getByRole('button', { name: '检查子文件夹和最短时长设置' }).click()
  await w.locator('[data-pref="recursive"]').waitFor()
  await closeSettings('检查子文件夹和最短时长设置')
  await click('首次使用指南')
  await guide.getByRole('button', { name: '选择文件' }).click()
  await guide.waitFor({ state: 'detached' })
  const target = w.locator('[data-guide-track]')
  await target.filter({ hasText: '晚风来信' }).waitFor()
  await w.waitForFunction(() => document.activeElement.matches('[data-guide-track]'))
  assert.equal((await read()).playing, false)
  assert.equal((await read()).lists[0].ids.length, 2)
  assert.ok(await target.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return rect.bottom <= document.querySelector('footer').getBoundingClientRect().top &&
      el.querySelector('.hoverPlay')?.dataset.icon === 'playSolid' &&
      getComputedStyle(el.querySelector('.hoverPlay')).opacity === '1'
  }))
  await w.locator('.guide.backdrop').waitFor({ state: 'detached' })
  await w.waitForFunction(() => !document.querySelector('.qs-hint').getAnimations().length)
  await w.mouse.move(18, 20)
  await snap('guide-play')
  await w.keyboard.press('Escape')
  await w.locator('.qs-hint').waitFor({ state: 'detached' })
  assert.ok(await w.evaluate(() => document.activeElement.matches('[data-row],.library .nav[aria-current]')))
  await click('主菜单')
  await w.locator('.popup-menu').getByText('首次使用指南').click()
  await guide.getByRole('heading', { name: '晚风来信' }).waitFor()
  await guide.getByRole('button', { name: '打开本地音乐' }).click()
  await w.waitForFunction(() => document.activeElement.matches('[data-guide-track]'))
  const before = (await read()).session
  await w.keyboard.press('Enter')
  const tip = w.locator('.qs-player')
  await tip.waitFor()
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) > 0.3)
  const started = await read()
  assert.equal(started.startedSession, started.session)
  assert.equal(started.session, before + 1)
  await w.locator('.open-cover.qs-target[aria-describedby="qs-instructions"]').waitFor()
  await w.waitForFunction(() => !document.querySelector('.qs-player').getAnimations().length)
  await snap('guide-lyrics')
  await tip.getByRole('button', { name: '收藏这首歌' }).dblclick()
  await tip.getByRole('button', { name: '在我的收藏中查看' }).waitFor()
  const heart = w.locator('footer .heart-button')
  await w.waitForFunction(() => document.querySelector('footer .heart-button')?.getAttribute('aria-label') === '取消收藏')
  assert.equal((await read()).lists.find(l => l.id === 'liked').ids.length, 1)
  await heart.click()
  await tip.getByRole('button', { name: '收藏这首歌' }).waitFor()
  assert.equal((await read()).lists.find(l => l.id === 'liked').ids.length, 0)
  await w.locator('.open-cover').click()
  await w.locator('.playpage').waitFor()
  await w.waitForFunction(() => document.activeElement.matches('header .collapse'))
  await w.keyboard.press('Escape')
  await w.locator('.playpage').waitFor({ state: 'hidden' })
  await w.waitForFunction(() => document.activeElement.matches('footer .open-cover'))
  await tip.getByRole('button', { name: '完成' }).click()
  assert.equal((await read()).playing, true)
  await w.locator('[data-track="秋日回声"]').dblclick()
  await w.waitForFunction(async () => {
    const state = await window.light.initial()
    return state.tracks[state.queue.find(item => item.key === state.current)?.id]?.title === '秋日回声' &&
      state.startedSession === state.session
  })
  assert.equal(await tip.count(), 0)
  await send({ type: 'stop' })
  console.log('PASS guided setup, picker cancellation, empty folder, search focus, import, playback, favorites and lyrics')
}

// 专辑打开时使用真实编辑器。过去新增快捷操作会移动整行工具、挤掉爱心，却未绘出按钮。
async function checkToolbarArrangement(w) {
  const editor = w.locator('.choice-studio:has([data-pref=barLayout])')
  const row = w.locator('footer.sidecontrols .right')
  const actions = w.locator('.album-meta .now-actions')
  const positions = () => row.evaluate(el => {
    const left = el.getBoundingClientRect().left
    return [...el.querySelectorAll(':scope > :not(.bar-divider)')].map(child =>
      Math.round(child.getBoundingClientRect().left - left)
    )
  })
  const open = async () => {
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    await w.locator('.pref-grid nav [data-page=appearance]').click()
    await editor.waitFor()
  }
  const close = async () => {
    await w.keyboard.press('Escape')
    await w.locator('.settings.backdrop').waitFor({ state: 'detached' })
    await w.mouse.move(16, 20)
  }
  const original = await positions()
  await open()
  const pool = editor.locator('.slot-options')
  await pool.getByRole('button', { name: '收藏', exact: true }).click()
  await pool.getByRole('button', { name: '定时停止', exact: true }).click()
  await editor.locator('[data-order=sleep]').press('End')
  await w.locator('.bar-preview .preview-launch .preview-hover[data-icon=sleep]').waitFor()
  await close()
  await actions.locator('[data-slot=sleep][data-hover=true]').waitFor()
  assert.equal(await actions.locator('.heart-button').count(), 1)
  assert.deepEqual(await positions(), original)
  const sleep = actions.locator('[data-slot=sleep]')
  if (await w.evaluate(() => matchMedia('(hover:hover)').matches)) {
    const opacity = value => w.waitForFunction(expected =>
      getComputedStyle(document.querySelector('.album-meta [data-slot=sleep]')).opacity === expected,
      value
    )
    await opacity('0')
    assert.equal(await sleep.evaluate(el => getComputedStyle(el).pointerEvents), 'none')
    await actions.locator('.heart-button').press('Tab')
    await sleep.locator('button:focus').waitFor()
    await opacity('1')
    await w.mouse.move(24, 30)
    await opacity('0')
    await actions.hover()
    await opacity('1')
  }
  await sleep.locator('button').click()
  await w.getByRole('dialog').first().waitFor()
  await w.keyboard.press('Escape')
  await w.getByRole('dialog').first().waitFor({ state: 'hidden' })
  await open()
  await editor.locator('[data-order=queue]').press('Home')
  await editor.locator('[data-order=float]').press('ArrowLeft')
  await editor.locator('[data-order=float]').press('ArrowLeft')
  await close()
  await row.locator('.queue-trigger:first-child').waitFor()
  await row.locator('.bar-divider + .cover-trigger').waitFor()
  const reordered = await positions()
  assert.equal(reordered[0], 0)
  assert.deepEqual(reordered, reordered.toSorted((a, b) => a - b))
  await row.hover()
  assert.deepEqual(await positions(), reordered)
  await open()
  await editor.getByRole('button', { name: '恢复布局' }).click()
  await close()
  await w.locator('footer.sidecontrols:not([data-custom])').waitFor()
  assert.equal(await actions.locator('[data-slot]').count(), 0)
  assert.equal(await actions.locator('.heart-button').count(), 1)
  assert.deepEqual(await positions(), original)
}

async function checkAlbumColumn({ app, w, send, read, snap }) {
  const win = await app.browserWindow(w)
  const original = await win.evaluate((b) => [...b.getContentSize(), b.webContents.getZoomFactor()])
  const { spectrum, showSeekButtons, reduce, speed } = (await read()).prefs
  const resize = async ([width, height, zoom = 1]) => {
    await win.evaluate(
      (b, [x, y, scale]) => {
        b.setContentSize(x, y)
        b.webContents.setZoomFactor(scale)
      },
      [width, height, zoom]
    )
    await w.waitForFunction(
      ([x, y]) => Math.abs(innerWidth - x) < 1 && Math.abs(innerHeight - y) < 1,
      [width / zoom, height / zoom]
    )
    await w.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    )
  }
  const check = async () => {
    const issues = await w.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect()
      const cover = box('.album .cover')
      const issues = []
      const play = box('.sidecontrols .center .play')
      if (Math.abs(play.left + play.width / 2 - cover.left - cover.width / 2) > 1)
        issues.push(['play', play.left, play.width, cover.left, cover.width])
      for (const selector of [
        '.album-meta',
        '.bar-slot',
        'footer.sidecontrols',
        '.sidecontrols .progress',
        '.sidecontrols .center',
        '.sidecontrols .right',
        ...(document.querySelector('.album .bars') ? ['.album .bars'] : [])
      ]) {
        const { left, right } = box(selector)
        if (Math.abs(left - cover.left) > 1 || Math.abs(right - cover.right) > 1)
          issues.push([selector, left - cover.left, right - cover.right])
      }
      for (const row of ['.sidecontrols .center', '.sidecontrols .right']) {
        const items = [...document.querySelectorAll(row + ' :is(button,input)')]
          .map((el) => el.getBoundingClientRect())
          .filter((b) => b.width)
          .sort((a, b) => a.left - b.left)
        let end = cover.left
        for (const item of items) {
          if (item.left < end - 1 || item.right > cover.right + 1 || item.bottom > innerHeight + 1)
            issues.push([row, item.left, end, item.right, cover.right])
          end = item.right
        }
      }
      const tools = document.querySelector('.sidecontrols .right')
      const first = tools.firstElementChild.getBoundingClientRect()
      const last = tools.lastElementChild.getBoundingClientRect()
      if (Math.abs(first.left - cover.left) > 1 || Math.abs(last.right - cover.right) > 1)
        issues.push(['tool row', first.left, last.right, cover.left, cover.right])
      const speed = tools.querySelector('.rate-button')
      if (speed.scrollWidth > speed.clientWidth + 1) issues.push(['speed', speed.scrollWidth, speed.clientWidth])
      return issues
    })
    assert.deepEqual(
      issues,
      [],
      'Album column alignment at ' + (await w.evaluate(() => innerWidth + '×' + innerHeight))
    )
  }
  try {
    await send({ type: 'settings', patch: { reduce: true, spectrum: true } })
    await w.locator('.album .bars').waitFor()
    for (const size of [
      [1480, 880],
      [960, 640],
      [880, 490],
      [1800, 900, 2],
      [1800, 1080, 2],
      [1176, 820]
    ]) {
      await resize(size)
      await check()
    }
    await snap('player-column')
    await send({ type: 'settings', patch: { showSeekButtons: true, spectrum: false } })
    await w.locator('.album .bars').waitFor({ state: 'detached' })
    await w.locator('.sidecontrols .center > :nth-child(7)').waitFor()
    await resize([1440, 490])
    await check()
    await snap('player-short')
    await send({ type: 'settings', patch: { speed: 1.25 } })
    await w.locator('.sidecontrols .rate-button small').waitFor()
    await resize([1800, 894, 2])
    await check()
    await resize([960, 640])
    await check()
  } finally {
    await send({ type: 'settings', patch: { spectrum, showSeekButtons, reduce, speed } })
    await resize(original)
  }
}

export async function testPlayerUi({ app, w, click, snap, send, read }) {
  const $ = (s) => w.locator(s)
  // 封面按钮覆盖文字。验证实际命中区和指针释放，避免直接向按钮派发点击。
  const clickSongText = async (part) => {
    const text = $('footer .openSong .song ' + part)
    await text.waitFor()
    const box = await text.boundingBox()
    assert.ok(box?.width && box.height)
    await w.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  }
  const frame = async (name) => {
    await w.mouse.move(16, 20)
    await w.waitForTimeout(410)
    await snap(name)
  }
  assert.equal(await $('footer').getByRole('button', { name: '歌词', exact: true }).count(), 0)
  assert.equal(await $('footer .queue-trigger').getAttribute('aria-label'), '播放队列')
  assert.match(await $('footer .queue-trigger').getAttribute('data-tip'), /^播放队列 · .+/)
  await $('footer .queue-trigger [data-icon="queue"]').waitFor()
  const shortcuts = $('.now-actions')
  assert.equal(await shortcuts.count(), 1)
  assert.equal(await shortcuts.locator('button').count(), 2)
  await shortcuts.locator('.track-more').click()
  const menu = w.getByRole('menu', { name: '更多操作' })
  assert.equal(await menu.getByRole('menuitem', { name: '下载歌曲' }).isDisabled(), true)
  assert.match(await menu.locator('.track-download').getAttribute('data-tip'), /本地/)
  assert.equal(await menu.getByRole('menuitem', { name: '歌曲评论' }).isDisabled(), true)
  await frame('track-menu')
  await w.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  await clickSongText('strong')
  await $('.album-meta').waitFor()
  assert.equal(await $('.album-meta .now-actions button').count(), 2)
  assert.equal(await shortcuts.count(), 1)
  await frame('player-meta')
  await checkToolbarArrangement(w)
  await checkAlbumColumn({ app, w, send, read, snap })
  const artwork = $('.playpage .album .cover')
  assert.equal(await artwork.getAttribute('role'), 'button')
  await artwork.click()
  await $('.photo-view').waitFor()
  await w.keyboard.press('Escape')
  await $('.photo-view').waitFor({ state: 'detached' })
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
  await click('返回')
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
  assert.ok(await $('.guide .body').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await w.keyboard.press('Escape')
  await click('打开播放页')
  await frame('player-small')
  assert.equal(await $('footer [data-tip="切换歌词样式"]').count(), 0)
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  assert.equal(await $('footer [data-tip="Style"]').count(), 0)
  const longTitle = '山谷里的风与海面上的云'.repeat(6)
  const writing = send({ type: 'tags', ids: [playing.id], patch: { title: longTitle } })
  await answerPrompt(w, 'edit')
  await writing
  await $('footer .song strong').filter({ hasText: longTitle }).waitFor({ state: 'attached' })
  await $('footer .track-more').click()
  await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).click()
  await info.locator('h3').waitFor()
  await frame('track-info-small')
  assert.equal(await info.locator('h3').textContent(), longTitle)
  assert.ok(await info.locator('h3').evaluate((el) => {
    const line = parseFloat(getComputedStyle(el).lineHeight)
    return el.clientHeight >= 2 * line - 1 && el.scrollWidth <= el.clientWidth + 1 &&
      el.scrollHeight <= el.clientHeight + 1 && el.getBoundingClientRect().bottom <=
      el.parentElement.querySelector('.info-time').getBoundingClientRect().top
  }), 'the entire song title should wrap above the timeline')
  assert.ok(await info.locator('.body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await info.locator('summary').click()
  await info.getByText('Web Audio', { exact: true }).waitFor()
  await info.getByRole('slider').scrollIntoViewIfNeeded()
  await w.keyboard.press('Escape')
  await info.waitFor({ state: 'detached' })
  await send({ type: 'settings', patch: { language: 'en', reduce: true } })
  await clickSongText('span')
  await $('header .collapse').waitFor({ state: 'detached' })
  await clickSongText('strong')
  await $('header .collapse').waitFor()
  await click('Main menu')
  await $('.popup-menu').getByText('Quick start').click()
  const guide = w.getByRole('dialog', { name: 'Quick start' })
  await guide.getByRole('button', { name: 'Play a track', exact: true }).click()
  await guide.locator('h3').filter({ hasText: '山谷里的风' }).waitFor()
  assert.ok(await guide.locator('h3').evaluate(el => el.scrollWidth > el.clientWidth))
  assert.ok(await guide.locator('.body').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await frame('guide-long-en')
  await w.keyboard.press('Escape')
  console.log('PASS album alignment, tooltips, hover, left/right flyouts, cancel and remove one playlist')
}
