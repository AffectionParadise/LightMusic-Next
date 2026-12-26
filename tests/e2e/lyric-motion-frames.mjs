import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Historical native PTS, with no lyrics, audio or assumption of a client build.
const samples = readFileSync('docs/reports/data/lyrics-native-frames.csv', 'utf8')
  .trim().split(/\r?\n/).slice(1).map(line => line.split(','))
const trace = (section, values) => {
  if (process.env.LIGHTMUSIC_SHOTS)
    writeFileSync(join(process.env.LIGHTMUSIC_SHOTS, 'motion-' + section + '.json'), JSON.stringify(values))
}

export async function measureWave(list, section) {
  const origin = section === 'advance' ? 5939 : 4202
  const pts = samples.filter(row => row[0] === section)
    .map(row => ({ ms: +row[1] - origin, reference: +row[12] }))
  const frames = await list.evaluate((el, times) => {
    const active = el.querySelector('.line[aria-current=true]')
    const wave = active.getAnimations().find(a => a.effect.getTiming().duration === 820)
    if (!wave) throw Error('Expected a live lyric wave')
    const transitions = active.querySelector('.line-body').getAnimations()
      .filter(a => ['opacity', 'filter'].includes(a.transitionProperty))
    const tracks = [wave, ...transitions]
    const previous = tracks.map(a => a.currentTime)
    for (const track of tracks) track.pause()
    function position(t) {
      // The second singer starts focusing before the scroll handoff.
      tracks.forEach((track, i) => {
        track.currentTime = Math.max(0, t + previous[i] - previous[0])
      })
      return active.getBoundingClientRect().top
    }
    const start = position(0)
    const end = position(1100)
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
    return data
  }, pts)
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
}

export async function testMotionFrames({ w, app, list, seek, settle, send, snap, resize }) {
  await seek(11.5)
  await settle()
  await send({ type: 'toggle' })
  await w.waitForFunction(() => document.querySelector('.line[aria-current=true] [data-agent="B"]') &&
    document.querySelectorAll('.line.now').length === 1 &&
    document.querySelector('.line[aria-current=true] [data-voice=lead]').dataset.agent === 'B')
  await measureWave(list, 'handoff')
  await send({ type: 'toggle' })
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
  }, resolve('tests/fixtures/lyric-motion.ttml'))
  await send({ type: 'openLyrics' })
  await list.getByText('A shadow on the slope').waitFor()
  // The historical recording is portrait. Exercise the same phrase in both layouts.
  const initial = await resize([740, 550])
  await seek(1.1)
  await settle()
  assert.equal(await list.getAttribute('data-wide'), null)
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
  assert(Math.abs(peak[0] - 0.6) < 0.04 && Math.abs(peak[4] - 0.95) < 0.04)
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
  assert.equal(await list.getAttribute('data-wide'), 'true')
  const glyphs = list.locator('.sustained').filter({ hasText: 'cloud' }).locator('.lyric-glyph')
  const lifts = () => glyphs.evaluateAll(nodes => nodes.map(node => {
    const css = getComputedStyle(node)
    return -(parseFloat(css.translate.split(' ')[1]) || 0) / parseFloat(css.fontSize)
  }))
  const mid = await lifts()
  assert.equal(mid.length, 5)
  const sweep = await glyphs.last().evaluate(node => getComputedStyle(node).backgroundImage)
  assert(sweep.includes('0.86') && sweep.includes('linear-gradient'))
  assert(mid[0] > 0.055 && mid[4] < 0.001)
  await seek(5.1)
  assert((await lifts()).every(y => Math.abs(y - 0.058) < 0.001))
  await seek(3.1)
  assert.deepEqual(await lifts(), mid)
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await w.waitForSelector('.lyric-scroll.low-motion')
  assert((await lifts()).every(y => !y))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await seek(5.4)
  await settle()
  await send({ type: 'toggle' })
  await w.waitForFunction(() => document.querySelector('.line.now')?.textContent.includes('A shadow'))
  const landscape = await list.evaluate(el => {
    const row = el.querySelector('.line.now')
    const waves = [row.previousElementSibling, row, row.nextElementSibling].map(node =>
      node.getAnimations().find(a => a.effect.getKeyframes().length === 49))
    const body = row.querySelector('.line-body')
    const tracks = [waves[1], ...body.getAnimations()]
    const data = [0, 100, 200, 367].map(ms => {
      for (const track of tracks) {
        track.pause()
        track.currentTime = ms
      }
      const css = getComputedStyle(body)
      return [row.getBoundingClientRect().top, parseFloat(css.filter.slice(5)) || 0, +css.opacity]
    })
    for (const track of tracks) track.play()
    return { data, delays: waves.map(a => a.effect.getTiming().delay) }
  })
  await send({ type: 'toggle' })
  assert.deepEqual(landscape.delays, [0, 0, 15])
  const [start, during, focused, end] = landscape.data
  assert(start[0] > during[0] && during[0] > focused[0] && focused[0] > end[0])
  assert(start[1] > during[1] && during[1] > focused[1] && !focused[1])
  assert(start[2] < during[2] && focused[2] === 1)
  assert(Math.abs((focused[0] - end[0]) / (start[0] - end[0]) - 0.424) < 0.01)
  await seek(3.1)
  assert.equal(await list.evaluate(el => el.querySelector('.now').getAnimations().length), 0)
  await testLyricRest({ app, list, seek, send, settle })
  await testSingerTag({ w, list, seek, settle, send })
  await testDuetRows({ w, app, list, seek, settle, send, resize })
  await resize(initial)
  console.log('PASS two-column lyric rise, replay, reduced motion, synchronized rows and early focus')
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
  assert(early.rise < 0.005 && early.rise < middle.rise && middle.rise < held.rise)
  assert(Math.abs(held.rise - 0.058) < 0.001 && held.scale <= 1.0141)
  assert.deepEqual(await read(1.9), rest)
  console.log('PASS timed Chinese rest, focus, gradual single-glyph lift and backward seek')
}

