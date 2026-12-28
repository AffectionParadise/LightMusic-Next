import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { checkWordStyles, probeSong, repeatedSeeks, scenarios, traceActions, wholeSong } from '../helpers/regular-playback.mjs'
import { waitForIdle, withPlaybackLoad } from '../helpers/regular-load.mjs'
import { installRoute, reserveRoute, route, verifyRoute } from '../helpers/regular-output.mjs'
import { verifyCalibration } from '../helpers/regular-calibration.mjs'
import { verifyContinuity } from '../helpers/regular-continuity.mjs'
import { verifyOverflow } from '../helpers/regular-overflow.mjs'
import { adjustRegular } from '../helpers/regular-controls.mjs'
import { writeTone } from '../helpers/library-wave.mjs'
import { regularDefaults, spaciousDefaults } from '../../src/shared/regularAppearance.ts'
import assert from 'node:assert/strict'
import { join, resolve, delimiter, basename } from 'node:path'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

// 同一份自编时间轴可单独用于本地音频。临时打开不更改原歌词，也不将测试声部计入音源原生能力。
const overlay = process.argv.includes('--overlay')
const testLyrics = overlay || process.argv.includes('--fixture')
function writeTimeline(path) {
  const rows = Array.from({ length: 40 }, (_, index) => {
    const from = index * 3
    return '<p begin="' + from + 's" end="' + (from + 3) + 's">' +
      '<span begin="' + from + 's" end="' + (from + 2.2) + 's">Window</span>' +
      '<span begin="' + (from + 2.2) + 's" end="' + (from + 3) + 's"> ' + index + '</span>' +
      '<span ttm:role="x-translation">窗口 ' + index + '</span></p>'
  })
  writeFileSync(path, '<tt><body><div>' + rows.join('') + '</div></body></tt>')
}
const calibration = process.argv.includes('--calibration')
const continuity = process.argv.includes('--continuity')
assert.ok(!continuity || process.argv.includes('--fixture') && !overlay, 'Use --fixture --continuity')
function fixture(directory) {
  const path = join(directory, '参数验证')
  writeTone(path + '.wav', 320, 120)
  writeTimeline(path + '.ttml')
  if (!continuity && !calibration) return [path + '.wav']
  const second = join(directory, '连续切换')
  writeTone(second + '.wav', 420, 120)
  writeTimeline(second + '.ttml')
  return [path + '.wav', second + '.wav']
}
const probe = process.argv.find(arg => arg.startsWith('--probe='))
const trigger = process.argv.find(arg => arg.startsWith('--trigger='))
if (trigger) {
  const threshold = Number(trigger.slice(10))
  assert.ok(probe && Number.isSafeInteger(threshold) && threshold >= 50, 'Use --probe=seconds --trigger=ms (at least 50)')
}
if (process.argv.includes('--idle')) await waitForIdle()
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-regular-live-'))
const paths = process.argv.includes('--fixture') ? fixture(profile.path)
  : process.env.LIGHTMUSIC_TEST_TRACKS?.split(delimiter).filter(Boolean) ?? []
