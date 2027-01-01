import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { checkLyricSweep } from './lyric-viewport.mjs'

// 历史原生 PTS，不含歌词或音频，不依赖特定客户端构建。
const samples = readFileSync('docs/reports/data/lyrics-native-frames.csv', 'utf8')
  .trim().split(/\r?\n/).slice(1).map(line => line.split(','))
const trace = (section, values) => {
  if (process.env.LIGHTMUSIC_SHOTS)
    writeFileSync(join(process.env.LIGHTMUSIC_SHOTS, 'motion-' + section + '.json'), JSON.stringify(values))
}

export async function measureWave(w, list, section, send) {
  const origin = section === 'advance' ? 5939 : 4202
  const pts = samples.filter(row => row[0] === section)
    .map(row => ({ ms: +row[1] - origin, reference: +row[12] }))
  // 启动播放前安排测量。命中目标行时一次读完位移和短过渡，防止跨进程往返耗尽焦点过渡。
  const sampling = w.waitForFunction(({ el, times, section }) => {
    const active = el.querySelector('.line[aria-current=true]')
    if (section === 'advance') {
      if (!el.querySelector('.line.now')?.textContent.includes('我在这里等')) return false
    } else if (!active?.querySelector('[data-agent="B"]') || el.querySelectorAll('.line.now').length !== 1 ||
        active.querySelector('[data-voice=lead]')?.dataset.agent !== 'B') return false
    const timing = [...el.children].flatMap((row) =>
      row
        .getAnimations()
        .filter((a) => a.effect.getTiming().duration === 820)
        .map((a) => {
          const timing = a.effect.getTiming()
          const keys = a.effect.getKeyframes()
          const stops = timing.easing.slice('linear('.length, -1).split(',').map(s => 1 - parseFloat(s))
          return [timing.delay, keys.map(key => key.translate), stops]
        })
    )
    const wave = active.getAnimations().find(a => a.effect.getTiming().duration === 820)
    if (!wave) throw Error('Expected a live lyric wave')
    const transitions = active.querySelector('.line-body').getAnimations()
      .filter(a => ['opacity', 'filter'].includes(a.transitionProperty))
    const tracks = [wave, ...transitions]
    const previous = tracks.map(a => a.currentTime)
    for (const track of tracks) track.pause()
    function position(t) {
      // 第二位歌手在滚动交接前开始聚焦。
      tracks.forEach((track, i) => {
        track.currentTime = Math.max(0, t + previous[i] - previous[0])
      })
      return active.getBoundingClientRect().top
    }
    const start = position(0)
    const end = position(1100)
    // 在完成回调运行之前取样，防止结束填充失效让行位置退回起点。
    if (start === end) throw Error('Lyric wave returned to its origin before cleanup: ' + start)
    const body = active.querySelector('.line-body')
    const data = times.map(({ ms, reference }) => {
      const displacement = (position(ms) - end) / (start - end)
      const css = getComputedStyle(body)
      const blur = parseFloat(css.filter.slice(5)) || 0
      return { ms, reference, displacement, blur, opacity: Number(css.opacity) }
    })
    tracks.forEach((a, i) => {
      a.currentTime = previous[i]
      a.play()
    })
    return { data, timing }
  }, { el: await list.elementHandle(), times: pts, section })
  const [handle] = await Promise.all([sampling, send({ type: 'toggle' })])
  const { data: frames, timing } = await handle.jsonValue()
  await handle.dispose()
  trace(section, frames)
  const errors = frames.map(f => Math.abs(f.displacement - f.reference)).sort((a,b) => a - b)
  const mean = errors.reduce((s,v) => s + v, 0) / errors.length
  console.log('MOTION', section, { count: errors.length, mean, max: errors.at(-1),
    blur: [frames[0].blur, frames.at(-1).blur] })
  assert.equal(frames.length, section === 'advance' ? 54 : 48)
  assert(frames.every(f => Number.isFinite(f.displacement)))
  assert(mean < 0.003 && errors.at(-1) < 0.008)
  if (section === 'advance') {
    assert(frames[0].blur > 0 && frames.at(-1).blur === 0)
    assert(frames.every((f,i) => !i || (f.blur <= frames[i-1].blur && f.opacity >= frames[i-1].opacity)))
  } else assert(frames.every(f => f.blur === 0 && f.opacity === 1))
  return timing
}