async function testSingerTag({ w, list, seek, settle, send }) {
  const read = async time => {
    await seek(time)
    return list.evaluate(el => {
      const row = el.querySelector('.line[aria-current=true]')
      return {
        index: Number(row.dataset.index),
        scroll: el.scrollTop,
        progress: parseFloat(row.querySelector('.word').style.getPropertyValue('--progress'))
      }
    })
  }
  const tag = await read(7.96)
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
  await list.locator('[data-singer=female]').waitFor()
  assert.equal(await list.locator('.line').count(), 4)
  assert.deepEqual(await list.locator('.line-body').evaluateAll(rows =>
    rows.map(r => getComputedStyle(r).textAlign)), ['left', 'right', 'center', 'left'])
  await seek(3.18)
  await settle()
  const last = list.locator('.line.now .word').last()
  const lift = () => last.evaluate(el => {
    const s = getComputedStyle(el)
    return (-parseFloat(s.translate.split(' ')[1]) || 0) / parseFloat(s.fontSize)
  })
  assert(Math.abs(await lift() - 0.0165) < 0.001)
  await list.evaluate(el => {
    const samples = window.answerFrames = []
    const row = el.children[1]
    function sample() {
      const clock = +document.querySelector('#audio-system').dataset.clock
      if (row.matches('.now')) {
        const a = row.getAnimations().find(a => a.effect.getTiming().duration === 610)
        const prev = getComputedStyle(el.children[0].querySelector('.line-body'))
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
  const held = frames.filter(f => f.ms > 0 && f.ms < 280 && f.progress > 0)
  assert(held.length && held.every(f => f.prev === 1 && f.delay === 300 && Math.abs(f.y - held[0].y) < 1))
  assert(frames.some(f => f.ms > 400 && f.y < held[0].y && f.y > frames.at(-1).y))
  assert(frames.at(-1).ms == null && frames.at(-1).prev < 0.5)
  await seek(4.15)
  const active = list.locator('.line[aria-current=true]')
  assert.equal(await active.getAttribute('data-singer'), 'female')
  assert.equal(await active.evaluate(r => r.getAnimations().length), 0)
  assert(Math.abs(await active.locator('.word').first().evaluate(el =>
    parseFloat(el.style.getPropertyValue('--progress'))) - 50) < 0.01)
  await resize([740, 550])
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await w.waitForSelector('.lyric-scroll.low-motion')
  await seek(6.4)
  assert.equal(await active.getAttribute('data-singer'), 'both')
  await seek(3.18)
  assert.equal(await lift(), 0)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  console.log('PASS duet sides, sustained rise, live held answer, seek and reduced motion', frames.length)
}