assert.ok(paths.length, 'Set LIGHTMUSIC_TEST_TRACKS to local tracks with same-name lyrics or pass --fixture')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
if (route) env.LIGHTMUSIC_TEST_OUTPUT = '1'
delete env.ELECTRON_RUN_AS_NODE
delete env.LIGHTMUSIC_TEST_TRACKS
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }], data: {},
  prefs: { style: 'normal', output: route?.output ?? 'browser', autoCheckUpdates: false, onlineLyrics: false, crossLyrics: 'off', followSystemMotion: false,
    transition: 'normal', wordByWord: true, simulateLyrics: true, translation: true, romaji: true }
}))
const release = await reserveRoute()
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND'], env })
const w = await app.firstWindow()
w.setDefaultTimeout(14000)
const click = name => w.getByRole('button', { name, exact: true }).first().click()
const state = () => w.evaluate(() => window.light.initial())
const send = c => w.evaluate(c => window.light.send(c), c)
const set = patch => send({ type: 'settings', patch })
const seek = async time => send({ type: 'seek', time, session: (await state()).session })
const player = w.locator('.playpage .lyric-scroll')
const preview = w.locator('.fx-screen .lyric-scroll')
async function open() {
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  await w.locator('[data-edit=normal]').click()
  await w.locator('.fx-parameters iframe[data-ready]').waitFor()
  await preview.waitFor()
}
async function close() {
  await w.locator('.fx-close').click()
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
}
// IPC 返回的是异步快照。逐次等待实际结果，避免把尚在准备读音的空副行视为已加载。
async function waitForLyrics(ready) {
  const deadline = Date.now() + 14000
  do {
    const s = await state()
    if (!s.loadingLyrics && !s.preparingReadings && ready(s)) return
    await w.waitForTimeout(50)
  } while (Date.now() < deadline)
  throw Error('Timed out waiting for the selected lyrics and readings')
}
async function play(id) {
  if (route && route.output !== 'browser') await app.evaluate(() => { globalThis.activePackets = 0 })
  await send({ type: 'play', ids: [id], index: 0 })
  await waitForLyrics(s => s.playing && s.queue.find(e => e.key === s.current)?.id === id &&
    s.duration > 0 && (overlay || s.lines.length > 1))
  if (overlay) {
    const file = join(profile.path, 'overlay.ttml')
    writeTimeline(file)
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, file)
    await send({ type: 'openLyrics' })
    await waitForLyrics(s => s.lines[0]?.text.startsWith('Window'))
  }
  await w.waitForTimeout(500)
  await verifyRoute(app, w)
  const s = await state()
  assert.ok(s.playing && s.lines.length > 1 && s.duration > 0)
  const lines = s.lines
  const all = lines.flatMap(l => l.words)
  const holds = all.filter(x => x.endTime - x.startTime > 1 && x.endTime < s.duration - 3 && x.startTime > 8)
  const sustained = holds.filter(x => x.text.trim().length > 1)
  const target = (sustained.length ? sustained : holds).sort((a,b) => (b.endTime-b.startTime)-(a.endTime-a.startTime))[0]
  const anchor = target ? lines.findIndex(l => l.words.some(x => x.startTime === target.startTime)) : Math.floor(lines.length/2)
  console.log('track', JSON.stringify({ seconds: Math.round(s.duration), rows: lines.length, words: all.length,
    holds: holds.length, sustained: sustained.length, tagged: lines.filter(l => /^[男女合][:：]$/.test(l.text)).length,
    side: lines.filter(l => l.side).length, backing:lines.filter(l=>l.backing?.length).length,
    sub: lines.filter(l => l.sub).length, roman: lines.filter(l=>l.roman).length,
    index: anchor, start: lines[anchor]?.time, at:target?.startTime, end:target?.endTime, next: lines[anchor+1]?.time }))
  return { s, target, anchor }
}
async function measure(ms) {
  return w.evaluate(async ms => {
    const list = document.querySelector('.playpage .lyric-scroll')
    const other = document.querySelector('.fx-screen .lyric-scroll')
    const mark = el => {
      const line = el.querySelector('.line[aria-current=true]')
      const word = line?.querySelector('[data-voice=lead] .word[data-front]')
      return { id: line?.dataset.index, word, value: word?.style.getPropertyValue('--progress'), glyph: word?.classList.contains('sustained') }
    }
    const audio = document.querySelector('#audio-system').dataset
    const start = Number(audio.clock)
    let peak = 0
    const at = performance.now()
    let before = at, prev, switched = at, changed = at
    const times = [], jumps = [], stale = []
    let same = 0, facing = 0, moves = 0, holds = 0, real = 0, ticks = 0, rows = 0, y = 0, lastWord
    let progressDiff = 0, checks = 0, skips = 0
    const animation = new Set()
    while (performance.now() - at < ms) {
      await new Promise(requestAnimationFrame)
      const now = performance.now()
      peak = Math.max(peak, Number(audio.peak) || 0)
      const a = mark(list)
      const b = other && mark(other)
      const active = list.querySelector('.line[aria-current=true]')
      if (a.id !== prev?.id) {
        if (prev) rows++
        switched = now
        for (const row of list.children) {
          for (const a of row.getAnimations()) {
            if (!a.effect.getKeyframes().some(k => k.translate)) continue
            const { duration, delay } = a.effect.getTiming()
            animation.add(duration + '/' + delay)
          }
        }
      }
      if (active && now - switched < 1100) {
        const current = active.getBoundingClientRect().top
        if (a.id === prev?.id && Math.abs(y-current) > 0.1) {
          moves++
          jumps.push(Math.abs(y-current))
        }
        y = current
      }
      if (a.word) {
        real++
        if (a.glyph) holds++
        if (lastWord === a.word && a.value === prev.value && parseFloat(a.value) > 0 && parseFloat(a.value) < 100) skips++
        if (a.value !== prev?.value || a.word !== lastWord) {
          if (a.word === lastWord && parseFloat(prev.value) > 0 && parseFloat(prev.value) < 100) stale.push(now - changed)
          changed = now
          ticks++
        }
      }
      if (b && a.id && b.id) {
        facing++
        if (a.id === b.id) {
          same++
          if (a.word && b.word && a.word.textContent === b.word.textContent) {
            progressDiff += Math.abs(parseFloat(a.value) - parseFloat(b.value))
            checks++
          }
        }
      }
      if (prev) times.push(now - before)
      prev = a
      lastWord = a.word
      before = now
    }
    const p = (list, ratio) => Math.round((list.sort((a,b) => a - b)[Math.floor(list.length * ratio)] ?? 0) * 10) / 10
    const advance = Math.round((Number(audio.clock) - start) * 100) / 100
    return { advance, signal: peak > 0, animation: [...animation], checks, samples: times.length, ticks, real, holds, rows, moves, skips,
      p95: p(times,.95), p99: p(times,.99), worst: p(times,.9999), gap: p(stale,.9999),
      jump: p(jumps,.9999), overlap: facing ? Math.round(same/facing*1000)/10 : null,
      drift: checks ? Math.round(progressDiff/checks*100)/100 : null }
  }, ms)
}