export async function testMotionFrames({ w, app, list, seek, settle, send, snap, resize }) {
  await seek(11.5)
  await settle()
  await measureWave(w, list, 'handoff', send)
  await send({ type: 'toggle' })
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
  }, resolve('tests/fixtures/lyric-motion.ttml'))
  await send({ type: 'openLyrics' })
  await list.getByText('A shadow on the slope').waitFor()
  // 历史录制为竖屏，在两种布局下验证同一句。
  const initial = await resize([740, 550])
  await seek(1.1)
  await settle()
  assert(await list.evaluate(el => el.closest('.playpage').classList.contains('stack')))
  await list.evaluate(el => {
    const word = [...el.querySelectorAll('.sustained')].find(n => n.textContent === 'cloud')
    const glyphs = [...word.querySelectorAll('.lyric-glyph')]
    const size = parseFloat(getComputedStyle(word).fontSize)
    window.motionFrames = []
    function sample() {
      if (!word.isConnected) return
      const phase = parseFloat(word.style.getPropertyValue('--progress')) / 100
      const clock = Number(document.querySelector('#audio-system').dataset.clock)
      if (clock >= 5.1) return
      const frame = { phase, clock, glyphs: glyphs.map(g => {
        const s = getComputedStyle(g)
        return {
          y: -(parseFloat(s.translate.split(' ')[1]) || 0) / size,
          glow: Number(s.getPropertyValue('--glow')),
          edge: parseFloat(s.getPropertyValue('--progress'))
        }
      }) }
      window.motionFrames.push(frame)
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await send({ type: 'toggle' })
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) >= 5.12)
  await send({ type: 'toggle' })
  const frames = await w.evaluate(() => window.motionFrames)
  trace('sustain', frames)
  const peak = Array.from({ length: 5 }, (_,i) =>
    frames.reduce((best,f) => f.glyphs[i].y > best.glyphs[i].y ? f : best).phase)
  const retreat = frames.filter((f,i) => i && f.phase < frames[i-1].phase).length
  console.log('MOTION live word', { count: frames.length, peak, retreat })
  assert(frames.length > 10 && peak.every((p,i) => !i || p > peak[i-1]))
  assert.equal(retreat, 0)
  assert(peak.every((p, i) => Math.abs(p - (0.6 + 0.07 * i)) < 0.04))
  assert(frames.every(f => f.glyphs.filter(g => g.edge > 0 && g.edge < 100).length <= 1))
  assert(frames.at(-1).glyphs.every(g => !g.glow))
  await seek(3.793)
  await snap('motion-crest')
  await seek(9.5)
  const focus = await list.evaluate(el => {
    const s = getComputedStyle(el.querySelector('.singing'))
    return [s.filter, s.opacity]
  })
  console.log('MOTION seek focus', focus)
  assert.deepEqual(focus, ['none', '1'])
  await resize([1440, 880])
  await seek(3.1)
  await settle()
  assert(await list.evaluate(el => !el.closest('.playpage').classList.contains('stack')))
  const glyphs = list.locator('.sustained').filter({ hasText: 'cloud' }).locator('.lyric-glyph')
  const lifts = () => glyphs.evaluateAll(nodes => nodes.map(node => {
    const css = getComputedStyle(node)
    return -(parseFloat(css.translate.split(' ')[1]) || 0) / parseFloat(css.fontSize)
  }))
  const mid = await lifts()
  assert.equal(mid.length, 5)
  await checkLyricSweep(glyphs.last())
  assert.deepEqual(mid.map(y => Math.round(y * 1000)), [139, 128, 102, 68, 34])
  await seek(5.1)
  assert((await lifts()).every(y => Math.abs(y - 0.066) < 0.001))
  await seek(3.1)
  assert.deepEqual(await lifts(), mid)
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await w.waitForSelector('.lyric-scroll.low-motion')
  assert((await lifts()).every(y => !y))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await seek(5.4)
  await settle()
  // 命中换行的同一帧就读取短过渡。若再往返一次调试通道，模糊和透明度可能已先于位移结束。
  const sample = w.waitForFunction(el => {
    const row = el.querySelector('.line.now')
    if (!row?.textContent.includes('A shadow')) return false
    const waves = [row.previousElementSibling, row, row.nextElementSibling].map(node =>
      node.getAnimations().find(a => a.effect.getTiming().duration === 820 &&
        a.effect.getKeyframes().some(key => key.translate)))
    const body = row.querySelector('.line-body')
    const tracks = [waves[1], ...body.getAnimations()]
    const phases = tracks.map(a => [a.transitionProperty ?? 'translate', a.currentTime, a.effect.getTiming().duration])
    const data = [0, 160, 480, 900].map(ms => {
      for (const track of tracks) {
        track.pause()
        track.currentTime = ms
      }
      const css = getComputedStyle(body)
      return [row.getBoundingClientRect().top, parseFloat(css.filter.slice(5)) || 0, +css.opacity]
    })
    for (const track of tracks) track.play()
    return { data, phases, timing: waves.map(a => [a.effect.getTiming().delay, a.effect.getTiming().duration]) }
  }, await list.elementHandle())
  const [handle] = await Promise.all([sample, send({ type: 'toggle' })])
  const landscape = await handle.jsonValue()
  await handle.dispose()
  await send({ type: 'toggle' })
  trace('landscape', landscape)
  assert.deepEqual(landscape.timing, [[0, 820], [48, 820], [96, 820]])
  const [start, during, focused, end] = landscape.data
  assert(start[0] > during[0] && during[0] > focused[0] && focused[0] > end[0])
  assert(start[1] > during[1] && during[1] > focused[1] && !focused[1])
  assert(start[2] < during[2] && focused[2] === 1)
  assert(Math.abs((during[0] - end[0]) / (start[0] - end[0]) - 0.63) < 0.01)
  await seek(3.1)
  assert.equal(await list.evaluate(el => el.querySelector('.now').getAnimations().length), 0)
  await testLyricRest({ app, list, seek, send, settle })
  await testSingerTag({ w, list, seek, settle, send })
  await testDuetRows({ w, app, list, seek, settle, send, resize })
  await resize(initial)
  console.log('PASS two-column lyric rise, replay, reduced motion and staggered spring')
}

