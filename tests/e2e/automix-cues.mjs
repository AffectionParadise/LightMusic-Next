// 让整条队列自然播放，禁止跳转、改时钟或强制混音决策。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-automix-cues-'))
const ids = [...'abcde'].map(letter => letter.repeat(64))
const tracks = ids.map((id, i) => {
  const path = join(profile.path, id + '.wav')
  const duration = i < 3 ? 13 : 7
  writeFileSync(path, guideWave(duration))
  // 首尾均有人声，促使规划器缩短重叠。
  const lyric = '[00:00]Test line one\n[00:04]Test line two\n[00:08]Test line three\n[00:11]Test line four'
  if (i < 2) writeFileSync(join(profile.path, id + '.lrc'), lyric)
  return {
    id, path, format: 'WAV', title: 'Test ' + i, artist: 'Test', album: i ? 'Pair' : 'Intro',
    lyric: i < 2 ? lyric : undefined, duration, qualityChecked: true
  }
})
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data: Object.fromEntries(tracks.map(t => [t.id, t])),
  lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
  queue: ids.map(id => ({ id, key: id })), current: ids[0],
  prefs: {
    autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false,
    mode: 102, output: 'browser', transition: 'automix', mixRing: true, mixCard: true,
    mixAlbum: true, mixVocals: true, crossfadeSeconds: 2, transcodeFallback: false,
    followSystemMotion: false, reduce: false, reduceFeedback: false
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  await w.locator('main > header').waitFor()
  // 末曲只让正常播放读取，单独让预读失败。
  await app.evaluate(({ session }, id) => {
    session.defaultSession.webRequest.onBeforeRequest((request, done) => {
      done({ cancel: request.url.startsWith('light://media/' + id + '?session=next-') })
    })
  }, ids[4])
  const state = () => w.evaluate(() => window.light.initial())
  const cues = w.locator('.playback-mix-cue')
  async function at(index, seconds, requirePlan = false) {
    const deadline = Date.now() + 16000
    while (Date.now() < deadline) {
      const s = await state()
      if (s.playing && s.current === s.queue[index]?.key && s.time >= seconds &&
          (!requirePlan || s.autoMix?.status === 'ready')) return s
      await w.waitForTimeout(50)
    }
    assert.fail('Did not reach track ' + index + ', time ' + seconds)
  }
  await w.evaluate(ids => window.light.send({ type: 'play', ids, index: 0 }), ids)
  const first = await at(0, 3, true)
  assert.equal(await cues.count(), 0)
  let previous = first
  const results = []
  for (let index = 1; index < ids.length; index++) {
    const next = await at(index, 0.35)
    assert.equal(next.autoAdvanceFrom, previous.session)
    const layers = await cues.evaluateAll(nodes => nodes.map(el => ({
      shape: el.classList.contains('playback-mix-ring') ? 'ring' : 'card',
      visible: el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        el.querySelector('rect').getTotalLength() > 100 && Number(getComputedStyle(el.firstElementChild).opacity) > 0,
      progress: el.getAnimations()[0].currentTime,
      duration: el.getAnimations()[0].effect.getComputedTiming().duration
    })))
    const plan = previous.autoMix?.plan
    console.log('AutoMix', index, plan?.kind ?? previous.autoMix?.status, plan?.seconds,
      next.transitionFrom === previous.session ? 'prepared' : 'fresh', layers)
    results.push({ layers, plan, prepared: next.transitionFrom === previous.session })
    previous = await at(index, 3.5, index === 1)
    assert.equal(await cues.count(), 0)
  }
  assert.ok(results[0].plan.seconds > 0 && results[0].plan.seconds < 2)
  assert.equal(results[1].plan.kind, 'gapless')
  assert.deepEqual(results.map(r => r.prepared), [true, true, true, false])
  for (const { layers } of results) {
    assert.equal(layers.length, 2)
    assert.deepEqual(layers.filter(l => l.visible).map(l => l.shape).sort(), ['card', 'ring'])
    assert.equal(layers[0].progress, layers[1].progress)
    assert.ok(layers.every(l => l.duration === 2000))
  }
  await w.evaluate(() => window.light.send({ type: 'previous' }))
  const manual = await at(3, 0.3)
  assert.equal(manual.autoAdvanceFrom, undefined)
  assert.equal(await cues.count(), 0)
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { reduceFeedback: true } }))
  const reduced = await at(4, 0.35)
  assert.equal(reduced.autoAdvanceFrom, manual.session)
  assert.equal(await cues.count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS consecutive natural AutoMix transitions and cue cleanup')
} finally {
  await app.close()
  profile.remove()
}