// 只采集呈现和计时元数据，日志不得记录文字或路径。
const appearance = list => list.evaluate(el => {
  const root = el.closest('.words')
  const css = getComputedStyle(el)
  const style = root.style
  return {
    flags: ['spacious', 'compact', 'centered'].map(key => root.hasAttribute('data-' + key)),
    sung: css.getPropertyValue('--sung'), align: css.textAlign, size: css.getPropertyValue('--size'),
    fields: Object.fromEntries([...style].filter(k => k.startsWith('--lr-')).map(k => [k, style.getPropertyValue(k)]))
  }
})
async function inspect({ id, target, start, next }) {
  await play(id)
  await seek(start)
  await open()
  const panel = w.frameLocator('.fx-parameters iframe[data-ready]')
  const row = key => panel.locator('.st-row:has([data-regular="' + key + '"])')
  const change = async (key, value) => {
    await row(key).locator('.exact-readout').click()
    const field = row(key).locator('.exact-editor input')
    await field.fill(String(value))
    await field.press('Enter')
    await field.waitFor({ state: 'detached' })
  }
  const front = list => list.evaluate(el => [
    el.querySelector('[aria-current]')?.dataset.index,
    el.querySelector('.line.now .word[data-front]')?.style.getPropertyValue('--progress')
  ])
  await w.getByText('跟随播放', { exact: true }).first().waitFor()
  await click('暂停预览')
  await w.waitForTimeout(100)
  const frozen = await front(preview)
  await seek(start + 8)
  await w.waitForTimeout(400)
  assert.deepEqual(await front(preview), frozen)
  assert.notDeepEqual(await front(player), frozen)
  await click('继续预览')
  await w.waitForTimeout(200)
  assert.equal((await measure(560)).overlap, 100)
  console.log('PASS independent pause, seek and rejoin')
  await row('lyricAlign').getByText('靠右', { exact: true }).click()
  await change('fontSize', 36)
  await change('follow', 1)
  for (const key of ['lyricReadingFirst', 'lyricHideOriginal']) {
    await row(key).getByRole('switch').click()
    assert.ok(await row(key).getByRole('switch').isChecked())
  }
  await seek(target.startTime)
  await preview.locator('.line.now [data-voice=lead] > div[data-track=sub]').first().waitFor()
  // 先验证回退，再恢复原版观察长音。
  await row('lyricHideOriginal').getByRole('switch').click()
  const expected = await adjustRegular(w, panel)
  await seek(target.startTime)
  await preview.locator('.line.now .lyric-glyph').first().waitFor()
  const draft = await appearance(preview)
  assert.deepEqual(draft.flags, [true, true, true])
  assert.equal(draft.align, 'right')
  assert.equal(draft.size, '36px')
  assert.equal(draft.fields['--lr-weight'], '750')
  assert.equal(draft.fields['--lr-secondary'], '0.6em')
  assert.equal(draft.fields['--lr-anchor'], '47%')
  assert.deepEqual((await state()).prefs.regularLook, regularDefaults)
  await click('保存')
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  const prefs = (await state()).prefs
  assert.deepEqual(prefs.regularLook, expected)
  assert.ok(prefs.lyricReadingFirst && !prefs.lyricHideOriginal && prefs.follow === 1)
  assert.deepEqual(await appearance(player), draft)
  await seek(target.startTime + 0.15)
  await w.waitForTimeout(350)
  const painted = await player.evaluate(el => {
    const line = el.querySelector('.line.now')
    const glyphs = [...line.querySelectorAll('.lyric-glyph')]
    const main = getComputedStyle(line.querySelector('[data-track=text]'))
    const sub = getComputedStyle(line.querySelector('[data-track=sub]'))
    return {
      main: parseFloat(main.fontSize), weight: +main.fontWeight, sub: parseFloat(sub.fontSize),
      gap: parseFloat(sub.marginTop), leading: parseFloat(main.lineHeight), spacing: parseFloat(main.letterSpacing),
      lift: glyphs.some(g => parseFloat(g.style.translate.split(' ')[1]) < 0),
      scale: glyphs.some(g => +g.style.scale > 1),
      halo: glyphs.some(g => +g.style.getPropertyValue('--glow') > 0)
    }
  })
  console.log('painted', JSON.stringify(painted))
  const near = (x,y) => assert.ok(Math.abs(x-y) < 0.02, x + ' != ' + y)
  near(painted.sub, painted.main * expected.secondary / 100)
  near(painted.gap, painted.sub * expected.secondaryGap / 100)
  near(painted.leading, painted.main * expected.leading / 100)
  near(painted.spacing, painted.main * expected.tracking / 1000)
  assert.equal(painted.weight, expected.weight)
  assert.ok(painted.lift && painted.halo && painted.scale)
  const depth = await player.evaluate(el => {
    const row = el.querySelector('[aria-current]')
    const far = getComputedStyle(el.querySelector('.line[data-distance="4"]:not([data-wait]) [data-voice=lead]'))
    const matrix = new DOMMatrix(far.transform)
    const css = getComputedStyle(el)
    return {
      opacity: Number(far.opacity), blur: parseFloat(far.filter.slice(5)) / parseFloat(far.fontSize),
      scale: matrix.a, shift: matrix.f / parseFloat(far.fontSize),
      duration: parseFloat(far.transitionDuration.split(',').at(-1)) * 1000,
      anchor: (row.offsetTop + row.offsetHeight / 2 - el.scrollTop) / el.clientHeight,
      column: el.clientWidth / el.parentElement.clientWidth,
      padding: parseFloat(getComputedStyle(row).paddingTop), height: el.clientHeight,
      mask: css.maskImage, feather: css.getPropertyValue('--feather'), contrast: css.getPropertyValue('--unsung')
    }
  })
  console.log('layout', JSON.stringify(depth))
  near(depth.opacity, 0.28 * expected.opacity / 100)
  near(depth.blur, 0.105 * expected.blur / 100)
  near(depth.scale, expected.scale / 100)
  near(depth.shift, expected.shift / 1000)
  near(depth.duration, expected.focus)
  near(depth.column, expected.column / 100)
  near(depth.anchor, expected.anchor / 100)
  near(depth.padding, Math.max(0.38 * painted.main, Math.min(0.76 * painted.main, 0.031 * depth.height)) * expected.spacing / 100)
  assert.ok(depth.mask.includes(expected.fadeTop + '%') && depth.mask.includes(100 - expected.fadeBottom + '%'))
  assert.equal(depth.feather, expected.feather / 100 + 'em')
  assert.ok(depth.contrast.includes(expected.contrast + '%'))
  // 在两个阈值下比较同一原词。禁用动作幅度后仍应保留按时间推进的扫色。
  await set({ regularLook: { ...expected, sustain: 3000, soft: false, lift: 0, halo: 0, magnify: 0 } })
  await seek(target.startTime + 0.2)
  await w.waitForTimeout(350)
  const quiet = await player.locator('.line.now [data-voice=lead] .word[data-front]').first().evaluate(el => ({
    split: el.classList.contains('sustained'), progress: parseFloat(el.style.getPropertyValue('--progress')),
    lift: parseFloat(el.style.translate.split(' ')[1]) || 0,
    scale: Number(el.style.scale || 1), glow: Number(el.style.getPropertyValue('--glow'))
  }))
  assert.ok(!quiet.split && quiet.progress > 0 && quiet.progress < 100)
  assert.ok(!quiet.lift && !quiet.glow && quiet.scale === 1)
  await set({ regularLook: expected })
  await seek(next - 1)
  await w.waitForTimeout(300)
  const wave = await measure(2000)
  console.log('transition', JSON.stringify(wave))
  assert.ok(wave.moves > 4 && wave.animation.includes(expected.duration + '/' + expected.stagger))
  await player.press('PageDown')
  const follow = w.locator('.playpage .words .follow')
  await follow.waitFor()
  await w.waitForTimeout(250)
  const button = await follow.boundingBox()
  const list = await player.boundingBox()
  assert.ok(Math.abs(button.x + button.width / 2 - list.x - list.width / 2) < 1)
  await follow.waitFor({ state: 'hidden', timeout: 2500 })
  console.log('PASS real playback, saved presentation, long notes, animation and timed return')
  await supplemental(expected)
}

