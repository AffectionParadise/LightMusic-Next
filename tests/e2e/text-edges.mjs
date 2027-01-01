// 即使 scrollWidth === clientWidth，字形也可能缺少末笔。按固有宽度对比同一标签裁剪前后。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { fonts } from '../../src/shared/fonts.ts'

const samples = [
  'button.nav.playlist-nav span',
  'div.heading h1',
  'div.trackTitle strong',
  'div.song span',
  'div.album div.song span button.credit',
  'div.browse-meta button.credit',
  'div.video-title span button.credit',
  'div.video-card.resource-song div.song span button.credit',
  'div.item span',
  'div.context button',
  'div.themes span span',
  'div.menu-exit button span',
  'div.tip span',
  'div.queue-foot span',
  'div.annual-bucket button span',
  'div.annual-title b',
  'div.story-ranks span b',
  'div.tile strong',
  'div.tile small',
  'div.item span.track-credits.artists button.credit',
  'div.item span.track-credits.artists span.credit-label',
  'div.trending-terms span',
  'div.entity-detail strong',
  'div.photo-view header.photo-header span',
  'div.recommendation-choices button.choice-item span',
  'div.lookup-tips button span',
  'div.lookup-state span.lookup-term',
  'button.lookup-keyword span',
  'div.tag-editor span.tag-subject',
  'div.comment-title p',
  'div.comment-meta button.comment-author',
  'button.current-eq span',
  'div.ir-item button span b',
  'button.island-source span',
  'div.island-cover strong',
  'div.dl-menu-info strong',
  'div.dl-meta span',
  'div.job-status small',
  'div.guide div.guide-intro h3',
  'div.guide-copy small',
  'div.qs-start h3',
  'div.qs-player strong',
  'div.desk-title span',
  'div.fx-sample span',
  'div.mini-list strong',
  'div.browse-title strong',
  'div.compact-wall div.browse-title strong',
  'div.playback-tools span.media-tool-title',
  'div.playback-tools button.media-mark b',
  'div.song-tools button.tool-filter span',
  'div.tool-row span b',
  'div.cx-songs b',
  'div.desk-poster strong',
  'div.theme-sample strong',
  'div.source-descr strong',
  'div.source-quality small',
  'div.info-record h3',
  'div.info-record p',
  'div.video-title strong'
]
const families = ['Segoe UI', ...fonts.map((f) => f.family)]
const dimensions = { cols: 5, width: 160, height: 48 }

// 保留选择器和继承字体样式，将标签与父布局隔离，再允许它在固定宽度的弹性行内收缩。
function mount({ samples, dimensions: { cols, width, height } }) {
  const grid = document.createElement('div')
  grid.id = 'edge-test'
  grid.style.cssText =
    'position:fixed;top:0;left:0;background:#18212e;display:grid;z-index:999999;pointer-events:none'
  grid.style.gridTemplateColumns = `repeat(${cols},${width}px)`
  document.body.append(grid)
  for (const sample of samples) {
    const cell = document.createElement('div')
    cell.style.cssText = `display:flex;align-items:center;height:${height}px;padding:0 8px`
    // 封面墙的常规标题允许两行，短窗口使用同一标题的单行布局。
    if (sample.startsWith('div.compact-wall ')) cell.style.container = 'wall / size'
    grid.append(cell)
    let parent = cell
    for (const spec of sample.split(' ')) {
      const [tag, ...classes] = spec.split('.')
      const el = document.createElement(tag)
      el.className = classes.join(' ')
      el.style.cssText = 'display:contents;animation:none;transform:none;opacity:1;visibility:visible'
      parent.append(el)
      parent = el
    }
    parent.dataset.edge = sample
    parent.style.cssText = 'flex:0 1 auto;color:white;transition:none;text-shadow:none;animation:none'
  }
}

// 仅不匹配时解码。Electron 的 nativeImage 可直接获得设备像素，无需额外 PNG 依赖或基准文件。
function changedCells({ nativeImage }, { clipped, open, scale, dimensions: { cols, width, height } }) {
  const [a, b] = [clipped, open].map((data) => nativeImage.createFromBuffer(Buffer.from(data, 'base64')))
  const stride = a.getSize().width
  if (
    stride !== cols * width * scale ||
    stride !== b.getSize().width ||
    a.getSize().height !== b.getSize().height
  )
    throw Error('Unexpected screenshot dimensions')
  const p = a.toBitmap(),
    q = b.toBitmap()
  const changed = new Set()
  for (let i = 0; i < p.length; i += 4) {
    if (
      Math.abs(p[i] - q[i]) <= 1 &&
      Math.abs(p[i + 1] - q[i + 1]) <= 1 &&
      Math.abs(p[i + 2] - q[i + 2]) <= 1
    )
      continue
    const row = Math.floor(i / 4 / stride / (height * scale))
    const col = Math.floor(((i / 4) % stride) / (width * scale))
    changed.add(row * cols + col)
  }
  return [...changed]
}