async function testLyricRest({ app, list, seek, send, settle }) {
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
  }, resolve('tests/fixtures/lyric-rest.lml'))
  await send({ type: 'settings', patch: { simulateLyrics: false } })
  await send({ type: 'openLyrics' })
  await list.getByText('山谷渐渐安静').waitFor()
  const read = async time => {
    await seek(time)
    return list.locator('.line.now .word').evaluateAll(words => words.map(word => {
      const s = getComputedStyle(word)
      return {
        front: word.hasAttribute('data-front'),
        progress: parseFloat(word.style.getPropertyValue('--progress')),
        rise: Math.abs(parseFloat(s.translate.split(' ')[1]) || 0) / parseFloat(s.fontSize),
        scale: Number(s.scale) || 1,
        blur: s.filter
      }
    }))
  }
  await seek(0.88)
  await settle()
  const start = await read(0.88)
  assert.equal(start.length, 3)
  assert(Math.abs(start[0].progress - 50) < 0.01)
  assert.equal(start[1].rise, 0)
  assert.equal(start[1].blur, 'none')
  const rest = await read(1.9)
  assert.deepEqual(rest.map(x => x.front), [true, false, false])
  assert.deepEqual(rest.map(x => x.progress), [100, 0, 0])
  const next = await read(2.35)
  assert(next[1].front && next[0].blur === 'none')
  const early = (await read(2.71))[2]
  const middle = (await read(3.26))[2]
  const held = (await read(4.25))[2]
  assert.deepEqual([early, middle, held].map(word => Math.round(word.rise * 1000)), [81, 106, 132])
  assert(Math.abs(held.scale - 1.052) < 0.001)
  assert.deepEqual(await read(1.9), rest)
  console.log('PASS timed Chinese rest, focus, gradual single-glyph lift and backward seek')
}

