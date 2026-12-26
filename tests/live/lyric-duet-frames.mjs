// Run via node tests/live/lyric-follow-live.mjs --frames. Exercise the
// production reader and its CSS with source timestamps and no media session.
import { _electron as electron } from 'playwright'
import { build } from 'vite'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

async function reader() {
  const entry = resolve('tests/live/duet-frame-fixture.tsx')
  const { output } = await build({
    configFile: false,
    logLevel: 'error',
    esbuild: { jsx: 'automatic', jsxDev: false },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{
      name: 'duet-frame-fixture',
      resolveId: id => id === entry ? id : null,
      load: id => id === entry ? `
        import { createRoot } from 'react-dom/client'
        import { flushSync } from 'react-dom'
        import { empty } from '../../src/shared/model'
        import { Lyrics } from '../../src/renderer/src/features/lyrics/lyrics'
        import '../../src/renderer/src/style.css'
        const root = createRoot(document.querySelector('.playpage'))
        window.mountLyrics = lines => {
          const state = empty()
          Object.assign(state.prefs, { lyricAlign: 'left', wordByWord: true, simulateLyrics: false,
            translation: false, romaji: false, fontSize: 30, reduce: false, offset: 0 })
          window.draw = (time, playing, reduce = false) => flushSync(() => root.render(
            <Lyrics s={{...state, lines, playing, prefs:{...state.prefs, reduce}}}
              time={time} total={255} en={false} preview={false} />
          ))
        }
      ` : null
    }],
    build: { write: false, target: 'es2022', cssCodeSplit: false,
      rollupOptions: { input: entry, output: { format: 'iife', inlineDynamicImports: true } } }
  })
  return { css: output.find(a => a.fileName.endsWith('.css')).source, js: output.find(a => a.type === 'chunk').code }
}

function sample({ time, count, duration }) {
  const list = document.querySelector('.lyric-scroll')
  const settle = () => list.getAnimations({ subtree: true }).forEach(a => a.finish())
  const current = () => list.querySelector('.line[aria-current]')
  window.draw(time - 0.05, false)
  window.draw(time - 0.001, true)
  const previous = current()
  previous.getBoundingClientRect()
  settle()
  const outgoing = previous.querySelector('.line-body')
  const before = getComputedStyle(outgoing).textAlign
  window.draw(time, true)
  const incoming = current()
  const body = incoming.querySelector('.line-body')
  const after = getComputedStyle(body).textAlign
  const move = incoming.getAnimations().find(a => a.effect.getKeyframes()[0].translate)
  if (!move) throw Error('Missing transition at ' + time)
  const timing = move.effect.getTiming()
  const fade = outgoing.getAnimations().find(a => a.transitionProperty === 'opacity')
  const frames = []
  const y = el => el.getBoundingClientRect().top
  const center = el => {
    const rect = el.getBoundingClientRect()
    return (rect.top + rect.bottom) / 2
  }
  // Sample both rows and both sets of CSS transitions on the same timeline.
  const animations = list.getAnimations({ subtree: true })
  const advance = ms => {
    for (const a of animations) a.currentTime = ms
  }
  for (let i = 0; i < count; i++) {
    const ms = i * 1000 / 30
    window.draw(time + ms / 1000, true)
    advance(ms)
    const progress = parseFloat(body.querySelector('.word').style.getPropertyValue('--progress')) / 100
    frames.push({ y: y(incoming), textY: center(body), rowGap: y(incoming) - y(previous),
      gap: center(body) - center(outgoing), progress,
      prev: +getComputedStyle(outgoing).opacity, next: +getComputedStyle(body).opacity })
  }
  advance(timing.duration + timing.delay)
  const end = y(incoming)
  const textEnd = center(body)
  const distance = frames[0].y - end
  settle()
  // Reverse a second handoff halfway through its hold (or during the move
  // when there is no hold). No additive translation may survive the seek.
  window.draw(time - 0.05, false)
  const home = y(previous)
  window.draw(time, true)
  const replay = incoming.getAnimations().find(a => a.effect.getKeyframes()[0].translate)
  if (!replay) throw Error('Missing replay at ' + time)
  replay.currentTime = timing.delay ? timing.delay / 2 : 100
  window.draw(time - 0.05, true)
  const reset = current() === previous && !incoming.getAnimations().length && Math.abs(y(previous) - home) < 0.1
  window.draw(time + duration / 2, true, true)
  const reduced = !incoming.getAnimations().length &&
    Math.abs(parseFloat(body.querySelector('.word').style.getPropertyValue('--progress')) - 50) < 0.001
  return { before, after, reset, reduced, delay: timing.delay, fade: fade?.effect.getTiming().delay,
    frames: frames.map(f => ({ ...f, remaining: (f.y - end) / distance,
      textRemaining: (f.textY - textEnd) / (frames[0].textY - textEnd) })) }
}

