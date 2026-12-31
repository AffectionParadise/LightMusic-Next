import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempDisposableSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-panels-'))
const id = 'c'.repeat(64)
writeFileSync(join(profile.path, id + '.wav'), guideWave(90))
writeFileSync(join(profile.path, id + '.lrc'), '[00:00.00]晚风吹过山岗\n[00:10.00]秋日回声\n[00:36.00]花开')
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path: join(profile.path, id + '.wav'),
        filename: id + '.wav',
        format: 'WAV',
        title: '晚风来信',
        artist: '轻音 · 测试样本',
        duration: 90,
        qualityChecked: true
      }
    },
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
    queue: [{ id, key: id }],
    current: id,
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      style: 'sonnet',
      cardMaterial: 'liquid',
      followOS: false,
      mode: 101
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = resolve('.scratch/runs/folia-panels')
mkdirSync(shots, { recursive: true })
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
const openTools = async () => {
  await w.getByRole('button', { name: '播放选项', exact: true }).click()
  await w.locator('.folia-tools .dialog').waitFor()
}
const close = async () => {
  await w.keyboard.press('Escape')
  await w.locator('.backdrop.folia-tools:not([inert])').waitFor()
  await w.locator('.backdrop:not(.folia-tools)').waitFor({ state: 'detached' })
  assert.ok(await w.locator('.folia-tools').evaluate(el => el.contains(document.activeElement)))
  await w.keyboard.press('Escape')
  await w.locator('.backdrop').waitFor({ state: 'hidden' })
}
const checkSurface = async (selector, name) => {
  const surface = w.locator(selector)
  await surface.waitFor()
  const metrics = await surface.evaluate((el) => ({
    box: (() => {
      const r = el.getBoundingClientRect()
      return { top: r.top, height: r.height, bottom: r.bottom }
    })(),
    viewport: [innerWidth, innerHeight],
    width: el.clientWidth,
    scrollWidth: el.scrollWidth,
    height: el.clientHeight,
    scrollHeight: el.scrollHeight,
    controls: [...el.querySelectorAll('button,input,textarea')].filter(
      (x) => x.getBoundingClientRect().width > 0
    ).length
  }))
  assert.ok(metrics.controls >= 4, name + ' controls missing')
  assert.ok(metrics.scrollWidth <= metrics.width + 1, name + ' horizontal overflow')
  const cards = surface.locator('.folia-theme-editor-shell, .folia-theme-song, .folia-ai-generate, .fia-work, ' +
    '.folia-segmentation-list-panel, .folia-segmentation-field, .folia-segmentation-original, .folia-segmentation-import')
  const materials = await cards.evaluateAll(nodes => nodes.map(node => {
    const css = getComputedStyle(node)
    return [node.className, css.backgroundImage !== 'none' && css.backdropFilter !== 'none' && css.boxShadow !== 'none']
  }))
  assert.ok(materials.length >= 3 && materials.every(([, applied]) => applied), JSON.stringify(materials))
  await surface.screenshot({ path: join(shots, name + '.png') })
}
try {
  await w.locator('header').waitFor()
  await w.evaluate((value) => window.light.send({ type: 'play', ids: [value] }), id)
  await w.getByRole('button', { name: '打开播放页', exact: true }).click()
  await w.frameLocator('main > .folia').locator('#stage canvas').first().waitFor()

  await openTools()
  await w.getByRole('button', { name: '调整分词', exact: true }).click()
  await checkSurface('.folia-segmentation-dialog', 'segmentation')
  const segmentationOverlay = await w.locator('.backdrop.folia-segmentation').evaluate((el) => {
    const dialog = el.querySelector('.folia-segmentation-dialog')
    const rect = dialog?.getBoundingClientRect()
    return {
      background: getComputedStyle(el).backgroundColor,
      dialogWidth: rect?.width ?? 0,
      viewportWidth: innerWidth
    }
  })
  assert.notEqual(segmentationOverlay.background, 'rgba(0, 0, 0, 0)', 'segmentation scrim missing')
  assert.ok(
    segmentationOverlay.dialogWidth < segmentationOverlay.viewportWidth,
    'segmentation dialog should keep side margins'
  )
  const headerBackground = await w
    .locator('.folia-dialog-header')
    .evaluate((el) => getComputedStyle(el).backgroundImage)
  assert.equal(headerBackground, 'none', 'Folia header gradient should be removed')
  const resizeModes = await w
    .locator('.folia-segmentation-field textarea, .folia-segmentation-import textarea')
    .evaluateAll(fields => fields.map(el => getComputedStyle(el).resize))
  assert.deepEqual(resizeModes, ['vertical', 'vertical'], 'both editors should resize vertically')
  await w
    .locator('.backdrop.folia-segmentation')
    .screenshot({ path: join(shots, 'segmentation-with-scrim.png') })
  await w.locator('.folia-segmentation-dialog .folia-ai-generate').waitFor()
  await w.getByRole('button', { name: '请求远程分词', exact: true }).waitFor()
  const editor = await w.locator('.folia-segmentation-dialog').elementHandle()
  await w.getByRole('button', { name: '打开设置', exact: true }).click()
  // 打开设置要等弹层挂载后才会禁用后方控件。用原节点核对编辑器仍保留且不能交互。
  await w.locator('.settings .dialog').waitFor()
  assert.ok(await editor.evaluate(el => el.isConnected && !!el.closest('[inert]')))
  await w.locator('.settings .folia-ai-connection[data-pref="foliaAi"]').waitFor()
  await w.waitForTimeout(250)
  const aiAnchor = await w.locator('.settings .folia-ai-connection[data-pref="foliaAi"]').evaluate((el) => {
    const section = el.closest('.pref-page > section')
    const rect = el.getBoundingClientRect()
    const scroller = el.closest('.pref-page')
    return {
      sectionLabel: section?.getAttribute('aria-label') || '',
      top: rect.top,
      scrollerTop: scroller?.getBoundingClientRect().top ?? 0,
      scrollerBottom: scroller?.getBoundingClientRect().bottom ?? 0,
      activeWithin: el.contains(document.activeElement)
    }
  })
  assert.equal(aiAnchor.sectionLabel, 'Folia AI', 'Open settings should target the Folia AI section')
  assert.ok(
    aiAnchor.top >= aiAnchor.scrollerTop - 2 && aiAnchor.top < aiAnchor.scrollerBottom,
    'Folia AI anchor should be visible after opening settings'
  )
  assert.equal(aiAnchor.activeWithin, true, 'Folia AI anchor should restore focus inside the card')
  await w.locator('.settings .folia-ai-heading').click()
  await w.locator('.settings .folia-ai-fields').waitFor()
  await w.locator('.settings .folia-ai-action-buttons').waitFor()
  const aiStatus = await w.locator('.settings .folia-ai-status').evaluate((el) => ({
    idle: el.classList.contains('idle'),
    dot: el.querySelector('.folia-ai-dot')?.getBoundingClientRect().width ?? 0,
    dotColor: getComputedStyle(el.querySelector('.folia-ai-dot')).backgroundColor,
    textColor: getComputedStyle(el).color
  }))
  assert.equal(aiStatus.idle, true, 'isolated AI settings should start in the idle state')
  assert.ok(aiStatus.dot >= 7, 'AI status dot should remain visible')
  assert.equal(aiStatus.dotColor, aiStatus.textColor, 'AI status dot should use a solid state color')
  await w.waitForTimeout(350)
  // 可清空输入框使用独立标签。检查控件的实际可访问名称，避免依赖外层标签结构。
  const fields = w.locator('.settings .folia-ai-fields')
  for (const label of ['服务商预设', '远程 AI 协议', '兼容服务地址', '模型', 'API Key'])
    await fields.getByLabel(label, { exact: true }).waitFor()
  const aiFields = await fields.evaluate((el) => ({
    fields: el.querySelectorAll('.folia-ai-field').length,
    width: el.clientWidth,
    scrollWidth: el.scrollWidth
  }))
  assert.equal(aiFields.fields, 5, 'Expected preset, protocol, address, model and key')
  assert.equal(await w.getByLabel('服务商预设').locator('option').count(), 16, 'All regional sites and custom endpoint')
  await w.getByText('预览求助提示词', { exact: true }).click()
  const helpText = await w.getByLabel('求助提示词', { exact: true }).inputValue()
  assert.match(helpText, /docs\/planning\/folia-ai\.md/)
  assert.doesNotMatch(helpText, /秋日回声|127\.0\.0\.1|\.log\b/)
  await w.getByText('预览求助提示词', { exact: true }).click()
  assert.ok(aiFields.scrollWidth <= aiFields.width + 1, 'AI configuration overflow in Settings')
  const aiAutoControls = await w.locator('.settings .folia-ai-actions .folia-ai-enable').count()
  assert.equal(aiAutoControls, 3, 'AI settings should expose enable and both automation controls')
  assert.equal(
    await w.locator('.settings .folia-ai-action-buttons .pill').count(),
    4,
    'AI settings actions missing'
  )
  const aiLimit = await w.locator('.settings .folia-ai-limit-block').evaluate((el) => {
    const spinner = el.querySelector('.folia-ai-limit .lm-spinner')
    const label = el.querySelector('.folia-ai-limit > span')
    return {
      width: el.clientWidth,
      scrollWidth: el.scrollWidth,
      spinnerWidth: spinner?.getBoundingClientRect().width ?? 0,
      labelWidth: label?.getBoundingClientRect().width ?? 0,
      usageWidth: el.querySelector('.folia-ai-usage')?.getBoundingClientRect().width ?? 0,
      spinnerDisplay: spinner ? getComputedStyle(spinner).display : '',
      arrowColumn: spinner?.querySelector(':scope > span')?.getBoundingClientRect().width ?? 0,
      spinnerHeight: spinner?.getBoundingClientRect().height ?? 0
    }
  })
  assert.ok(aiLimit.scrollWidth <= aiLimit.width + 1, 'daily limit card should not overflow')
  assert.ok(aiLimit.spinnerWidth >= 80, 'daily limit spinner should keep its input and controls visible')
  assert.ok(aiLimit.labelWidth > 0 && aiLimit.usageWidth > 0, 'daily limit labels should remain visible')
  assert.equal(aiLimit.spinnerDisplay, 'flex', 'daily limit spinner should keep its horizontal layout')
  assert.ok(aiLimit.arrowColumn >= 20, 'daily limit spinner arrow column should remain visible')
  assert.ok(aiLimit.spinnerHeight >= 34, 'daily limit spinner should keep its full height')
  await w.locator('.settings .dialog').screenshot({ path: join(shots, 'folia-ai-settings.png') })
  await w.keyboard.press('Escape')
  await w.locator('.backdrop.settings').waitFor({ state: 'detached' })
  assert.ok(await editor.evaluate(el => el.isConnected && !el.closest('[inert]') && el.contains(document.activeElement)))
  assert.ok(await w.locator('.backdrop.folia-tools').evaluate(el => el.inert))
  await w.locator('.folia-segmentation-stepper button').nth(1).click()
  await w
    .locator('.folia-segmentation-list button[aria-selected=true]')
    .filter({ hasText: '秋日回声' })
    .waitFor()
  await close()

  await openTools()
  await w.getByRole('button', { name: '生成歌曲主题', exact: true }).click()
  await checkSurface('.folia-theme-dialog', 'theme')
  await w.locator('.folia-theme-dialog .folia-ai-generate').waitFor()
  await w.getByRole('button', { name: '请求远程主题', exact: true }).waitFor()
  assert.equal(
    await w.locator('.folia-theme-dialog .folia-ai-fields').count(),
    0,
    'Theme dialog should use the Settings AI configuration'
  )
  await w.getByRole('button', { name: '绑定并设为全局', exact: true }).waitFor()
  await close()
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      ?.setContentSize(690, 490)
  })
  await openTools()
  await w.getByRole('button', { name: '调整分词', exact: true }).click()
  await checkSurface('.folia-segmentation-dialog', 'segmentation-narrow')
  await close()
  await openTools()
  await w.getByRole('button', { name: '生成歌曲主题', exact: true }).click()
  await checkSurface('.folia-theme-dialog', 'theme-narrow')
  await w.locator('.folia-theme-dialog .folia-ai-generate').waitFor()
  await close()
  console.log('PASS Folia segmentation and song theme panels, navigation, focus and overflow')
} finally {
  await app.close()
  profile.remove()
}