// 另编定时样本覆盖本地库缺少的标签。openLyrics 仅对本次会话有效，不覆盖同名歌词文件。
async function load(name, body) {
  const file = join(profile.path, name + '.ttml')
  writeFileSync(file, '<tt xmlns:ttm="http://www.w3.org/ns/ttml#metadata"><body><div>' + body + '</div></body></tt>')
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, file)
  const before = (await state()).lyricRevision
  await send({ type: 'openLyrics' })
  await waitForLyrics(s => s.lyricRevision !== before && s.lines.length > 0)
}
async function supplemental(expected) {
  const cue = (from, to, value, roman = '') =>
    '<p begin="' + from + 's" end="' + to + 's"><span begin="' + from + 's" end="' + to + 's">' +
    value + '</span>' + (roman ? '<span ttm:role="x-roman">' + roman + '</span>' : '') + '</p>'
  await load('labels', cue(1, 2, '开始') + cue(2.99, 3, '男：') + cue(3, 5.99, '甲') +
    cue(5.99, 6, '女：') + cue(6, 9, '乙') + cue(9, 11, '丙', 'bing') +
    cue(11, 13, '丁') + cue(13, 15, '结束') + cue(29, 30, '尾'))
  await seek(5)
  await player.locator('[data-singer=male].now').waitFor()
  await player.locator('[data-singer=female].now').waitFor()
  const duet = await player.evaluate(el => {
    const row = el.querySelector('[data-singer=female].now')
    const css = getComputedStyle(row)
    return {
      spacing: parseFloat(css.paddingTop) / parseFloat(css.fontSize),
      anchor: (row.offsetTop + row.offsetHeight / 2 - el.scrollTop) / el.clientHeight,
      wait: getComputedStyle(el).getPropertyValue('--duet-hold'),
      wave: row.getAnimations().map(a => a.effect.getTiming()).map(t => [t.duration, t.delay])
    }
  })
  console.log('supplemental', JSON.stringify(duet))
  assert.ok(Math.abs(duet.spacing * 100 - expected.duetSpacing) < 0.1)
  assert.ok(Math.abs(duet.anchor * 100 - expected.duetAnchor) < 1)
  assert.equal(duet.wait, expected.hold + 'ms')
  assert.ok(duet.wave.some(([duration, delay]) => duration === expected.duetDuration && delay === expected.hold))
  await seek(9.1)
  await player.locator('.line.now [data-voice=lead] > div[data-track=roman]').waitFor()
  const height = await player.locator('.line[data-wait]:not(.now)').last().evaluate(el =>
    el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).fontSize))
  assert.ok(Math.abs(height - 1.52) < 0.01)
  console.log('PASS supplemental duet tags, spacing, anchor, delay, compact interlude and romanization')
  if (!testLyrics) return
  // 首尾的可滚动距离应同时容纳对唱和普通行的定位，尤其是两种位置相差较大时。
  await load('edges', cue(0.99, 1, '男：') + cue(1, 4.99, '东') + cue(4.99, 5, '女：') +
    cue(5, 9, '西') + cue(9, 13, '南') + cue(13, 17, '北') + cue(17, 25, '末'))
  await set({ offset: 0, speed: 1 })
  for (const [time, anchor, duetAnchor] of [[1.15, 20, 69], [18, 70, 27]]) {
    await set({ regularLook: { ...spaciousDefaults, anchor, duetAnchor } })
    await open()
    await seek(time)
    await w.waitForFunction(goal => ['.playpage', '.fx-screen'].every(root => {
      const list = document.querySelector(root + ' .lyric-scroll')
      const row = list?.querySelector('.line[aria-current][data-singer]')
      if (!row) return false
      const position = (row.offsetTop + row.offsetHeight / 2 - list.scrollTop) / list.clientHeight
      return Math.abs(position * 100 - goal) < 1
    }), duetAnchor, { timeout: 2600 })
    await close()
  }
  await load('untimed', '<p>日光<span role="x-translation">Day</span></p><p>树影</p>')
  await player.locator('.line').filter({ hasText: '日光' }).first().waitFor()
  await open()
  await w.locator('.fx-screen .untimed').waitFor()
  assert.deepEqual(await preview.locator('.line').allTextContents(), await player.locator('.line').allTextContents())
  assert.ok(await w.locator('.fx-play').isDisabled())
  await close()
  console.log('PASS first and last duet positions, untimed preview')
}

