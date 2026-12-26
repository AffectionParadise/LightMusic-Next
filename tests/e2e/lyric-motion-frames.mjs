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

export async function testMotionFrames({ w, app, list, seek, settle, send, snap }) {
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
  await seek(1.1)
  await settle()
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
}
