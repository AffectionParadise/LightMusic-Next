import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const profile = mkdtempSync(join(tmpdir(), 'lm-action-motion-'))
const rows = Array.from({ length: 60 }, (_, i) => ({
  id: 'NC-' + (8100 + i),
  title: ['晚风', '晴天', '晴天 · 日落时分现场版', '秋日来信'][i % 4] + (i > 3 ? ' ' + i : ''),
  artist: '星河乐队',
  album: '回声',
  source: 'NC',
  format: 'NC',
  duration: 185 + i,
  remote: { id: String(8100 + i), qualityType: 2 }
}))
const ids = rows.map((row) => row.id)
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids },
      { id: 'liked', title: '我喜欢', kind: 'collection', ids: [] }
    ],
    queue: ids.map((id, i) => ({ id, key: 'key-' + i })),
    current: 'key-0',
    data: Object.fromEntries(rows.map((row) => [row.id, row])),
    prefs: {
      autoResume: false,
      autoCheckUpdates: false,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  w.setDefaultTimeout(5500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const settings = (patch) =>
    w.evaluate((value) => window.light.send({ type: 'settings', patch: value }), patch)
  const first = w.locator('.content .track.item').first()
  await first.waitFor()
  await app.evaluate(({ ipcMain }, songs) => {
    ipcMain.removeHandler('lookup')
    ipcMain.handle('lookup', (_, __, { source }) => ({
      songs,
      items: [],
      responded: 1,
      ended: [source],
      failed: [],
      more: false
    }))
  }, rows)
  // Sample real CSS transitions at a known fraction, independently of refresh rate.
  const motion = (target, selector, property, hidden = false) =>
    w.evaluate(
      async ([target, selector, property, hidden]) => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        const before = document.querySelector('.content .track.item').getBoundingClientRect().y
        document.querySelector(target).click()
        await frame()
        const box = document.querySelector(selector)
        if (!box) throw Error('Missing transition surface ' + selector)
        const animations = box.getAnimations()
        const transition = animations.find((a) => a.transitionProperty === property)
        if (!transition) throw Error('Missing ' + property + ' transition on ' + selector)
        for (const a of animations) {
          a.pause()
          a.currentTime = a.effect.getTiming().duration * 0.4
        }
        await frame()
        const during = document.querySelector('.content .track.item').getBoundingClientRect().y
        const opacity = Number(getComputedStyle(box).opacity)
        const inert = box.inert
        for (const a of animations) a.finish()
        await frame()
        await frame()
        const after = document.querySelector('.content .track.item').getBoundingClientRect().y
        return { before, during, after, opacity, inert, removed: hidden && !box.isConnected }
      },
      [target, selector, property, hidden]
    )

  const settled = (selector) =>
    w.waitForFunction((s) => {
      const el = document.querySelector(s)
      return (
        el &&
        !el.closest('[inert]') &&
        !el.getAnimations({ subtree: true }).some((a) => a instanceof CSSTransition)
      )
    }, selector)
  const changed = (sample) => {
    assert.ok(sample.opacity > 0 && sample.opacity < 1, JSON.stringify(sample))
    assert.equal(sample.removed, sample.inert)
  }
  // Measure selection independently of any unfinished page entrance.
  const waitForEntrance = () =>
    first.evaluate(async (row) => {
      for (let el = row; el; el = el.parentElement) {
        const finite = el.getAnimations().filter((a) => Number.isFinite(a.effect.getComputedTiming().endTime))
        await Promise.allSettled(finite.map((a) => a.finished))
      }
    })
  const row = '.content .track.item strong'
  const cancel = '.track-toolbar .toolbar:not([inert]) button:last-child'
  await settled('.track-toolbar')
  await waitForEntrance()
  const local = await motion(row, '.toolbar[inert]', 'opacity', true)
  changed(local)
  assert.equal(local.before, local.after, 'Equal-height toolbars should not move the track list')
  await settled('.track-toolbar')
  await w.locator(cancel).click()
  await settled('.track-toolbar')
  assert.ok(
    await first.evaluate((el) => document.activeElement === el),
    'Restore focus to the selected song'
  )
  // Force the English controls onto two lines even on a wide test display.
  await settings({ language: 'en', compact: true })
  const content = w.locator('.content').first()
  const previousStyle = await content.evaluate((node) => {
    const prev = node.style.cssText
    Object.assign(node.style, {
      boxSizing: 'content-box',
      flex: 'none',
      minWidth: '0',
      paddingInline: '0',
      width: '450px'
    })
    return prev
  })
  await w.getByText('Play all', { exact: true }).first().waitFor()
  await settled('.track-toolbar')
  const wrapped = await w.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const box = document.querySelector('.track-toolbar')
    const before = box.offsetHeight
    document.querySelector('.content .track.item').click()
    await frame()
    const resize = box.querySelector('.action-switch').getAnimations()[0]
    if (!resize) throw Error('Missing height animation for wrapped controls')
    resize.pause()
    resize.currentTime = resize.effect.getTiming().duration * 0.4
    await frame()
    const during = box.offsetHeight
    resize.finish()
    await frame()
    return { before, during, after: box.offsetHeight }
  })
  assert.ok(wrapped.before > wrapped.during && wrapped.during > wrapped.after, JSON.stringify(wrapped))
  console.log('PASS wrapped controls and focus restoration', wrapped)
  await w.keyboard.press('Escape')
  await settled('.track-toolbar')
  await content.evaluate((node, style) => {
    node.style.cssText = style
  }, previousStyle)
  await settings({ language: 'zh', compact: false })
  await w.locator('footer .queue-trigger').click()
  await settled('.queue-panel')
  const queue = await motion('.queue-entry strong', '.queue-foot[inert]', 'opacity', true)
  changed(queue)
  await w.locator('.queue-foot:not([inert])').getByRole('button', { name: '取消选择', exact: true }).click()
  await settled('.queue-panel')
  assert.ok(await w.locator('.queue-list').evaluate((el) => el === document.activeElement))
  await w.keyboard.press('Escape')
  await w.locator('.queue-screen').waitFor({ state: 'hidden' })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.getByLabel('搜索音源', { exact: true }).selectOption('NC')
  const query = w.getByLabel('搜索在线歌曲', { exact: true })
  await query.fill('晴天')
  await query.press('Enter')
  await first.waitFor()
  await settled('.lookup-state')
  await waitForEntrance()
  const actions = '.search-page > .lookup-state > .action-switch'
  const active = actions + '[data-selected="true"]'
  const outgoing = actions + ' .lookup-tools[inert]'
  const summaryCancel = actions + ' .lookup-tools:not([inert]) button:last-child'
  const open = await motion(row, outgoing, 'opacity', true)
  changed(open)
  await settled(active)
  assert.equal(await w.locator('.search-page .track-toolbar').count(), 0)
  const close = await motion(summaryCancel, outgoing, 'opacity', true)
  changed(close)
  for (const sample of [open, close]) {
    assert.equal(sample.during, open.before, 'Selection must not shift the list during the fade')
    assert.equal(sample.after, open.before, 'Selection must not shift the list after the fade')
  }
  console.log('PASS search actions switch in place', open, close)

  await first.locator('strong').click()
  await w.keyboard.press('Escape')
  await first.evaluate((el) => el.click())
  await settled(active)
  assert.equal(await w.locator(actions + ' .lookup-tools').count(), 1)
  await w.keyboard.press('Control+a')
  const { prefs } = await w.evaluate(() => window.light.initial())
  await w.getByRole('button', { name: '播放所选 · ' + prefs.pageSize, exact: true }).waitFor()
  await w.keyboard.press('Escape')
  await w.locator(active).waitFor({ state: 'detached' })

  await query.focus()
  await settled('.lookup-chrome')
  const field = w.locator('.lookup-field')
  const list = w.locator('.search-page > .scroll:has(.track.item)')
  const heading = w.locator('.lookup-heading h1')
  await heading.evaluate((el) => {
    el.addEventListener('transitionrun', (e) => {
      if (e.target === el && e.propertyName === 'opacity')
        el.dataset.fades = String(Number(el.dataset.fades || 0) + 1)
    })
  })
  const initial = await field.boundingBox()
  await field.evaluate((el) => {
    el.addEventListener('transitionrun', (event) => {
      if (event.target === el && event.propertyName === 'margin-top') el.dataset.moved = 'true'
    })
  })
  await list.evaluate((el) => {
    el.scrollTop = 390
  })
  await w.locator('.search-page[data-condensed]').waitFor()
  await settled('.lookup-chrome')
  assert.equal(await heading.getAttribute('data-fades'), '1')
  assert.equal(await heading.isVisible(), false)
  const collapsed = await field.boundingBox()
  const source = await w.locator('.lookup-heading .source-picker').boundingBox()
  assert.equal(await field.getAttribute('data-moved'), 'true')
  assert.ok(collapsed.y < initial.y && collapsed.x + collapsed.width < source.x)
  const visibleRow = await list.evaluate((host) => {
    const { top, bottom } = host.getBoundingClientRect()
    return [...host.querySelectorAll('[data-row]')].find((el) => {
      const rect = el.getBoundingClientRect()
      return rect.top >= top && rect.bottom <= bottom
    }).dataset.row
  })
  const anchor = list.locator('[data-row="' + visibleRow + '"]')
  const position = async () => ({
    scroll: await list.evaluate((el) => el.scrollTop),
    y: (await anchor.boundingBox()).y
  })
  const original = await position()
  await anchor.locator('strong').click()
  await settled(active)
  assert.deepEqual(await position(), original)
  await w.locator(summaryCancel).click()
  await settled(actions)
  assert.deepEqual(await position(), original)
  assert.ok(await anchor.evaluate((el) => el === document.activeElement))
  console.log('PASS selection preserves scroll, row position and focus', original)
  await w.keyboard.press('Control+f')
  await w.locator('.search-page[data-condensed]').waitFor({ state: 'detached' })
  await settled('.lookup-chrome')
  assert.equal(await heading.getAttribute('data-fades'), '2')
  assert.equal(await heading.isVisible(), true)
  assert.deepEqual(await field.boundingBox(), initial)
  await list.evaluate((el) => {
    el.scrollTop = 0
  })
  console.log('PASS search header collapses, clears the picker and expands on Ctrl+F')

  const reducedSelection = async () => {
    await first.locator('strong').click()
    await w.locator(active).waitFor()
    assert.equal(await w.locator(active).evaluate((el) => el.getAnimations({ subtree: true })
      .filter((a) => a.effect.target.classList.contains('lookup-tools')).length), 0)
    await w.keyboard.press('Escape')
    await w.locator(active).waitFor({ state: 'detached' })
  }
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await reducedSelection()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  for (const patch of [{ reduceListMotion: true }, { reduceListMotion: false, reduce: true }]) {
    await settings(patch)
    await w.locator(patch.reduce ? 'main.reduce' : 'main.still-lists').waitFor()
    await reducedSelection()
  }
  console.log('PASS rapid reversal, selection count, system and app motion settings')
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
