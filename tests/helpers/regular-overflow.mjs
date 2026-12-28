import assert from 'node:assert/strict'
import { regularDefaults, spaciousDefaults } from '../../src/shared/regularAppearance.ts'

// 不依赖个人曲库的内容。在同一媒体时钟上制造跨数屏的主唱、先入后出的和声及两段重叠对唱。
const word = (a, b, value) => '<span begin="' + a + 's" end="' + b + 's">' + value + '</span>'
const role = (name, value) => '<span ttm:role="x-' + name + '">' + value + '</span>'
const long = '视口宽度逐步减小以后继续观察标注的位置与文字的换行情况'
const body = '<p begin="1s" end="5s">起点</p>' +
  '<p begin="5s" end="12s">' + word(5, 12, long) +
  role('roman', word(5, 12, 'shi kou kuan du zhu bu jian xiao yi hou ji xu guan cha')) +
  role('translation', '第一段译文' + long + '第二段译文' + long) + '</p>' +
  '<p begin="12s" end="27s">' + word(16, 20, '主声') + role('translation', '标注说明') +
  role('roman', 'zhu sheng') + role('bg', word(12, 27, long)) + '</p>' +
  '<p ttm:agent="A" begin="27s" end="35s">' + word(27, 35, '左侧语句') + role('translation', long) + '</p>' +
  '<p ttm:agent="B" begin="30s" end="38s">' + word(30, 38, long) + role('roman', 'du li sheng bu') + '</p>' +
  '<p begin="38s" end="44s">末尾</p>'

// 无逐字信息的长译文以首个字为准，不能把整个数屏高的 div 当作正在唱的字。
function geometry(el) {
  const box = el.getBoundingClientRect()
  const voices = [...el.querySelectorAll('.line.now .line-body.singing')].map(voice => {
    const front = voice.querySelector('.word[data-front]')
    const track = front ?? voice.querySelector('[data-track]')
    const range = document.createRange()
    range.selectNodeContents(track)
    const rect = front?.getBoundingClientRect() ?? range.getClientRects()[0]
    // 面板完全遮住播放页时，背后的列表主动停止绘制，保留排版和时钟。
    const covered = el.hasAttribute('data-covered') && el.closest('.playpage')
    return {
      kind: voice.dataset.voice, shown: !!covered || getComputedStyle(track).visibility === 'visible',
      top: rect.top - box.top, bottom: rect.bottom - box.top,
      left: rect.left - box.left, right: rect.right - box.left
    }
  })
  return { voices, row: el.querySelector('[aria-current]')?.dataset.index,
    stack: el.hasAttribute('data-vocal-stack'), height: box.height, width: box.width,
    overflow: el.scrollWidth - el.clientWidth }
}
function check(info, kinds, context) {
  const msg = context + ' ' + JSON.stringify(info)
  assert.ok(info.row && info.overflow <= 1, msg)
  assert.deepEqual(info.voices.map(v => v.kind), kinds, msg)
  for (const [i, v] of info.voices.entries()) {
    assert.ok(v.shown && v.top >= -2 && v.bottom <= info.height + 2, msg)
    assert.ok(v.left >= -2 && v.right <= info.width + 2, msg)
    if (i) assert.ok(info.voices[i - 1].bottom <= v.top + 1, msg)
  }
}

export async function verifyOverflow({ w, app, set, load, open, close, seek, preview, player }) {
  await load('overlap', body)
  const tight = { ...regularDefaults, tracking: 120, leading: 115, spacing: 40, column: 60,
    secondaryGap: 120, anchor: 72, duetAnchor: 20 }
  const loose = { ...spaciousDefaults, tracking: -40, leading: 200, spacing: 220, column: 100,
    secondaryGap: 0, anchor: 20, duetAnchor: 72 }
  for (const [width, height, zoom, look, light, hide] of [
    [1366, 768, 1, tight, false, false], [760, 560, 2, tight, false, false],
    [760, 560, 2, loose, true, true], [1920, 1080, 1.5, loose, true, false]
  ]) {
    await app.evaluate(({ BrowserWindow }, [x, y, z]) => {
      const win = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main'))
      win.setContentSize(x, y)
      win.webContents.setZoomFactor(z)
    }, [width, height, zoom])
    await set({ fontSize: 52, appearanceMode: light ? 'light' : 'dark', theme: light ? 'day' : 'default',
      lyricAlign: light ? 'right' : 'left', lyricReadingFirst: light, lyricHideOriginal: hide,
      regularLook: { ...look, secondary: 100, shift: 150, lift: 180, halo: 180, magnify: 180,
        fadeTop: 40, fadeBottom: 40, duet: true, duration: 0, duetDuration: 0 } })
    await w.waitForTimeout(250)
    await open()
    await w.mouse.move(2, 2)
    for (const [time, kinds] of [[8, ['lead']], [13, ['backing']], [17, ['lead', 'backing']],
      [23, ['backing']], [31, ['lead', 'lead']], [36, ['lead']]]) {
      await seek(time)
      await w.waitForTimeout(410)
      const key = [width, zoom, light, time].join('/')
      const pair = await Promise.all([preview.evaluate(geometry), player.evaluate(geometry)])
      for (const info of pair) check(info, kinds, key)
      assert.equal(pair[0].row, pair[1].row, key)
      if (time === 23 && zoom === 2 && !light) {
        // 主唱退出后，和声仍在换行。不能在上下边缘露出相邻行的半个字。
        const rows = await preview.locator('.singing .word').evaluateAll(words =>
          new Set(words.filter(word => getComputedStyle(word).visibility === 'visible')
            .map(word => word.offsetTop)).size)
        assert.equal(rows, 1, key)
      }
      if (time !== 17 || zoom !== 2) continue
      assert.ok(pair[0].stack)
      await preview.press('PageDown')
      await w.locator('.fx-screen .lyric-scroll.reading').waitFor()
      assert.ok(await preview.evaluate(el => [...el.querySelectorAll('.singing')].every(voice =>
        getComputedStyle(voice).clipPath === 'none' && [...voice.querySelectorAll('[data-track], .word')]
          .every(node => getComputedStyle(node).visibility === 'visible'))))
      await preview.press('Home')
      await w.locator('.fx-screen .lyric-scroll:not(.reading)').waitFor()
      check(await preview.evaluate(geometry), kinds, key + '/return')
      await preview.press('End')
      await w.locator('.fx-screen .lyric-scroll.reading').waitFor()
      assert.ok(await preview.evaluate(el =>
        document.activeElement === [...el.querySelectorAll('.line:not([data-wait]) > .line-body')].at(-1)),
      'The first End press should reach the last line, even if it was hidden during overlap')
      await w.keyboard.press('Home')
      await w.locator('.fx-screen .lyric-scroll:not(.reading)').waitFor()
      check(await preview.evaluate(geometry), kinds, key + '/end')
    }
    await close()
    await w.locator('.playpage .lyric-scroll:not([data-covered])').waitFor()
    check(await player.evaluate(geometry), ['lead'], 'closed')
    console.log('PASS long lines, translation, reading, overlapping leads and backing', width, zoom, light)
  }
}
