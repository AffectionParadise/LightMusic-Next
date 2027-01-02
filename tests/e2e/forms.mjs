import { waitForMiniReady } from '../helpers/mini-ready.mjs'
import { recommendationTab } from './recommendation-tab.mjs'
import assert from 'node:assert/strict'
import { globSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { alignedPicker, pickerPreviews } from '../helpers/picker.mjs'
import { stableHintWindow } from './tooltip-displays.mjs'

async function checkNumberHint(page, input, message) {
  const tip = page.locator('.control-hint[data-kind="validation"]:popover-open')
  await tip.waitFor()
  assert.equal(await tip.innerText(), message)
  assert.ok(await input.evaluate((field) => {
    const hint = document.querySelector('.control-hint:popover-open')
    return field.form?.noValidate && field.matches(':focus:invalid') &&
      !field.closest('[title]') && field.getAttribute('aria-describedby')?.split(/\s+/).includes(hint.id)
  }))
}

// 透明圆角输入框仍可能裁掉首尾字符的选区。
async function checkRoundedField(frame, radius) {
  const field = frame.locator('input')
  await field.focus()
  const actual = await field.evaluate(async (el) => {
    const outer = el.parentElement
    await Promise.all(outer.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished))
    const css = getComputedStyle(outer)
    const inner = getComputedStyle(el)
    return {
      radius: css.borderRadius,
      outline: css.outlineStyle,
      shadow: css.boxShadow,
      input: [inner.borderRadius, inner.outlineStyle, inner.boxShadow, inner.backgroundColor]
    }
  })
  assert.equal(actual.radius, radius)
  assert.equal(actual.outline, 'none')
  assert.match(actual.shadow, /^[^)]*\) [^,]+ inset$/)
  assert.deepEqual(actual.input, ['0px', 'none', 'none', 'rgba(0, 0, 0, 0)'])
}

// 验证完整反向过程，包括退场结束前用键盘清空。
async function checkFieldMotion(w, frame) {
  const input = frame.locator('input')
  const clear = frame.locator('.field-clear')
  const geometry = () => input.evaluate((el) => [el.offsetLeft, el.offsetWidth, el.offsetHeight])
  const before = await geometry()
  assert.ok(await clear.isDisabled())
  await input.evaluate((el) => el.blur())
  const settle = () => frame.evaluate(async (el) => {
    await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))
  })
  await settle()
  await frame.evaluate((el) => {
    el.addEventListener('transitionrun', (event) => {
      if (event.target === el && event.propertyName === 'box-shadow')
        el.dataset[el.matches(':focus-within') ? 'focusIn' : 'focusOut'] = 'yes'
      if (event.target.matches('.field-clear') && event.propertyName === 'opacity')
        el.dataset[event.target.disabled ? 'clearOut' : 'clearIn'] = 'yes'
    })
  })
  await input.fill('你')
  await settle()
  assert.deepEqual(await geometry(), before)
  await input.press('Tab')
  assert.ok(await clear.evaluate((el) => el === document.activeElement))
  await clear.press('Enter')
  assert.ok(await input.evaluate((el) => !el.value && el === document.activeElement))
  assert.ok(await clear.isDisabled())
  await settle()
  assert.equal(await clear.isVisible(), false)
  await input.fill('新的搜索')
  await input.press('Escape')
  await input.fill('再次输入')
  await settle()
  assert.deepEqual(await geometry(), before)
  assert.ok(await clear.isVisible())
  await clear.click()
  assert.ok(await input.evaluate((el) => !el.value && el === document.activeElement))
  await input.evaluate((el) => el.blur())
  await settle()
  if (!(await w.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches))) {
    for (const phase of ['focusIn', 'focusOut', 'clearIn', 'clearOut'])
      assert.equal(await frame.evaluate((el, key) => el.dataset[key], phase), 'yes', phase)
  }
}