// 同一帧读取两处实际排版，防止对话框通用样式覆盖歌词副行。
async function compareTypography() {
  const [playing, previewing] = await w.evaluate(() => ['.playpage', '.fx-screen'].map(root => {
    const list = document.querySelector(root + ' .lyric-scroll')
    const line = list.querySelector('.line[aria-current]')
    const text = getComputedStyle(line.querySelector('[data-track=text]'))
    const sub = getComputedStyle(line.querySelector('[data-track=sub]'))
    return [line.dataset.index, getComputedStyle(list).paddingLeft, text.fontFamily, text.fontSize, text.fontWeight,
      text.letterSpacing, text.lineHeight, text.color, sub.fontSize, sub.color, sub.lineHeight, sub.marginTop]
  }))
  assert.deepEqual(previewing, playing)
}
async function sampleTracks(ids) {
  let example
  for (const [i,id] of ids.entries()) {
    const { s, target, anchor } = await play(id)
    const start = Math.max(0, (target?.startTime ?? s.lines[anchor].time) - 1.5)
    await set({ speed: 1, offset: 0 })
    await seek(start)
    await player.locator('.line.now').first().waitFor()
    await w.waitForTimeout(300)
    // 检查器需要可见译文和随后的过渡，选取介于两个阈值之间的音符。
    for (const [index, line] of s.lines.entries()) {
      const next = s.lines[index + 1]?.time
      if (!line.sub || line.side || !next || next > s.duration - 4) continue
      for (const word of line.words) {
        const length = word.endTime - word.startTime
        if (length < 1.4 || length >= 3 || word.startTime < 8 || !/^[\p{L}\p{M}]{2,20}\s*$/u.test(word.text)) continue
        if (!example || example.length < length)
          example = { id, target: word, start: word.startTime - 1.5, next, length }
      }
    }
    if (process.argv.includes('--controls')) continue
    const first = await measure(4450)
    console.log('player', i, JSON.stringify(first))
    await set({ speed: 1.25, offset: 0.6 })
    await seek(Math.max(0,start-2.5))
    await w.waitForTimeout(300)
    await open()
    await w.waitForTimeout(220)
    const second = await measure(3600)
    console.log('both', i, JSON.stringify(second))
    assert.ok(first.advance > 3.5 && second.advance > 3.5, 'audio clock did not advance')
    assert.ok(first.signal || second.signal, 'no decoded audio signal')
    assert.ok(first.ticks > 10, 'missing word progression')
    if (testLyrics) await compareTypography()
    assert.ok(second.overlap >= 99 && second.checks > 0 && second.drift < 1, 'clock mismatch')
    assert.ok((await state()).playing)
    await close()
    await set({ speed: 1, offset: 0 })
  }
  if (!process.argv.includes('--timing')) {
    assert.ok(example, 'Include a translated, word-timed track with a sustained multi-letter lead')
    await inspect(example)
  }
}