export async function checkDuetFrames(parsed, view, delays) {
  const ref = readFileSync('docs/reports/data/lyrics-coral-frames.csv', 'utf8')
    .trim().split(/\r?\n/).slice(1).map(r => r.split(','))
  const bundle = await reader()
  const profile = mkdtempSync(join(tmpdir(), 'lm-duet-'))
  let app
  try {
    const entry = join(profile, 'main.cjs')
    writeFileSync(entry, `
      const { app, BrowserWindow } = require('electron')
      app.setPath('userData', process.env.LIGHTMUSIC_PROFILE)
      let win
      app.whenReady().then(() => {
        win = new BrowserWindow({ show:false, width:1440, height:880, useContentSize:true })
        win.loadURL('about:blank')
      })
    `)
    app = await electron.launch({ args: [entry], env: { ...process.env, LIGHTMUSIC_PROFILE: profile } })
    const page = await app.firstWindow()
    await page.route('**/*', r => r.abort())
    await page.setContent('<main><div class="playpage" style="--size:30px;display:block;width:680px;height:720px;padding:0"></div></main>')
    await page.addStyleTag({ content: bundle.css })
    await page.addScriptTag({ content: bundle.js })
    await page.evaluate(rows => { window.mountLyrics(rows); window.draw(40, false) }, parsed)
    await page.evaluate(() => document.fonts.ready.then(() => true))
    const targets = [['scroll11', 41.53], ['scroll13', 45.5], ['scroll21', 68.56]]
    // Check every other tight handoff for layout and word timing only.
    for (const [i, delay] of delays.entries()) {
      if (delay && !targets.some(([, t]) => Math.abs(view[i].time - t) < 0.0005))
        targets.push(['', view[i].time])
    }
    for (const [name, time] of targets) {
      const rows = ref.filter(r => r[0] === name)
      if (name) assert.equal(rows.length, 31)
      const i = view.findIndex(l => Math.abs(l.time - time) < 0.0005)
      assert(i > 0, 'KRC revision changed, verify the recorded alignment')
      const duration = view[i].words[0].endTime - time
      const result = await page.evaluate(sample, { time, count: 31, duration })
      const { frames, before, after, delay, fade, reset, reduced } = result
      assert.equal(before, view[i - 1].side === 'start' ? 'left' : 'right')
      assert.equal(after, view[i].side === 'start' ? 'left' : 'right')
      assert.notEqual(before, after)
      assert.equal(delay, delays[i])
      assert.equal(fade, delay)
      assert(reset && reduced)
      for (const [j, f] of frames.entries()) {
        assert(Math.abs(f.rowGap - frames[0].rowGap) < 0.1)
        assert(Math.abs(f.gap - frames[0].gap) < 0.1)
        assert(Math.abs(f.progress - Math.min(1, j / 30 / duration)) < 0.0001)
        if (j / 30 * 1000 <= delay) assert(f.prev === 1 && f.remaining === 1)
        if (j) {
          assert(f.remaining <= frames[j - 1].remaining + 0.00001)
          assert(f.prev <= frames[j - 1].prev && f.next >= frames[j - 1].next)
        }
      }
      assert(frames.at(-1).prev < 0.5 && frames.at(-1).next === 1)
      if (!name) continue
      const errors = frames.map((f, j) => Math.abs(f.remaining - +rows[j][4]))
      const half = frames.findIndex(f => f.remaining <= 0.5)
      const textHalf = frames.findIndex(f => f.textRemaining <= 0.5)
      const textError = frames.reduce((s, f, j) => s + Math.abs(f.textRemaining - rows[j][4]), 0) / rows.length
      const gapRange = Math.max(...frames.map(f => f.gap)) - Math.min(...frames.map(f => f.gap))
      const mae = errors.reduce((s, e) => s + e) / rows.length
      assert.equal(half, rows.findIndex(r => +r[4] <= 0.5))
      assert.equal(textHalf, half)
      assert(textError < 0.02)
      assert(mae < 0.02 && Math.max(...errors) < 0.1)
      console.log('PASS', name, { before, after, delay, half, mae, max: Math.max(...errors), textHalf, textError, gapRange })
      if (process.argv.includes('--print-frames')) {
        for (const [j, f] of frames.entries()) console.log([name, rows[j][1], rows[j][2], rows[j][4],
          rows[j][6], f.remaining, f.progress, f.prev, f.next, f.gap, f.textRemaining]
          .map(value => typeof value === 'number' ? +value.toFixed(6) : value).join(','))
      }
    }
    console.log('PASS visual transitions, first-word progress, reverse seek and reduced motion', targets.length)
  } finally {
    await app?.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
}