// 先在无业务 CSS 时验证默认行为，再测真实目录输入框。仅替换目录响应，界面由 Chromium 绘制。
async function testFieldSurfaces({ app, w, set, shot }) {
  const missing = await w.locator('main').evaluate((root) => {
    const host = document.createElement('div')
    host.innerHTML = `<input><input type="text"><input type="search"><input type="password"><input type="url">
      <input type="tel"><input type="email"><textarea></textarea><input type="radio">
      <progress value="0.5"></progress><meter value="0.5"></meter>`
    root.append(host)
    try {
      return Array.from(host.children).flatMap((field) => {
        const css = getComputedStyle(field)
        const text = field.matches('textarea, input:not([type=radio])')
        if (field.matches('textarea') && (css.resize !== 'vertical' || css.scrollbarGutter !== 'stable'))
          return [field.outerHTML]
        if (text) {
          field.focus()
          for (const a of field.getAnimations()) a.finish()
        }
        const selected = getComputedStyle(field, '::selection')
        const styled = css.appearance === 'none' && parseFloat(css.borderRadius) > 0 &&
          (!text || (css.borderRadius === '11px' && css.outlineStyle === 'none' &&
            css.backgroundColor !== 'rgba(0, 0, 0, 0)' && css.boxShadow.endsWith(' inset') &&
            selected.backgroundColor !== 'rgba(0, 0, 0, 0)' && selected.color !== selected.backgroundColor))
        return styled ? [] : [field.outerHTML]
      })
    } finally {
      host.remove()
    }
  })
  assert.deepEqual(missing, [])
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('recommendation-tags')
    ipcMain.handle('recommendation-tags', () => ({ tags: [], failed: [] }))
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind, term) => ({
      items: [], songs: [], notes: [], more: false,
      kg: kind === 'kgBookSearch'
        ? { intro: term }
        : { trend: [{ date: '2026-01-01', score: 45 }, { date: '2026-01-02', score: 90 }] }
    }))
  })
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  await w.getByLabel('推荐音源', { exact: true }).selectOption('KG')
  const panel = w.locator('.kg-extras')
  await recommendationTab(w, '免费听书')
  const summary = panel.locator('summary')
  const arrow = () => summary.evaluate((el) => getComputedStyle(el, '::before').rotate)
  const position = () => summary.evaluate((el) => {
    const row = el.parentElement.getBoundingClientRect()
    const group = el.closest('.kg-extras').getBoundingClientRect()
    return [row.left - group.left, row.top - group.top, row.width]
  })
  for (const en of [false, true]) {
    await set({ language: en ? 'en' : 'zh', theme: en ? 'day' : 'default', reduce: true })
    const field = panel.getByRole('searchbox', { name: en ? 'Title or narrator' : '书名或主播' })
    await field.waitFor()
    // 首次提交搜索会以新建且折叠的介绍替换热搜。
    assert.equal(await arrow(), '-45deg')
    const before = await position()
    await summary.press('Enter')
    await panel.locator(en ? 'details p' : 'meter').first().waitFor()
    const after = await position()
    assert(after.every((n, i) => Math.abs(n - before[i]) < 1), JSON.stringify({ before, after }))
    assert.ok(await summary.evaluate((el) =>
      getComputedStyle(el).listStyleType === 'none' && getComputedStyle(el, '::before').content !== 'none'
    ))
    await checkRoundedField(panel.locator('.filter'), '11px')
    await shot(en ? 'books-en' : 'books-zh')
    assert.equal(await arrow(), '45deg')
    assert.ok(await field.evaluate((el) => {
      const frame = el.closest('.filter')
      const css = getComputedStyle(frame)
      const inner = getComputedStyle(el)
      return el === document.activeElement && el.maxLength === 120 && frame.clientHeight >= 32 &&
        frame.scrollWidth <= frame.clientWidth + 1 && parseFloat(css.borderRadius) > 0 &&
        css.boxShadow.includes('inset') && inner.outlineStyle === 'none' && inner.boxShadow === 'none' &&
        getComputedStyle(el, '::placeholder').color === css.color
    }))
    await field.fill('   ')
    assert.ok(await panel.locator('[type=submit]').isDisabled())
    await field.fill('很长的书名'.repeat(30))
    await panel.getByRole('button', { name: en ? 'Clear search' : '清空搜索' }).click()
    assert.ok(await field.evaluate((el) => !el.value && el === document.activeElement))
    await field.fill('清空')
    await field.press('Escape')
    assert.equal(await field.inputValue(), '')
    const query = en ? 'Daybreak' : '晨光'
    await field.fill('  ' + query + '  ')
    await field.press('Enter')
    await panel.locator('details p').filter({ hasText: query }).waitFor({ state: 'attached' })
    assert.equal(await field.inputValue(), query)
  }
  await set({ language: 'zh', theme: 'default', reduce: false })
}

