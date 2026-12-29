import assert from 'node:assert/strict'
import { resolve, join } from 'node:path'
import { writeFileSync } from 'node:fs'

// 采样文字和单色图标下的实际背景，保持焦点、布局、图片蒙版、选区与按钮填充不变。
export async function sampleOverlay(root) {
  const page = root.page()
  await root.waitFor()
  const marks = await root.evaluate((host) => {
    const samples = []
    // 比较层叠后实际填充，关于页有独立插画。
    if (host.matches('.dialog, .queue-panel, dialog')) {
      const probe = document.createElement('i')
      probe.hidden = true
      probe.style.background = 'var(--card-surface)'
      host.append(probe)
      const fill = getComputedStyle(probe).backgroundColor
      const film = getComputedStyle(probe).backgroundImage
      probe.remove()
      const cards = host.querySelectorAll(
        [
          '.pref-card:not(:has(.about-music))',
          '.qb-now',
          '.source-now',
          '.info-media',
          '.playback-tools .tool-section',
          '.studio .tone-card',
          '.fx-module',
          '.command-rail',
          '.comment-replies',
          '.decision-items',
          '.music-option-group',
          '.hub-device',
          '.podcast-shelf'
        ].join(',')
      )
      for (const card of cards) {
        const style = getComputedStyle(card)
        if (card.getClientRects().length &&
            (style.backgroundColor !== fill || style.backgroundImage !== film))
          throw Error('Card differs from settings: ' + card.className)
      }
    }
    const add = (el, box, kind, label, color) => {
      const x = Math.floor(box.left + box.width / 2)
      const y = Math.floor(box.top + box.height / 2)
      const hit = document.elementFromPoint(x, y)
      if (!box.width || !box.height || !hit || hit.matches('img')) return
      if (!el.contains(hit) && !host.matches(':popover-open')) return
      if (el.closest(':disabled,[aria-disabled=true],[inert]')) return
      samples.push({ x, y, kind, color, label: label.trim().slice(0, 25) })
    }
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    while (walker.nextNode()) {
      const node = walker.currentNode
      const el = node.parentElement
      if (
        !node.textContent.trim() ||
        el.closest('script,style,svg') ||
        (el.closest('option') && !host.matches('select:open'))
      )
        continue
      range.selectNodeContents(node)
      for (const rect of range.getClientRects())
        add(el, rect, 'text', node.textContent, getComputedStyle(el).color)
    }
    for (const el of host.querySelectorAll('.control-icon, svg.lucide')) {
      const css = getComputedStyle(el)
      add(
        el.parentElement,
        el.getBoundingClientRect(),
        'icon',
        el.dataset.icon || el.getAttribute('class'),
        css.color
      )
    }
    for (const el of host.querySelectorAll('input,textarea')) {
      if (!['text', 'search', 'url', 'password', 'email', 'tel', 'textarea'].includes(el.type)) continue
      if (!el.getClientRects().length) continue
      const css = getComputedStyle(el)
      if (css.textAlign !== 'left' || getComputedStyle(el, '::placeholder').textAlign !== 'left')
        throw Error('Unaligned field: ' + el.outerHTML.slice(0, 120))
      if (el.placeholder && !el.value)
        add(
          el,
          el.getBoundingClientRect(),
          'text',
          el.placeholder,
          getComputedStyle(el, '::placeholder').color
        )
    }
    return samples
  })
  const style = await page.addStyleTag({
    content:
      '* { -webkit-text-fill-color: transparent !important } .control-icon, svg.lucide > * { visibility:hidden !important }'
  })
  const png = await page.screenshot({ scale: 'css' }).finally(() => style.evaluate((el) => el.remove()))
  return page.evaluate(
    async ({ marks, src }) => {
      const image = new Image()
      image.src = src
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(image, 0, 0)
      const lum = (pixel) => {
        const [r, g, b] = Array.from(pixel).map((v) => {
          v /= 255
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
      }
      for (const m of marks) {
        const p = ctx.getImageData(m.x, m.y, 1, 1)
        m.backgroundAlpha = p.data[3]
        const bg = lum(p.data)
        ctx.fillStyle = m.color
        ctx.fillRect(m.x, m.y, 1, 1)
        const fg = lum(ctx.getImageData(m.x, m.y, 1, 1).data)
        ctx.putImageData(p, m.x, m.y)
        m.ratio = Math.max(bg / fg, fg / bg)
      }
      return marks
    },
    { marks, src: 'data:image/png;base64,' + png.toString('base64') }
  )
}

export async function testOverlayMatrix({ app, w, send, read, snap, shots, click }) {
  const results = {}
  const probing = process.argv.includes('--control-states')
  const pointer = process.argv.includes('--overlay-controls')
  const content = process.argv.includes('--overlay-content')
  const windows = process.argv.includes('--overlay-windows')
  const pages = process.argv.includes('--overlay-pages')
  const filename = content ? 'content' : windows ? 'windows' : pointer ? 'controls' : pages ? 'pages' : 'matrix'
  const output = join(shots, filename + '-states.jsonl')
  if (probing) writeFileSync(output, '')
  const open = (name) =>
    app.evaluate(
      ({ BrowserWindow }, name) =>
        BrowserWindow.getAllWindows()
          .find((b) => b.webContents.getURL().endsWith('#main'))
          .webContents.send('track-tool', name),
      name
    )
  const set = (patch) => send({ type: 'settings', patch })
  const picture = (value) => send({ type: 'picture', key: 'home', value })
  const $ = (selector) => w.locator(selector).first()
  const base = {
    blur: 0,
    shade: 0,
    brightness: 100,
    saturation: 100,
    hue: 0,
    motion: 'still',
    adaptive: true,
    fade: 0,
    texture: 'original'
  }
  const audit = async (name, selector, page = w) => {
    await page.locator(selector).first().waitFor()
    if (probing) {
      const { inspectControls } = await import('./control-states.mjs')
      const count = await inspectControls(name, selector, page, output)
      results[name] = { count, low: [] }
      return
    }
    await page.waitForTimeout(200)
    await snap('matrix-' + name, page)
    const marks = await sampleOverlay(page.locator(selector).first())
    assert.ok(marks.length, 'Nothing sampled on ' + name)
    for (const m of marks) m.ratio = Number(m.ratio.toFixed(2))
    const low = marks.filter((m) => m.ratio < (m.kind === 'text' ? 4.5 : 3))
    results[name] = { count: marks.length, low }
    writeFileSync(
      join(shots, filename + '.json'),
      JSON.stringify(results, null, 2)
    )
    if (low.length) console.log(name, low.length, low.map((m) => m.label + ' ' + m.ratio).slice(0, 4))
  }
  if ((await read()).playing) await send({ type: 'toggle' })
  await send({ type: 'create', id: '', name: '背景测试' })
  await send({ type: 'picture', key: 'dialog' })
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, resolve('resources/theme/images/autumn.jpg'))
  async function* modes(page = w) {
    for (const mode of ['dark', 'light', 'custom', 'cover']) {
      await set({
        appearanceMode: mode === 'light' ? 'light' : 'dark',
        followOS: false,
        reduce: true,
        readable: true
      })
      await page
        .locator((page === w ? 'main' : '.mini') + (mode === 'light' ? '.light' : ':not(.light)'))
        .waitFor()
      await picture(
        mode === 'cover'
          ? { ...base, source: 'cover', texture: 'fluid', blur: 45 }
          : { ...base, source: 'solid', color: mode === 'light' ? '#edf3fa' : '#162031' }
      )
      if (mode === 'custom') {
        await send({ type: 'wallpaper', id: 'home' })
        assert.equal((await read()).scenes.home.source, 'custom')
      }
      await w.waitForTimeout(420)
      if (probing && page === w && !results[mode + '-library']) await audit(mode + '-library', 'main')
      yield mode
    }
  }
  if (pages) {
    assert.ok(probing, 'Use --overlay-pages with --control-states')
    const { testControlPages } = await import('./control-states.mjs')
    await testControlPages({ app, w, click, set, modes, audit })
  } else if (pointer) {
    const { testControlPointer } = await import('./control-states.mjs')
    await testControlPointer({ w, modes, open, audit })
  } else if (content) {
    const { testOverlayContent } = await import('./overlay-content.mjs')
    await testOverlayContent({ app, w, read, click, modes, audit, open })
  } else if (windows) {
    const { testOverlayWindows } = await import('./overlay-windows.mjs')
    await testOverlayWindows({ app, w, send, read, click, set, modes, audit })
  } else
    for await (const mode of modes()) {
      const shot = (name, selector) => audit(mode + '-' + name, selector)
      for (const panel of [
        'settings:network',
        'info',
        'effects',
        'queue',
        'playbackTools',
        'sleepTimer',
        'create',
        'saveQueue',
        'sourceChoice',
        'theme',
        'style',
        'lyricFile',
        'spectrum',
        'guide',
        'homeLibrary',
        'podcast',
        'commands'
      ]) {
        await open(panel)
        const selector =
          panel === 'commands' ? 'dialog.command-palette[open]' : '.backdrop > [role="dialog"]'
        if (panel === 'settings:network') {
          const input = $('.proxy-address')
          await input.scrollIntoViewIfNeeded()
          await input.focus()
          await input.fill('http://127.0.0.1:7890')
          assert.equal(await input.evaluate((el) => getComputedStyle(el).textAlign), 'left')
          await input.fill('')
        }
        if (panel === 'info') await $('.nc-match-fields').scrollIntoViewIfNeeded()
        await shot(panel.split(':')[0], selector)
        if (panel === 'info') {
          await $('.nc-match-fields').getByRole('button', { name: /^资料 ·/ }).click()
          await w.getByRole('menuitemradio', { name: '网易云补缺', exact: true }).click()
          const match = $('.nc-details').getByRole('button', { name: '用网易云匹配这首歌…' })
          await match.hover()
          await shot('match-hover', '.nc-details')
          await match.focus()
          await w.keyboard.press('Tab')
          await w.keyboard.press('Shift+Tab')
          await match.evaluate((el) => {
            if (!el.matches(':focus-visible')) throw Error('missing keyboard focus')
          })
          await match.hover()
          await w.mouse.down()
          await shot('match-pressed', '.nc-details')
          await w.mouse.up()
          await $('.nc-details [role=status]').waitFor()
          // 停在真实授权提示，不向外发送标识。
          await shot('match-confirm', 'dialog.decision[open][data-kind="settings"]')
          assert.equal(await match.getAttribute('aria-busy'), 'true')
          await w.keyboard.press('Escape')
          await $('.nc-details').getByRole('status').filter({ hasText: '已取消' }).waitFor()
          assert.ok(await match.isEnabled())
          await shot('match-result', '.nc-details')
          await $('.info-output summary').click()
          await shot('info-output', selector)
        }
        if (panel === 'effects') {
          const tabs = w.locator('.studio-tabs button')
          for (const tab of await tabs.evaluateAll((items) => items.map((el) => el.dataset.page))) {
            await $('.studio-tabs button[data-page="' + tab + '"]').click()
            await shot('effects-' + tab, selector)
          }
        }
        if (panel === 'playbackTools') {
          const tabs = w.locator('.playback-tools nav button')
          for (let tab = 1; tab < (await tabs.count()); tab++) {
            await tabs.nth(tab).click()
            await shot('tools-' + tab, selector)
          }
        }
        if (panel === 'theme') {
          await click('复制并编辑')
          await $('.theme-editor').waitFor()
          await shot('theme-editor', selector)
          await $('.theme-editor .color-trigger').click()
          await shot('color', 'dialog.color-picker[open]')
          await w.keyboard.press('Escape')
          await $('dialog.color-picker[open]').waitFor({ state: 'hidden' })
        }
        if (panel === 'style') {
          await $('.styles button[data-edit="tune"]').click()
          await w.frameLocator('.fx-screen iframe.folia').locator('canvas').first().waitFor()
          await shot('style-adjust', '.style-adjust .dialog')
        }
        if (panel === 'queue') {
          await $('.queue-panel .qb-manage').click()
          await shot('queue-menu', '.popup-menu')
          await w.getByRole('menuitem', { name: '停止并清空全部' }).click()
          await shot('decision', 'dialog.decision[open]')
          await w.keyboard.press('Escape')
          await $('dialog.decision[open]').waitFor({ state: 'hidden' })
        }
        if (panel === 'settings:network') {
          const nav = w.locator('.pref-side button[data-page]')
          for (const page of await nav.evaluateAll((items) => items.map((el) => el.dataset.page))) {
            if (page === 'network') continue
            await $('.pref-side button[data-page="' + page + '"]').click()
            await $('.pref-page[data-page="' + page + '"]').waitFor()
            await shot('settings-' + page, selector)
          }
        }
        await open('')
        await $(selector).waitFor({ state: 'hidden' })
      }
      await click('主菜单')
      await shot('main-menu', '.main-menu')
      await w.keyboard.press('Escape')
      await $('[data-track="晚风来信"]').click({ button: 'right' })
      await shot('menu', '.track-menu')
      await w.getByRole('menuitem', { name: '添加到歌单' }).focus()
      await w.keyboard.press('ArrowRight')
      await shot('submenu', '.child-menu')
      await w.keyboard.press('Escape')
      await w.getByRole('menuitem', { name: '查看封面' }).click()
      await $('.photo-view img').waitFor()
      await shot('photo', '.photo-view')
      await w.keyboard.press('Escape')
      await $('.photo-view').waitFor({ state: 'hidden' })
      console.log('CHECKED', mode, Object.keys(results).length)
    }
  assert.deepEqual(
    Object.entries(results).filter(([, entry]) => entry.low.length),
    [],
    'Low contrast'
  )
  console.log(
    'TOTAL',
    Object.keys(results).length,
    Object.values(results).reduce((n, x) => n + x.count, 0)
  )
}