try {
  await w.locator('main').waitFor()
  await installRoute(app, w)
  await w.keyboard.press('Escape')
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths })
  }, paths)
  await click('添加歌曲文件')
  await w.locator('[data-track]').first().waitFor()
  const local = Object.values((await state()).tracks).filter(t => !t.source)
  assert.equal(local.length, paths.length)
  const ids = paths.map(file => local.find(t => t.filename === basename(file) || t.id === file)?.id)
  console.log('resolved',ids.map(Boolean))
  await send({ type: 'play', ids: [local[0].id], index: 0 })
  await w.waitForTimeout(500)
  await click('打开播放页')
  assert.ok(ids.every(Boolean))
  const runner = { ids, w, app, state, play, send, seek, open, measure, click }
  if (process.argv.includes('--wide')) {
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main')).setContentSize(1920, 1080)
    })
  }
  const whole = process.argv.includes('--whole')
  const jumps = process.argv.includes('--jumps')
  if (calibration) {
    assert.ok(process.argv.includes('--fixture') && !overlay, 'Use --fixture --calibration')
    await verifyCalibration({ ...runner, close, waitForLyrics })
  } else if (continuity) {
    await verifyContinuity({ ...runner, waitForLyrics, close, load })
  } else if (process.argv.includes('--extremes')) {
    await play(ids[0])
    await verifyOverflow({ w, app, set, load, open, close, seek, preview, player })
  } else if (probe) await withPlaybackLoad(() => probeSong(runner, Number(probe.slice(8))))
  else if (whole || jumps) {
    await withPlaybackLoad(async () => {
      if (whole) await wholeSong(runner)
      if (whole && jumps && !process.argv.includes('--solo')) await close()
      if (jumps) await repeatedSeeks(runner)
    })
    if (jumps && process.argv.includes('--trace')) await checkWordStyles(w)
  } else if (process.argv.includes('--actions')) {
    await withPlaybackLoad(() => process.argv.includes('--trace') ? traceActions(runner) : scenarios(runner))
  } else await sampleTracks(ids)
} finally {
  await app.close()
  release()
  profile.remove()
}