// 每次移动一个 CSS 像素，穿过原有 2 像素间隙。只在中心悬停会漏掉两次预览间短暂回到已选行的问题。
async function testPickerPreview(w, picker, shot) {
  const rows = picker.locator('option')
  const original = await picker.inputValue()
  const checked = picker.locator('option:checked')
  const mark = () => checked.evaluate((el) => [
    el.value, getComputedStyle(el).color, getComputedStyle(el).fontWeight,
    getComputedStyle(el, '::checkmark').borderRightColor
  ])
  const before = await mark()
  const active = () => pickerPreviews(picker)
  const box = await rows.nth(2).boundingBox()
  const next = await rows.nth(3).boundingBox()
  const x = box.x + box.width / 2
  const seam = Math.round(next.y)
  await w.mouse.move(x, box.y + box.height / 2)
  await alignedPicker(picker, 2, true)
  const reduced = await picker.evaluate((el) =>
    !!el.closest('.reduce, .still-feedback') || matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  if (!reduced) {
    // 先暂停真实过渡再反向，同一矩形须从当前位置折返，不能跳回原目标。
    const marker = picker.locator('.picker-highlight')
    await marker.evaluate((el) => {
      el.addEventListener('transitionrun', () => {
        const slide = el.getAnimations().find((a) => a.transitionProperty === 'transform')
        slide.pause()
        slide.currentTime = slide.effect.getTiming().duration * 0.3
      }, { once: true })
    })
    const far = await rows.nth(4).boundingBox()
    await w.mouse.move(x, far.y + far.height / 2)
    await w.waitForFunction(() => document.querySelector('.picker-highlight')?.getAnimations().some(
      (a) => a.playState === 'paused'
    ))
    const mid = await marker.boundingBox()
    assert.ok(mid.y > box.y + 1 && mid.y < far.y - 1)
    assert.deepEqual(await rows.nth(2).boundingBox(), box)
    assert.deepEqual(await rows.nth(4).boundingBox(), far)
    await shot('source-slide')
    // 在渲染进程捕捉真实反向过渡，pointermove 后与测试程序往返一次可能已超出缩短后的动画时长。
    await marker.evaluate(el => {
      el.addEventListener('transitionrun', function capture(event) {
        if (event.propertyName !== 'transform') return
        el.removeEventListener('transitionrun', capture)
        const slide = el.getAnimations().find(a => a.transitionProperty === 'transform')
        if (!slide) return
        const time = slide.currentTime
        slide.currentTime = 0
        el.dataset.reversalStart = String(el.getBoundingClientRect().top)
        slide.currentTime = time
      })
    })
    await w.mouse.move(x, box.y + box.height / 2)
    await picker.locator('.picker-highlight[data-reversal-start]').waitFor({ state: 'attached' })
    const start = Number(await marker.getAttribute('data-reversal-start'))
    assert.ok(Math.abs(start - mid.y) < 1, 'reversal must be continuous')
    await alignedPicker(picker, 2)
  }
  for (const step of [-3, -2, -1, 0, 1, 2, 1, 0, -1, -2, 1]) {
    await w.mouse.move(x, seam + step)
    const current = await active()
    assert.equal(current.length, 1)
    assert.ok(current[0] === 2 || current[0] === 3, 'unexpected preview at row boundary')
  }
  assert.deepEqual(await active(), [3])
  assert.deepEqual(await mark(), before)
  await w.mouse.move(x, next.y + next.height / 2)
  await shot('source-preview')
  await alignedPicker(picker, 3)
  await w.keyboard.press('ArrowDown')
  assert.equal(await picker.locator('.picker-highlight').count(), 0)
  assert.deepEqual(await active(), [1])
  await w.keyboard.press('ArrowUp')
  assert.deepEqual(await active(), [0])
  await rows.nth(4).hover()
  assert.deepEqual(await active(), [4])
  await w.keyboard.press('Shift')
  assert.deepEqual(await active(), [4])
  await w.mouse.wheel(0, 120)
  await w.waitForFunction(
    (top) => document.querySelector('.source-picker select').options[2].getBoundingClientRect().top < top,
    box.y
  )
  await w.waitForFunction(() => document.querySelector('.source-picker option:hover')?.index > 4)
  assert.equal(await picker.locator('.picker-highlight').count(), 0)
  await picker.evaluate((el) => {
    const row = el.querySelector('option:hover')
    if (!row || row.index < 5) throw Error('Expected the scrolled option under the pointer')
    for (const option of el.options) {
      const painted = getComputedStyle(option).backgroundColor !== 'rgba(0, 0, 0, 0)'
      if (painted !== (row === option)) throw Error('Stale preview after scrolling')
    }
  })
  assert.deepEqual(await mark(), before)
  assert.equal(await picker.inputValue(), original)
}

// 用分离的缓冲区间检查圆角和间隙。夹具只覆盖当前渲染文档，离开时恢复浏览器的 TimeRanges。
async function checkSeekRail(w, input, seek) {
  const restore = await input.evaluateHandle((el) => {
    const media = HTMLMediaElement.prototype
    const original = Object.getOwnPropertyDescriptor(media, 'buffered')
    const total = Number(el.max)
    let progress
    let spans = [[0, 0.4], [0.52, 0.65], [0.76, 1.1]]
    Object.defineProperty(media, 'buffered', {
      configurable: true,
      get() {
        progress = () => {
          if (!this.paused) throw Error('Expected a paused decoder')
          this.dispatchEvent(new Event('progress'))
        }
        const ranges = spans
        return {
          length: ranges.length,
          start: (i) => ranges[i][0] * total,
          end: (i) => ranges[i][1] * total
        }
      }
    })
    return (ranges) => {
      if (ranges) spans = ranges
      else Object.defineProperty(media, 'buffered', original)
      progress?.()
    }
  })
  try {
    const box = await input.boundingBox()
    const rail = input.locator('..')
    const segments = rail.locator('.seek-buffer > i')
    await seek(26)
    for (const fraction of [0.18, 0.68, 0.683, 0.69, 0.18]) {
      const x = box.x + box.width * fraction
      await w.mouse.move(x, box.y + box.height / 2)
      await segments.nth(2).waitFor()
      await rail.evaluate((el, x) => {
        const line = getComputedStyle(el, '::before')
        const width = parseFloat(line.width)
        const fill = getComputedStyle(el.querySelector('input'), '::after')
        if (Math.abs(width * devicePixelRatio - Math.round(2 * devicePixelRatio)) > 0.05 ||
            line.translate !== 'none' || Number(line.zIndex) <= Number(fill.zIndex))
          throw Error('Preview line must keep a whole device pixel width above the fill')
        if (Math.abs(el.getBoundingClientRect().left + parseFloat(line.left) + width / 2 - x) > 1)
          throw Error('Preview line left the pointer')
      }, x)
    }
    const regions = await segments.evaluateAll((items) => items.map((item) => {
      const track = item.parentElement.getBoundingClientRect()
      const rect = item.getBoundingClientRect()
      return [
        Math.round(100 * (rect.x - track.x) / track.width),
        Math.round(100 * (rect.right - track.x) / track.width),
        parseFloat(getComputedStyle(item).borderRadius) >= rect.height / 2
      ]
    }))
    assert.deepEqual(regions, [[0, 40, true], [52, 65, true], [76, 100, true]])
    // 暂停时不移动指针，等待最后一个播放时钟结束后，仅通过 progress 更新区间。
    await w.mouse.move(4, 4)
    await w.waitForTimeout(600)
    await restore.evaluate((update) => update([[0.12, 0.67]]))
    await segments.nth(1).waitFor({ state: 'detached' })
    assert.deepEqual(await segments.first().evaluate((el) =>
      [parseFloat(el.style.left), Math.round(parseFloat(el.style.width))]), [12, 55])
    await restore.evaluate((update) => update([]))
    await segments.first().waitFor({ state: 'detached' })
  } finally {
    await restore.evaluate((reset) => { reset() })
    await restore.dispose()
    await seek(25)
    await w.mouse.move(4, 4)
  }
}

// 滑块是 Chromium 内部的伪元素。固定进度，避开悬停预览刻度，在真实值上方采样光晕。
async function checkPlaybackThumb(w, input) {
  const revealed = () => input.evaluate((el) => getComputedStyle(el).getPropertyValue('--thumb-reveal').trim())
  const box = await input.boundingBox()
  const x = await input.evaluate((el) => {
    const { x, width } = el.getBoundingClientRect()
    const knob = parseFloat(getComputedStyle(el).getPropertyValue('--knob'))
    return x + knob / 2 + (width - knob) * (el.valueAsNumber - Number(el.min)) / (Number(el.max) - Number(el.min))
  })
  const y = box.y + box.height / 2
  const away = () => w.mouse.move(x, y - 36)
  const glow = async () => {
    await w.waitForTimeout(260)
    return w.screenshot({ clip: { x: Math.round(x) - 4, y: Math.round(y) - 9, width: 8, height: 5 } })
  }
  await away()
  assert.equal(await revealed(), '0')
  const idle = await glow()
  const hover = () => w.mouse.move(box.x + box.width * 0.2, y)
  await hover()
  await away()
  await hover()
  assert.equal(await revealed(), '1')
  assert.ok(!idle.equals(await glow()), 'hover lights the current value')
  await w.mouse.move(x, y)
  await w.mouse.down()
  try {
    await away()
    assert.equal(await revealed(), '1', 'dragging outside keeps the thumb visible')
    assert.deepEqual(await input.boundingBox(), box)
  } finally {
    await w.mouse.up()
  }
  assert.equal(await revealed(), '0', 'pointer focus alone should not keep the thumb visible')
  await w.keyboard.press('Tab')
  await w.keyboard.press('Shift+Tab')
  assert.ok(await input.evaluate((el) => el.matches(':focus-visible')))
  assert.equal(await revealed(), '1', 'keyboard focus reveals the current value')
  await w.mouse.move(x + 3, y - 36)
  assert.equal(await revealed(), '0')
}

// 按 Chromium 真实设备缩放比例测试同一控件，含 125%。
export async function testForms({ app, w, send, read, snap, click, scale }) {
  const $ = (s) => w.locator(s)
  const set = (patch) => send({ type: 'settings', patch })
  const shot = async (name, page = w) => {
    await page.waitForTimeout(320)
    await snap('forms-' + scale + '-' + name, page)
  }
  // 横纵方向共用几何边界，含增益居中的情况。
  const verifyRails = async (selector, glow = false, page = w) => {
    const rails = await page.locator(selector).evaluateAll((els) =>
      els.map((el) => {
        const css = getComputedStyle(el)
        const knob = parseFloat(css.getPropertyValue('--knob'))
        const vertical = el.getAttribute('aria-orientation') === 'vertical'
        const size = vertical ? 'height' : 'width'
        const travel = parseFloat(css[size]) - knob
        const start = Number(css.getPropertyValue('--origin'))
        const end = (+el.value - Number(el.min)) / (Number(el.max) - Number(el.min))
        const track = getComputedStyle(el, '::before')
        const fill = getComputedStyle(el, '::after')
        return [
          Math.abs(parseFloat(track[size]) - travel),
          Math.abs(parseFloat(fill[size]) - travel * Math.abs(start - end)),
          fill.backgroundImage === 'none' &&
            fill.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
            track.boxShadow === 'none' &&
            fill.boxShadow === 'none',
          Boolean(css.getPropertyValue('--thumb-glow').trim()),
          css.getPropertyValue('--thumb-motion')
        ]
      })
    )
    assert.ok(rails.length > 0)
    for (const [total, filled, flat, lit, motion] of rails) {
      assert.ok(total < 1 && filled < 1, selector + ' alignment ' + [total, filled])
      assert.ok(flat, selector + ' should have a solid fill and unlit track')
      assert.equal(lit, glow, selector + ' thumb light')
      if (glow) assert.match(motion, /opacity .*,\s*scale /s, selector + ' thumb transitions')
    }
  }
  const verifySwitches = async () => {
    const states = await $('.pref-page input[type=checkbox]').evaluateAll((els) =>
      els.map((el) => {
        const knob = getComputedStyle(el, '::after')
        const move = new DOMMatrix(knob.transform === 'none' ? undefined : knob.transform).m41
        const x = parseFloat(knob.left) + move,
          y = parseFloat(knob.top)
        const width = parseFloat(knob.width),
          height = parseFloat(knob.height)
        return {
          on: el.checked,
          ok:
            knob.maskImage === 'none' &&
            knob.backgroundImage === 'none' &&
            knob.boxShadow === 'none' &&
            getComputedStyle(el).backgroundImage === 'none' &&
            getComputedStyle(el).boxShadow === 'none' &&
            knob.borderRadius === '50%' &&
            width === height &&
            Math.min(x, y, el.clientWidth - x - width, el.clientHeight - y - height) >= 2 &&
            (el.checked ? x > el.clientWidth / 2 - 2 : x < 4)
        }
      })
    )
    assert.ok(states.every((s) => s.ok))
    assert.equal(new Set(states.map((s) => s.on)).size, 2)
  }
  await click('暂停')
  await w.waitForTimeout(350)
  assert.equal(await w.evaluate(() => devicePixelRatio), scale)
  await send({ type: 'seek', time: 25, session: (await read()).session })
  await set({
    followOS: false,
    theme: 'default',
    corners: 'normal',
    reduce: false,
    blur: 56,
    shade: 42,
    volume: 0.58,
    hotSearch: false,
    suggest: false
  })
  await shot('player')
  await verifyRails('.progress input:visible', true)
  await verifyRails('.volume input:visible', true)
  await checkSeekRail(w, $('.seek-rail input:visible').first(), async (time) =>
    send({ type: 'seek', time, session: (await read()).session }))
  await checkPlaybackThumb(w, $('.seek-rail input:visible').first())
  await checkPlaybackThumb(w, $('.volume input[type="range"]:visible').first())
  await $('.volume').first().hover()
  await $('.volume .exact-readout:visible').first().click()
  const volumeDraft = $('.volume .exact-editor input')
  await volumeDraft.fill('101')
  await volumeDraft.hover()
  await checkNumberHint(w, volumeDraft, '请输入不大于 100 的数值。')
  await volumeDraft.press('Escape')
  assert.equal((await read()).prefs.volume, 0.58)
  assert.equal(await $('.control-hint[data-kind="validation"]:popover-open').count(), 0)
  await click('设置')
  const search = $('.pref-search')
  const query = search.locator('input')
  await checkFieldMotion(w, search)
  await query.fill('你')
  await query.press('ControlOrMeta+a')
  await checkRoundedField(search, '11px')
  assert.deepEqual(await query.evaluate((el) => [el.selectionStart, el.selectionEnd]), [0, 1])
  await shot('selected-character')
  await w.emulateMedia({ forcedColors: 'active' })
  assert.equal(await search.evaluate((el) => getComputedStyle(el).outlineStyle), 'solid')
  assert.equal(await query.evaluate((el) => getComputedStyle(el).outlineStyle), 'none')
  await w.emulateMedia({ forcedColors: 'none' })
  await query.press('Escape')
  assert.equal(await query.inputValue(), '')
  assert.ok(await query.evaluate((el) => el === document.activeElement))
  const radius = w.getByRole('group', { name: '界面圆角', exact: true })
  const sizes = $('[data-pref="windowSize"] select')
  const toggle = $('.pref-page label').filter({ hasText: '紧凑列表' }).locator('input')
  const wheel = $('.pref-page .lm-slider').first()
  const open = async (panel, row, field, segment) => {
    await sizes.click()
    await w.waitForSelector('.pref-page select:open')
    const radii = await sizes.evaluate((el) => {
      const group = document.querySelector('[data-pref="corners"] .segments')
      return [
        getComputedStyle(el, '::picker(select)').borderRadius,
        getComputedStyle(el.querySelector('option:checked')).borderRadius,
        getComputedStyle(group).borderRadius,
        getComputedStyle(group, '::before').borderRadius,
        getComputedStyle(group.querySelector('[aria-pressed=true]')).borderRadius
      ]
    })
    assert.deepEqual(radii, [panel, row, field, segment, segment].map((v) => v + 'px'))
    assert.ok(
      await sizes.evaluate((el) => {
        const button = getComputedStyle(el)
        const popup = getComputedStyle(el, '::picker(select)')
        return (
          button.backgroundImage === 'none' &&
          button.boxShadow === 'none' &&
          popup.backdropFilter === 'none' &&
          popup.backgroundImage === 'none'
        )
      })
    )
  }
  await wheel.hover()
  await shot('settings')
  const number = $('.pref-page .exact-readout').first()
  const draft = $('.pref-page .exact-editor input')
  await number.evaluate((el) => {
    el.parentElement.addEventListener('transitionrun', (event) => {
      if (event.target.classList.contains('exact-editor')) el.dataset.animated = 'true'
    })
  })
  await number.click()
  await draft.fill('41')
  await checkNumberHint(w, draft, '请从 40 起按 10 的步长输入。')
  await draft.fill('380')
  assert.equal(await $('.control-hint[data-kind="validation"]:popover-open').count(), 0)
  await shot('settings-edit')
  if (!(await w.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)))
    assert.equal(await number.getAttribute('data-animated'), 'true')
  await draft.click()
  await w.waitForFunction(() => document.querySelector('.pref-page .lm-slider').value === '380')
  assert.equal(await draft.count(), 0)
  await set({ wheelStep: 200 })
  await verifySwitches()
  await verifyRails('.pref-page .lm-slider')
  await open(14, 10, 11, 8)
  await shot('picker')
  await w.keyboard.press('Escape')
  await w.waitForTimeout(220)
  assert.ok(await radius.isVisible(), 'Escape should dismiss only the dropdown')
  assert.equal(await radius.locator('[aria-pressed=true]').innerText(), '标准')
  await radius.getByRole('button', { name: '大' }).click()
  await w.waitForSelector('.corners-large')
  await checkRoundedField(search, '22px')
  await open(22, 16, 22, 19)
  await sizes.locator('option:enabled').nth(2).hover()
  await alignedPicker(sizes, 2)
  await w.keyboard.press('Escape')
  await w.waitForSelector('.pref-page select:open', { state: 'hidden' })
  await toggle.click()
  await w.mouse.move(12, 20)
  await shot('large')
  await verifySwitches()
  for (const [key, value] of [
    ['End', '600'],
    ['Home', '40']
  ]) {
    await wheel.press(key)
    await w.waitForFunction((v) => document.querySelector('.pref-page .lm-slider').value === v, value)
    await verifyRails('.pref-page .lm-slider')
  }
  await set({ wheelStep: 200 })
  await set({ theme: 'day', reduce: true, corners: 'small' })
  await w.waitForSelector('main.light.reduce.corners-small')
  await checkRoundedField(search, '4px')
  await query.fill('abc')
  assert.equal(await search.evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  await query.press('Escape')
  await shot('light')
  await number.click()
  assert.ok(
    await draft.evaluate((el) => {
      const frame = el.closest('.exact-value')
      return (
        getComputedStyle(frame, '::before').transitionDuration === '0s' &&
        getComputedStyle(el.parentElement).transitionDuration === '0s'
      )
    })
  )
  await shot('light-edit')
  await draft.press('Escape')
  await verifySwitches()
  await verifyRails('.pref-page .lm-slider')
  await open(4, 4, 4, 2)
  await shot('light-picker')
  await sizes.locator('option:enabled').nth(1).hover()
  await sizes.locator('option:enabled').first().hover()
  await alignedPicker(sizes, await sizes.locator('option:hover').evaluate((el) => el.index), true)
  assert.equal(await sizes.locator('option:hover').evaluate((el) => getComputedStyle(el).animationName), 'none')
  await w.keyboard.press('Escape')
  await radius.getByRole('button', { name: '小' }).press('ArrowRight')
  await w.waitForSelector('.corners-normal')
  await query.fill('容量上限')
  await $('.pref-results button').filter({ hasText: '转码容量上限' }).first().click()
  const cache = w.getByLabel('转码容量上限（MiB）', { exact: true })
  const previous = await cache.inputValue()
  await cache.fill('-1')
  // 搜索跳转后待处理的滚动不得取消草稿提示。
  await cache.evaluate((field) => field.closest('.pref-page').scrollBy(0, 8))
  await checkNumberHint(w, cache, '请输入不小于 0 的数值。')
  await cache.fill('4097')
  await checkNumberHint(w, cache, '请输入不大于 4096 的数值。')
  await cache.press('Tab')
  assert.equal(await cache.inputValue(), previous)
  assert.equal(await $('.control-hint[data-kind="validation"]:popover-open').count(), 0)
  await w.keyboard.press('Escape')
  await $('.dialog').waitFor({ state: 'hidden' })
  await shot('player-light')
  await set({ theme: 'default', reduce: false, eq: [6, 3, 0, -3, -6, 1, 3, 5, 4, 2] })
  await click('音效')
  const band = $('.eq input').nth(4)
  await band.hover()
  await shot('sound')
  await verifyRails('.eq input')
  const gain = $('.eq .exact-readout').nth(4)
  assert.equal(await gain.textContent(), '-6')
  await gain.click()
  const editGain = $('.eq input[type=number]')
  await editGain.fill('20')
  await checkNumberHint(w, editGain, '请输入不大于 12 的数值。')
  await editGain.press('Tab')
  await w.waitForFunction(() => document.querySelectorAll('.eq .lm-slider')[4].value === '12')
  assert.equal(await gain.textContent(), '+12')
  await w.keyboard.press('Escape')
  await $('aside .nav').filter({ hasText: '播放队列' }).click()
  const queueSearch = $('.queue-board .filter input')
  const matches = $('.queue-board .qb-matches')
  await queueSearch.focus()
  const origin = await queueSearch.evaluate((el) => el.offsetLeft)
  assert.ok(await matches.isDisabled())
  await queueSearch.fill('你')
  assert.ok(await matches.isEnabled())
  assert.equal(await queueSearch.evaluate((el) => el.offsetLeft), origin)
  await $('.queue-board .field-clear').click()
  assert.ok(await queueSearch.evaluate((el) => el === document.activeElement && !el.value))
  assert.ok(await matches.isDisabled())
  assert.equal(await queueSearch.evaluate((el) => el.offsetLeft), origin)
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((x) => x.webContents.getURL().endsWith('#main'))
      .setContentSize(740, 560)
  )
  await $('aside .nav').filter({ hasText: '搜索' }).click()
  const lookup = $('.lookup-field')
  await checkRoundedField(lookup, '13px')
  const surface = await lookup.evaluate(async (el) => {
    const focused = getComputedStyle(el).backgroundColor
    el.querySelector('input').blur()
    await Promise.allSettled(el.getAnimations().map((a) => a.finished))
    const css = getComputedStyle(el)
    return { focused, idle: css.backgroundColor, shadow: css.boxShadow }
  })
  assert.notEqual(surface.idle, surface.focused)
  assert.match(surface.shadow, /1px inset/)
  assert.match(surface.shadow, /6px 20px/)
  await $('.source-picker select').click()
  await $('select:open').waitFor()
  await shot('sources')
  await testPickerPreview(w, $('.source-picker select'), shot)
  const readIcons = () =>
    $('.source-picker option').evaluateAll((options) =>
      Object.fromEntries(
        options.map((option) => {
          const style = getComputedStyle(option, '::before')
          return [option.value, option.value === 'ALL' ? style.maskImage : style.backgroundImage]
        })
      )
    )
  const icons = await readIcons()
  assert.equal(icons.ME, undefined, 'programme-only providers stay out of music searches')
  await w.keyboard.press('Escape')
  for (const kind of ['programSearch', 'mv', 'album', 'user', 'music']) {
    await $('.search-type select').selectOption(kind)
    Object.assign(icons, await readIcons())
  }
  // 旧曲目仍需要隐藏的适配器。按清单逐个核对可选项和隐藏项，另查图标是否重复。
  const sourceRoot = resolve('src/services/sources')
  const providers = []
  for (const file of globSync('*/manifest.ts', { cwd: sourceRoot })) {
    const { default: manifest } = await import(pathToFileURL(resolve(sourceRoot, file)).href)
    const id = basename(dirname(file)).toUpperCase()
    if (manifest.selectable === false) assert.equal(icons[id], undefined, id)
    else providers.push(id)
  }
  assert.deepEqual(Object.keys(icons).sort(), ['ALL', ...providers].sort())
  assert.equal(new Set(Object.values(icons)).size, providers.length + 1)
  for (const [id, icon] of Object.entries(icons)) assert.match(icon, /^url\(/, id)
  await w.keyboard.press('Escape')
  await $('.source-picker select').selectOption('NC')
  assert.equal(
    await $('.source-picker').evaluate((el) => getComputedStyle(el, '::before').backgroundImage),
    icons.NC
  )
  await $('.source-picker select').selectOption('ALL')
  await $('.search-type select').click()
  await $('select:open').waitFor()
  await shot('groups')
  await w.keyboard.press('End')
  await shot('last-group')
  await w.keyboard.press('Escape')
  assert.equal(await $('select:open').count(), 0)
  await testFieldSurfaces({ app, w, set, shot })
  const opened = app.waitForEvent('window', { timeout: 7000 })
  await send({ type: 'mini' })
  const mini = await opened
  mini.setDefaultTimeout(6500)
  await mini.locator('.control-hint').waitFor({ state: 'attached' })
  await waitForMiniReady(app, w, mini)
  await stableHintWindow(mini)
  await mini.getByRole('button', { name: '音量', exact: true }).click()
  await mini.getByLabel('迷你播放器音量').fill('0.38')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.volume === 0.38)
  await verifyRails('.progress input:visible', true, mini)
  await verifyRails('.grow input[type=range]', true, mini)
  const readout = mini.locator('.mini-volume .exact-readout')
  await readout.click()
  const level = mini.locator('.mini-volume .exact-editor input')
  await mini.waitForFunction(() => {
    const editor = document.querySelector('.mini-volume .exact-editor')
    return editor && editor.querySelector('input') === document.activeElement && getComputedStyle(editor).opacity === '1'
  })
  await level.fill('-1')
  // 控件已获键盘焦点时，窗口边界移过指针不应取消待显示的数字校验提示。
  await level.evaluate((input) => {
    if (!input.matches(':focus:invalid')) throw Error('未保留无效输入焦点')
    document.documentElement.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
  })
  await checkNumberHint(mini, level, '请输入不小于 0 的数值。')
  await level.fill('57')
  await level.press('Escape')
  assert.equal(await readout.textContent(), '38%')
  await mini.mouse.move(12, 15)
  await mini.getByLabel('迷你播放器音量').blur()
  await shot('mini', mini)
  await send({ type: 'mini' })
  console.log('PASS switches, range alignment, theme, popup keys and grouped search at scale', scale)
}