async function checkLabels(app, scale) {
  const page = await app.firstWindow()
  await page.waitForSelector('main > .ambient[data-art]')
  assert.equal(await page.evaluate(() => devicePixelRatio), scale)
  // 音效、曲目详情等样式随设置面板按需加载。先走实际入口，避免网格测到未加载样式的默认文字。
  const win = await app.browserWindow(page)
  const open = name => win.evaluate((browser, panel) => browser.webContents.send('track-tool', panel), name)
  await open('effects')
  await page.locator('.studio-tabs [data-page="equalizer"]').click()
  const preset = page.locator('.preset-picker .current-eq span').first()
  await preset.waitFor()
  assert.equal(await preset.evaluate(el => getComputedStyle(el).textOverflow), 'ellipsis')
  await open('')
  await page.locator('.studio-tabs').waitFor({ state: 'detached' })
  // 网格含不同窗口的控件，其样式可能由 Vite 分别分块。
  const assets = resolve('out/renderer/assets')
  for (const file of readdirSync(assets)) {
    if (/^(?:MusicIsland|mini)-.+\.css$/.test(file))
      await page.addStyleTag({ url: pathToFileURL(join(assets, file)).href })
  }
  await page.evaluate(mount, { samples, dimensions })
  const grid = page.locator('#edge-test')
  const labels = grid.locator('[data-edge]')
  for (const font of families) {
    for (const text of ['那艺娜', 'Music jf']) {
      await labels.evaluateAll(
        async (nodes, { font, text }) => {
          for (const el of nodes) {
            el.textContent = text
            el.style.fontFamily = `"${font}","Microsoft YaHei UI",sans-serif`
            el.style.removeProperty('overflow')
          }
          const faces = await document.fonts.load(`14px "${font}"`, text)
          if (font.startsWith('LM ') && !faces.length) throw Error('Font unloaded: ' + font)
          await document.fonts.ready
          for (const el of nodes) {
            const css = getComputedStyle(el)
            const expectedFlow = el.closest('.info-record')
              ? css.whiteSpace === 'normal' && css.overflowWrap === 'anywhere'
              : el.dataset.edge === 'div.browse-title strong'
                ? css.webkitLineClamp === '2' && css.overflowWrap === 'anywhere' && css.overflowY === 'hidden'
                : css.textOverflow === 'ellipsis'
            if (!expectedFlow || !el.offsetWidth || el.clientWidth < el.scrollWidth)
              throw Error(
                'Unexpected sample geometry: ' +
                  el.dataset.edge +
                  ' ' +
                  el.clientWidth +
                  '/' +
                  el.scrollWidth
              )
          }
        },
        { font, text }
      )
      const clipped = await grid.screenshot()
      await labels.evaluateAll((nodes) =>
        nodes.forEach((el) => {
          el.style.overflow = 'visible'
        })
      )
      const open = await grid.screenshot()
      if (clipped.equals(open)) continue
      const changed = await app.evaluate(changedCells, {
        clipped: clipped.toString('base64'),
        open: open.toString('base64'),
        scale,
        dimensions
      })
      assert.deepEqual(
        changed.map((i) => samples[i]),
        [],
        `Clipped strokes at ${scale}×, ${font}, ${text}`
      )
    }
    const broken = await labels.evaluateAll((nodes) => {
      for (const el of nodes) {
        el.style.removeProperty('overflow')
        el.textContent = el.closest('.info-record')
          ? '那艺娜 ' + 'MusicTitle'.repeat(10)
          : '那艺娜 Music jf '.repeat(10)
      }
      return nodes
        .filter((el) => {
          const css = getComputedStyle(el)
          const cell = el.closest('#edge-test > div')
          if (el.getBoundingClientRect().right > cell.getBoundingClientRect().right) return true
          if (el.dataset.edge === 'div.browse-title strong') {
            const height = parseFloat(css.lineHeight) * 2
            return css.webkitLineClamp !== '2' || css.overflowY !== 'hidden' ||
              Math.abs(el.clientHeight - height) > 1 || el.scrollHeight <= el.clientHeight ||
              el.scrollWidth > el.clientWidth
          }
          // 详情须完整显示标题和署名，包括无法断行的名称。
          if (el.closest('.info-record')) {
            const text = document.createRange()
            text.selectNodeContents(el)
            const lines = text.getClientRects()
            // 思源字体的笔画可能超出小数行框最多一个像素。
            return (
              lines.length < 2 ||
              lines[0].top === lines[lines.length - 1].top ||
              css.overflowY !== 'visible' ||
              el.scrollWidth > el.clientWidth ||
              el.scrollHeight > el.clientHeight + 1
            )
          }
          return css.overflowX === 'visible' || css.whiteSpace !== 'nowrap' || el.scrollWidth <= el.clientWidth
        })
        .map((el) => el.dataset.edge)
    })
    assert.deepEqual(broken, [], `Expected full details, two-line cover titles and single-line list labels at ${scale}×, ${font}`)
  }
  console.log(
    'PASS',
    scale + '×',
    families.length,
    'fonts,',
    samples.length,
    'labels, Chinese/English and long text'
  )
}

for (const scale of [1, 1.25, 1.5, 1.75, 2]) {
  const profile = mkdtempDisposableSync(join(tmpdir(), 'LightMusic-edges-'))
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale],
    env
  })
  try {
    await checkLabels(app, scale)
  } finally {
    await app.close()
    profile.remove()
  }
}
