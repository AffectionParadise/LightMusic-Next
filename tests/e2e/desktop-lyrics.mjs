import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { deskHeight, deskReserve } from '../../src/core/desktop.ts'
import { legacyLyric, lyricFormats } from '../../src/shared/lyricFiles.ts'
import { cases } from '../fixtures/lyric-format-cases.mjs'

// 渲染截图可能包含已被系统裁掉的字形。记录真实 setShape 调用，含锁定时的空闲条带。
async function watchShape(app) {
  return app.evaluateHandle(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#desktop'))
    const original = win.setShape
    const regions = []
    win.setShape = function (rects) {
      const result = original.call(this, rects)
      regions.push(rects[0])
      return result
    }
    return {
      read: () => regions.at(-1),
      regions,
      restore: () => (win.setShape = original)
    }
  })
}

export async function testDesktopLyrics({ app, desk, read, send }) {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'lm-desk-text-'))
  const shape = await watchShape(app)
  const set = (patch) => send({ type: 'settings', patch })
  const { session } = await read()
  const seek = (time) => send({ type: 'seek', time, session })
  async function open(file) {
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ filePaths: [path] })
    }, file)
    assert.equal(await send({ type: 'openLyrics' }), '', file)
  }
  const main = '.desk-view > .desk-lines > .desktop-line'
  async function check(label, expected, secondary) {
    await desk.waitForFunction(
      ([selector, text, sub]) =>
        document.querySelector(selector)?.textContent === text &&
        (!sub || document.querySelector('.desk-view > .desk-lines .desk-sub')?.textContent === sub),
      [main, expected, secondary]
    )
    const { left, right, rows } = await desk.locator('.desk-view').evaluate(async (view) => {
      await document.fonts.ready
      await new Promise(requestAnimationFrame)
      const backing = getComputedStyle(view, '::before')
      const left = view.getBoundingClientRect().left + parseFloat(backing.left)
      const rows = [...view.querySelectorAll(':scope > .desk-lines .desk-text')].filter(
        (t) => t.textContent
      )
      return {
        left,
        right: left + parseFloat(backing.width),
        rows: rows.map((text) => {
          const r = text.getBoundingClientRect()
          const box = text.parentElement.getBoundingClientRect()
          return { x: r.x, y: r.y, end: r.right, bottom: r.bottom, start: box.x, limit: box.right }
        })
      }
    })
    const clip = await shape.evaluate((s) => s.read())
    assert.ok(rows.length, label)
    for (const row of rows) {
      const detail = label + ' ' + JSON.stringify({ row, left, right, clip })
      assert.ok(row.x >= row.start - 1 && row.end <= row.limit + 1, detail)
      assert.ok(row.x >= left - 1 && row.end <= right + 1, detail)
      if (process.platform !== 'darwin') {
        assert.ok(clip && row.x >= clip.x && row.end <= clip.x + clip.width, detail)
        assert.ok(row.y >= clip.y && row.bottom <= clip.y + clip.height, detail)
      }
    }
    return clip
  }
  try {
    await set({
      deskMode: 'dual',
      deskTitle: false,
      deskSize: 46,
      deskBackground: 'soft',
      deskAlign: 'center',
      lock: true,
      reduce: true,
      translation: true,
      romaji: true
    })
    await open(resolve('tests/fixtures/vocal-parts.ttml'))
    await seek(4.5)
    const a = await check('TTML left', '云从窗前走')
    await seek(7.5)
    const b = await check('TTML right', '灯沿着桥开')
    if (process.platform !== 'darwin')
      assert.ok(a.x + a.width < b.x + b.width, 'short lines should follow the singer')
    await seek(10.7)
    await check('TTML backing', '风掠过山海', '回声')
    await seek(12)
    await check('TTML overlap', '风掠过山海', '把夜色推开')
    await seek(20)
    await check('TTML translation', '天光落进来', 'Daylight falls')
    await seek(39)
    await check('TTML RTL', 'مرحبا')

    // 验证两侧等宽歌词行之间的真实过渡。
    await seek(6.4)
    await check('before transition', '云从窗前走')
    await set({ reduce: false })
    await desk.locator('.desktop:not(.reduce)').waitFor()
    const marker = await shape.evaluate((s) => s.regions.length)
    await seek(6.6)
    await desk.waitForFunction(
      (selector) => document.querySelector(selector)?.textContent === '灯沿着桥开',
      main
    )
    await desk.waitForFunction(
      () =>
        !document
          .querySelector('.desk-view')
          .getAnimations({ subtree: true })
          .some((a) => a.effect.getTiming().iterations !== Infinity)
    )
    if (process.platform !== 'darwin') {
      const regions = await shape.evaluate((s, start) => s.regions.slice(start), marker)
      assert.ok(
        regions.some((r) => r.x <= a.x && r.x + r.width >= b.x + b.width),
        'cover both voices while fading'
      )
      await shape.evaluate(async (s, expected) => {
        for (let n = 0; n < 50 && s.read()?.x !== expected; n++)
          await new Promise((resolve) => setTimeout(resolve, 20))
      }, b.x)
    }
    assert.deepEqual(await check('after transition', '灯沿着桥开'), b)
    await set({ reduce: true })
    await desk.locator('.desktop.reduce').waitFor()

    // 用实际导入命令覆盖所有标称格式和旧版 LML。
    const surface = desk.locator('.desk-reading')
    const text = desk.locator(main + ' .desk-text')
    const position = () =>
      text.evaluate((t) => {
        const r = t.getBoundingClientRect()
        const box = t.parentElement.getBoundingClientRect()
        return { left: r.left - box.left, right: r.right - box.right }
      })
    const formats = [...lyricFormats, legacyLyric]
    for (const ext of formats) {
      // 长行从首秒的“山风”扩写，不能因为样本顺序变化而选中无时标的同后缀文件。
      const sample = cases.find(
        (c) =>
          c.ext === ext &&
          !c.aux &&
          !c.expected.reject &&
          typeof c.body === 'string' &&
          (ext === 'txt' || (c.expected.at === 1000 && c.expected.text === '山风' && c.body.includes('山')))
      )
      assert.ok(sample, 'Missing desktop lyric fixture for ' + ext)
      const path = join(dir.path, 'song.' + ext)
      await seek(1.2)
      writeFileSync(path, sample.body)
      await open(path)
      const first = sample.expected.text.split('\n')[0]
      assert.equal((await read()).lines.find((l) => !l.kind)?.text, first, ext)
      await check(ext, first)
      if (ext === 'txt') continue
      const prefix = '天边的晚霞映着远山'.repeat(8)
      writeFileSync(path, sample.body.replace('山', ext === 'ksc' ? '[' + prefix + ']' : prefix))
      await seek(1.005)
      await open(path)
      const row = (await read()).lines.find((l) => !l.kind)
      assert.equal(row.text, prefix + '风', ext)
      await surface.getByText(row.text, { exact: true }).first().waitFor()
      const head = await position()
      assert.ok(Math.abs(head.left) <= 1 && head.right > 0, ext + ' head ' + JSON.stringify(head))
      await seek((row.endTime ?? row.words.at(-1)?.endTime ?? 60) - 0.01)
      await desk.waitForFunction((selector) => {
        const t = document.querySelector(selector + ' .desk-text')
        return (
          t &&
          Math.abs(t.getBoundingClientRect().right - t.parentElement.getBoundingClientRect().right) <= 1
        )
      }, main)
    }
    console.log('PASS native desktop bounds for ' + formats.join(', '))

    // 读音本身可能在逐词渐变、横向遮罩或原生窗口中被裁掉。只量整行无法发现。
    const kana = join(dir.path, 'ruby.ttml')
    const note = '<span tts:ruby="container"><span tts:ruby="base">舞</span><span tts:ruby="text">まい</span></span>'
    writeFileSync(kana, '<tt><body><div>' +
      '<p begin="1s" end="5s"><span begin="1s" end="4s">' + note + '</span><span begin="4s" end="5s">う</span></p>' +
      '<p begin="5s" end="9s">' + note + 'い</p></div></body></tt>')
    const follow = { deskMode: 'next', deskTitle: true, romaji: false, reduce: false }
    await set(follow)
    await open(kana)
    await seek(3)
    await set({ furigana: true })
    const reserve = deskReserve(process.platform)
    for (const size of [16, 32, 70]) {
      await set({ deskSize: size })
      const height = deskHeight({ ...follow, deskSize: size, furigana: true })
      // 行高先于原生高度过渡完成。等客户区到位再对照形状与字形，避免跨帧混用两个坐标系。
      await desk.waitForFunction(([size, height, reserve]) => {
        const view = document.querySelector('.desk-view')
        const row = view.querySelector(':scope > .desk-lines')
        return row.querySelector('.word rt') && row.querySelector('.desk-sub rt') &&
          parseFloat(getComputedStyle(view).fontSize) === size &&
          !view.getAnimations().length && Math.abs(innerHeight - height - reserve) <= 1 &&
          document.querySelector('.desk-reading').offsetHeight === height
      }, [size, height, reserve])
      const clip = await check('假名 ' + size, '舞まいう', '舞まいい')
      if (process.platform !== 'darwin') assert.equal(clip.height, height)
      const readings = await desk.locator('.desk-view > .desk-lines rt').evaluateAll((notes) =>
        notes.map((note) => {
          const row = note.closest('.desktop-line').getBoundingClientRect()
          const word = note.closest('.word')
          const ink = note.getBoundingClientRect()
          return {
            top: ink.top - row.top,
            bottom: row.bottom - ink.bottom,
            paint: word && ink.top - word.getBoundingClientRect().top,
            lift: word && getComputedStyle(word).translate
          }
        })
      )
      const detail = size + 'px ' + JSON.stringify(readings)
      assert.equal(readings.length, 2, detail)
      assert.match(readings[0].lift, /-\d/, detail)
      assert.ok(readings[0].paint !== null && readings[0].paint >= -1, detail)
      assert.ok(readings.every((r) => r.top >= -1 && r.bottom >= 0), detail)
    }
    await seek(6)
    await desk.locator(main + ' .word[data-text] rt').waitFor()
    await check('整行扫光保留注音', '舞まいい')
    // 在关闭假名引起的高度过渡中只发出一次缩窄请求，旧动画不能在末帧恢复原宽。
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#desktop'))
      win.once('resize', () => setImmediate(() => {
        if (!win.isDestroyed()) win.setContentSize(320, win.getContentSize()[1])
      }))
    })
    await set({ furigana: false })
    const plain = deskHeight({ ...follow, deskSize: 70, furigana: false })
    await desk.waitForFunction(([height, reserve]) =>
      innerWidth <= 321 && Math.abs(innerHeight - height - reserve) <= 1 &&
      !document.querySelector('.desk-view rt') &&
      document.querySelector('.desk-reading').offsetHeight === height,
      [plain, reserve]
    )
    const clip = await check('关闭假名', '舞い')
    if (process.platform !== 'darwin') assert.equal(clip.height, plain)
    console.log('PASS desktop furigana, lifted words, next line and sweep')

    const long = '起点' + '翻过这座山'.repeat(20) + '终点'
    const file = join(dir.path, 'reading.txt')
    writeFileSync(file, long + '\n下一句')
    await set({ deskMode: 'single', lock: false, deskSize: 70, deskTitle: false, reduce: true })
    await open(file)
    await surface.getByText(long, { exact: true }).waitFor()
    const paused = await read()
    const start = await position()
    assert.ok(Math.abs(start.left) < 1 && start.right > 0)
    for (let i = 0; i < 60 && (await position()).right > 1; i++) {
      await surface.dispatchEvent('wheel', { deltaY: 100 })
      assert.equal(await text.textContent(), long)
    }
    assert.ok(Math.abs((await position()).right) <= 1)
    await surface.press('ArrowDown')
    assert.equal(await text.textContent(), '下一句')
    await surface.press('Home')
    assert.deepEqual(await position(), start)
    await surface.press('ArrowDown')
    assert.ok((await position()).left < 0)
    await surface.press('ArrowUp')
    assert.deepEqual(await position(), start)
    assert.equal((await read()).session, session)
    assert.equal((await read()).time, paused.time)
  } finally {
    await shape.evaluate((s) => {
      s.restore()
    })
    await shape.dispose()
    dir.remove()
  }
}
