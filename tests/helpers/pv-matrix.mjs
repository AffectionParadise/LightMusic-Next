import assert from 'node:assert/strict'
import { viewport } from './pv-redesign.mjs'
import { measurements } from './pv-workspace.mjs'

// 请求值是系统内容区，断点判断用编辑器实得视口。先缩小再放大，覆盖菜单按钮往返迁移。
const cases = [
  [1192, 770, 1], [1078, 760, 1], [1074, 760, 1], [734, 630, 1], [734, 564, 1],
  [734, 564, 1.25], [734, 564, 1.5], [734, 564, 1.75], [690, 490, 2],
  [920, 810, 2], [938, 810, 2], [1366, 490, 1], [1920, 1080, 1]
]
const modes = ['Easy', 'Pro', 'Mobile']

async function checkJump(frame, mode, section, settle) {
  if (mode === 'Mobile') {
    await frame.locator('#btnMenu').click()
    await settle(frame.locator('.pv-project-panel'))
    assert.equal(await frame.locator('.pv-project-panel').evaluate(el => el.scrollTop), 0)
  }
  await frame.locator('[data-jump=' + section + ']').click()
  if (mode === 'Mobile') await settle(frame.locator('.pv-project-panel'))
  return frame.evaluate(({ mode, section }) => {
    const target = document.querySelector({
      lyrics: '#lyrics', preview: '#btnPlay',
      style: mode === 'Pro' ? '#pv-tab-style' : '.theme-row select',
      export: mode === 'Pro' ? '#pv-tab-out' : '#eAspect'
    }[section])
    const box = target.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    if (target === document.activeElement && target.contains(hit) && !target.closest('[inert]')) return null
    return { section, focus: document.activeElement.id, y: [box.top, box.bottom], hit: hit?.id || hit?.className }
  }, { mode, section })
}

export async function checkMatrix(context) {
  const { frame, en, day, reduce, settle, shot } = context
  const size = await viewport(context)
  const app = frame.locator('#app')
  const failures = []
  let jumps = 0
  const theme = await frame.evaluate(() => {
    const root = document.documentElement
    return [root.lang, root.classList.contains('pv-day'), root.classList.contains('pv-still')]
  })
  assert.deepEqual(theme, [en ? 'en' : 'zh-Hans', day, reduce])
  for (const [width, height, zoom] of cases) {
    context.wire.mark(`resize-${width}x${height}-${zoom}`)
    const actual = await size(width, height, zoom)
    const log = { theme, actual, zoom }
    for (const mode of modes) {
      context.wire.mark(`matrix-${width}x${height}-${zoom}-${mode}`)
      await frame.locator('#mode' + mode).click()
      context.wire.mark(`measure-${width}x${height}-${zoom}-${mode}`)
      await settle(app)
      const info = await measurements(frame)
      log.viewport = info.viewport
      const errors = []
      const issues = await frame.evaluate(mode => {
        const failures = []
        const active = document.querySelector('.modes [aria-pressed=true]')
        if (active.id !== 'mode' + mode || active.tabIndex !== 0) failures.push('切换模式')
        const compact = mode === 'Mobile'
        if (compact && document.querySelector('.modes').clientWidth > 390) failures.push('模式切换区域过宽')
        if (compact && innerWidth > 1000) {
          const rects = ['.modes', '.viewport', '.transport', '.easy-hero'].map(s => document.querySelector(s).getBoundingClientRect())
          if (rects.some(r => Math.abs(r.left - rects[0].left) > 2)) failures.push(['单栏未对齐', rects.map(r => r.left)])
        }
        const folded = compact && matchMedia('(max-width:460px),(max-height:300px)').matches
        const button = document.getElementById('btnOmakaseTop')
        const visible = button.checkVisibility({ visibilityProperty: true }) && !button.closest('[inert]')
        if (!!button.closest('.pv-project-panel') !== folded || (compact && visible === folded))
          failures.push('生成按钮位置')
        for (const control of document.querySelectorAll('.bar button,.pv-jump button,.transport button,.pv-tabs button,.pv-arrange button,.easy-hero button')) {
          if (control.closest('[inert]') || !control.clientWidth) continue
          if (control.scrollWidth > control.clientWidth + 1 || control.scrollHeight > control.clientHeight + 1)
            failures.push([control.id || control.className, control.clientWidth, control.scrollWidth, control.clientHeight, control.scrollHeight])
        }
        return failures
      }, mode)
      errors.push(...info.widths, ...issues)
      if (!info.inside || Math.abs(info.ratio - 1) > .01 || info.iconError >= .1 ||
        Math.abs(info.play[0] - info.play[1]) > .1) errors.push(info)
      if (zoom === 2 && width === 690 || width === 1366) await shot('zoom-matrix-' + width + '-' + mode)
      if (!info.fixedWidth || mode === 'Mobile') {
        for (const section of ['lyrics', 'style', 'export', 'preview']) {
          const error = await checkJump(frame, mode, section, settle)
          if (error) errors.push(error)
          jumps++
        }
      }
      if (errors.length) {
        failures.push({ ...log, mode, errors })
        console.log('异常', JSON.stringify(failures.at(-1)))
      }
    }
    console.log('三种模式', JSON.stringify(log))
  }
  // 菜单滚动到底时，重新打开应能看见工程名。放大窗口后，不能留下失去焦点的悬浮层。
  await size(690, 490, 2)
  const menu = frame.locator('#btnMenu')
  const generate = frame.locator('#btnOmakaseTop')
  await menu.click()
  await settle(app)
  await generate.focus()
  assert.ok(await generate.evaluate(el => el.closest('.pv-project-panel').scrollTop > 0))
  await size(1192, 770)
  assert.equal(await menu.getAttribute('aria-expanded'), 'false')
  assert.ok(await generate.evaluate(el => el === document.activeElement && !el.closest('[inert]')))
  console.log('矩阵统计', { modes: cases.length * modes.length, jumps, failures: failures.length })
  assert.deepEqual(failures, [])
}
