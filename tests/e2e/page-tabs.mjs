// Shared page headers. The library, history, downloads and queue are entirely synthetic.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { checkSlide } from '../helpers/slide-mark.mjs'

const root = mkdtempDisposableSync(join(tmpdir(), 'lm-page-tabs-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/page-tabs')
const scale = process.argv.includes('--150') ? 1.5 : 1
mkdirSync(shots, { recursive: true })
const ids = ['a', 'b', 'c']
const jobs = ['已完成', '中断', '已跳过'].map((state, i) => ({
  id: String(i + 1).padStart(64, '0'),
  title: '清晨 ' + i,
  kind: 'music',
  state,
  bytes: 0,
  total: 0
}))
writeFileSync(
  join(root.path, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [
      { id: 'local', title: '本地音乐', kind: 'local', ids },
      { id: 'liked', title: '我的收藏', kind: 'collection', ids }
    ],
    data: Object.fromEntries(
      ids.map((id, i) => [
        id,
        {
          id,
          title: '清晨 ' + i,
          artist: '山谷',
          album: '四季',
          duration: 180,
          path: join(root.path, id + '.wav')
        }
      ])
    ),
    queue: ids.map((id) => ({ id, key: id })),
    history: ids,
    jobs,
    current: 'a',
    prefs: {
      language: 'zh',
      theme: 'default',
      followOS: false,
      reduce: true,
      autoResume: false,
      autoCheckUpdates: false,
      onlineLyrics: false,
      hotSearch: false,
      suggest: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: root.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
})
try {
  const w = await app.firstWindow()
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  w.setDefaultTimeout(8000)
  const errors = []
  w.on('pageerror', (err) => errors.push(err.message))
  await w.waitForSelector('main')
  const win = await app.browserWindow(w)
  const pages = [
    ['favorite', '我的收藏', 'Favorites'],
    ['music', '本地音乐', 'Local music'],
    ['dl', '下载管理', 'Downloads'],
    ['hist', '播放历史', 'History'],
    ['qb', '播放队列', 'Play queue']
  ]
  for (const en of [false, true]) {
    if (en)
      await w.evaluate(() =>
        window.light.send({
          type: 'settings',
          patch: { language: 'en', appearanceMode: 'light', theme: 'day' }
        })
      )
    for (const width of [1140, 690, 1920]) {
      await win.evaluate((win, width) => win.setContentSize(width, width === 690 ? 530 : 735), width)
      let reference
      for (const [key, zh, english] of pages) {
        const name = en ? english : zh
        await w.locator('aside').getByRole('button', { name, exact: true }).first().click()
        const nav = w.locator('.' + key + '-tabs.page-tabs')
        const active = nav.locator('button:is([aria-pressed=true],[aria-current=page])')
        await active.waitFor()
        await nav.scrollIntoViewIfNeeded()
        await w.evaluate(() => document.fonts.ready)
        const shot = key + '-' + (en ? 'en' : 'zh') + '-' + width
        if (key === 'qb') {
          const list = w.locator('.queue-full .queue-list')
          assert.equal(await list.evaluate((el) => getComputedStyle(el).borderTopWidth), '0px', shot)
        }
        if (width === 1140 && !en) {
          if (key === 'music' || key === 'favorite') {
            const header = w.locator('.track-line.titles:visible')
            assert.equal(await header.evaluate((el) => getComputedStyle(el).borderBottomWidth), '0px', shot)
          }
          if (key === 'dl') {
            const groups = w.locator('.dl-section')
            await groups.nth(1).waitFor()
            assert.deepEqual(
              await groups.evaluateAll((els) => els.map((el) => getComputedStyle(el, '::after').content !== 'none')),
              [false, true],
              shot
            )
          }
        }
        await nav.screenshot({ path: join(shots, shot + '.png'), animations: 'disabled' })
        const actual = await active.evaluate((item) => {
          const bar = item.parentElement
          const rect = bar.getBoundingClientRect()
          const style = getComputedStyle(item)
          const marker = bar.querySelector(':scope > .slide-mark')
          const selection = getComputedStyle(marker)
          const target = item.getBoundingClientRect()
          const current = marker.getBoundingClientRect()
          const css = getComputedStyle(bar)
          const labels = [...bar.querySelectorAll(':scope > button:not(.page-tab-more) > .page-tab-content')]
          // Keep fractional borders and label widths in the same coordinate system.
          const content =
            labels.reduce((width, label) => width + label.getBoundingClientRect().width, 0) +
            (labels.length - 1) * parseFloat(css.columnGap) +
            parseFloat(css.paddingLeft) + parseFloat(css.paddingRight) +
            parseFloat(css.borderLeftWidth) + parseFloat(css.borderRightWidth)
          const clipped = [...bar.querySelectorAll(':scope > button')]
            .filter((el) => {
              if (!el.checkVisibility({ visibilityProperty: true })) return false
              const box = el.getBoundingClientRect()
              const text = el.firstElementChild.getBoundingClientRect()
              return (
                box.left < rect.left ||
                box.right > rect.right ||
                text.width > box.width + 1 ||
                text.height > box.height + 1 ||
                box.height < 32
              )
            })
            .map((el) => el.getAttribute('aria-label'))
          return {
            clipped,
            spare: rect.width - content,
            folded: bar.hasAttribute('data-folded'),
            aligned: ['left', 'top', 'width', 'height'].every((k) => Math.abs(current[k] - target[k]) < 1),
            skin: [
              getComputedStyle(bar).backgroundColor,
              getComputedStyle(bar).borderRadius,
              selection.backgroundColor,
              selection.opacity,
              style.color,
              style.borderRadius,
              selection.outlineColor,
              selection.outlineStyle
            ]
          }
        })
        assert.deepEqual(actual.clipped, [], shot)
        assert.ok(actual.spare <= 2, shot + ' spare width ' + actual.spare)
        if (width === 1920) assert.equal(actual.folded, false, shot)
        assert.ok(actual.aligned, shot)
        assert.equal(actual.skin[3], '1', shot)
        reference ??= actual.skin
        assert.deepEqual(actual.skin, reference, shot)
        const selected = await active.getAttribute('aria-label')
        await active.press('ArrowRight')
        assert(
          await active.evaluate((item) => {
            const visible = [...item.parentElement.querySelectorAll(':scope > button')].filter((el) =>
              el.checkVisibility({ visibilityProperty: true })
            )
            return document.activeElement === visible[(visible.indexOf(item) + 1) % visible.length]
          }),
          shot
        )
        assert.equal(await active.getAttribute('aria-label'), selected, shot)
        const more = nav.locator('.page-tab-more')
        if (key === 'music' && width === 1140 && !en) {
          await active.press('End')
          assert.equal(await more.isVisible(), false)
          await win.evaluate((win) => win.setContentSize(690, 530))
          await more.waitFor()
          await active.and(w.locator(':focus')).waitFor()
          await more.press('ArrowDown')
          const popup = w.locator('.page-tab-menu[role=menu]')
          await popup.waitFor()
          await win.evaluate((win) => win.setContentSize(1140, 735))
          await more.waitFor({ state: 'hidden' })
          await popup.waitFor({ state: 'hidden' })
          await active.and(w.locator(':focus')).waitFor()
        }
        if (await more.isVisible()) {
          await more.press('ArrowDown')
          const menu = w.locator('.page-tab-menu[role=menu]')
          await menu.waitFor()
          await w.keyboard.press('Escape')
          await menu.waitFor({ state: 'hidden' })
          assert(await more.evaluate((el) => document.activeElement === el), shot)
          await more.click()
          const last = menu.getByRole('menuitem').last()
          const target = await last.locator('span').innerText()
          await last.click()
          await active.waitFor()
          assert.equal(await active.getAttribute('aria-label'), target, shot)
        }
      }
      console.log('PASS shared tabs, layout, focus and overflow', { en, width, scale })
    }
  }
  await win.evaluate((win) => win.setContentSize(1140, 735))
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { reduce: false } }))
  await w.locator('main:not(.reduce):not(.still-feedback)').waitFor()
  for (const [key, , name] of pages) {
    await w.locator('aside').getByRole('button', { name, exact: true }).first().click()
    const nav = w.locator('.' + key + '-tabs.page-tabs')
    await nav.locator('.slide-mark').waitFor()
    const selected = await nav.locator('[aria-current=page],[aria-pressed=true]').getAttribute('aria-label')
    await checkSlide(nav, 'button:not([aria-current],[aria-pressed=true],[data-hidden],.page-tab-more)')
    await checkSlide(nav, 'button[aria-label="' + selected + '"]')
    if (key === 'music') {
      const interrupted = await nav.evaluate(async (row) => {
        const mark = row.querySelector('.slide-mark')
        const buttons = row.querySelectorAll('button:not(.page-tab-more)')
        const left = () => new DOMMatrix(getComputedStyle(mark).transform).e
        const origin = left()
        const far = buttons[0].ariaPressed === 'true' ? buttons[buttons.length - 1] : buttons[0]
        far.click()
        await new Promise(requestAnimationFrame)
        for (const t of mark.getAnimations()) {
          t.pause()
          t.currentTime = t.effect.getTiming().duration / 4
        }
        const mid = left()
        const destination = buttons[2]
        destination.click()
        await new Promise(requestAnimationFrame)
        const next = mark.getAnimations()
        for (const t of next) t.currentTime = 0
        const restart = left()
        for (const t of next) t.finish()
        return { origin, mid, restart, end: left(), expected: destination.offsetLeft }
      })
      assert.notEqual(interrupted.mid, interrupted.origin)
      assert.ok(Math.abs(interrupted.restart - interrupted.mid) < 1, JSON.stringify(interrupted))
      assert.equal(interrupted.end, interrupted.expected)
      await w.emulateMedia({ reducedMotion: 'reduce' })
      await checkSlide(nav, 'button:first-of-type', { animated: false })
      await w.emulateMedia({ reducedMotion: 'no-preference' })
      await w.locator('main:not(.reduce):not(.still-feedback)').waitFor()
      console.log('PASS retarget in flight and system reduced motion')
    }
    console.log('PASS bidirectional slide', key)
  }
  await win.dispose()
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  root.remove()
}