async function testSingerTag({ w, list, seek, settle, send }) {
  const read = async (time, first = false) => {
    await seek(time)
    // 仅等第一次从远处定位到署名。随后往返乐句必须保持同一个滚动位置。
    if (first) await settle()
    return list.evaluate(el => {
      const row = el.querySelector('.line[aria-current=true]')
      return {
        index: Number(row.dataset.index),
        scroll: el.scrollTop,
        progress: parseFloat(row.querySelector('.word').style.getPropertyValue('--progress'))
      }
    })
  }
  const tag = await read(7.96, true)
  const phrase = await read(8.15)
  assert.equal(tag.index, 2)
  assert.equal(phrase.index, 3)
  assert.equal(tag.scroll, phrase.scroll)
  assert(Math.abs(phrase.progress - 50) < 0.01)
  assert.deepEqual(await read(7.96), tag)
  await seek(7.55)
  await settle()
  await list.evaluate(el => {
    const samples = window.singerFrames = []
    const row = el.children[3]
    function sample() {
      const waves = row.getAnimations().filter(a => a.effect.getKeyframes().some(k => k.translate))
      samples.push([el.scrollTop, waves.length])
      if (Number(document.querySelector('#audio-system').dataset.clock) < 9.1) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await send({ type: 'toggle' })
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) >= 9.15)
  await send({ type: 'toggle' })
  const frames = await w.evaluate(() => window.singerFrames)
  const positions = [...new Set(frames.map(([scroll]) => scroll))]
  assert.deepEqual(positions, [frames[0][0], phrase.scroll])
  assert.equal(Math.max(...frames.map(([, count]) => count)), 1)
  assert.equal(frames.at(-1)[1], 0)
  console.log('PASS singer tag shares one scroll with the phrase', positions, frames.length)
}

async function testDuetRows({ w, app, list, seek, settle, send, resize }) {
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
  }, resolve('tests/fixtures/lyric-duet.lml'))
  await send({ type: 'openLyrics' })
  await list.getByText('河畔有灯', { exact: true }).waitFor()
  assert.deepEqual(await list.locator('.line-body').allTextContents(), [
    '男：', '山上有风', '女：', '河畔有灯', '合：', '一起回家', '男：', '雨停了'
  ])
  assert.deepEqual(await list.locator('.line-body').evaluateAll(rows =>
    rows.map(r => getComputedStyle(r).textAlign)), Array(8).fill('left'))
  await seek(3.18)
  await settle()
  const last = list.locator('.line.now .word').last()
  const lift = () => last.evaluate(el => {
    const s = getComputedStyle(el)
    return (-parseFloat(s.translate.split(' ')[1]) || 0) / parseFloat(s.fontSize)
  })
  assert(Math.abs(await lift() - 0.11336) < 0.001)
  await list.evaluate(el => {
    const samples = window.answerFrames = []
    const row = el.children[3]
    function sample() {
      const clock = +document.querySelector('#audio-system').dataset.clock
      if (row.matches('.now')) {
        const a = row.getAnimations().find(a => a.effect.getTiming().duration === 820)
        const prev = getComputedStyle(el.children[1].querySelector('.line-body'))
        const progress = parseFloat(row.querySelector('.word').style.getPropertyValue('--progress'))
        samples.push({ ms: a?.currentTime, delay: a?.effect.getTiming().delay,
          y: row.getBoundingClientRect().top, progress, prev: +prev.opacity })
      }
      if (clock < 5.15) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  await send({ type: 'toggle' })
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) > 5.2)
  await send({ type: 'toggle' })
  const frames = await w.evaluate(() => window.answerFrames)
  const moving = frames.filter(f => f.ms > 0 && f.ms < 400 && f.progress > 0)
  assert(moving.length && moving.every(f => f.delay === 48))
  assert(moving.at(-1).y < moving[0].y && moving.at(-1).prev < moving[0].prev)
  assert(moving.at(-1).y > frames.at(-1).y)
  assert(frames.at(-1).ms == null && frames.at(-1).prev < 0.5)
  await seek(4.15)
  const active = list.locator('.line[aria-current=true]')
  assert.equal(await active.locator('.line-body').textContent(), '河畔有灯')
  assert.equal(await active.evaluate(r => r.getAnimations().length), 0)
  assert(Math.abs(await active.locator('.word').first().evaluate(el =>
    parseFloat(el.style.getPropertyValue('--progress'))) - 50) < 0.01)
  await resize([740, 550])
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await w.waitForSelector('.lyric-scroll.low-motion')
  await seek(6.4)
  assert.equal(await active.locator('.line-body').textContent(), '一起回家')
  await seek(3.18)
  assert.equal(await lift(), 0)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  console.log('PASS original singer labels, sustained rise, spring, seek and reduced motion', frames.length)
}
