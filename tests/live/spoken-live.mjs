import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { monitorMePlayback } from '../helpers/me-playback.mjs'

const profile = mkdtempSync(join(tmpdir(), 'LightMusic-spoken-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const discover = (kind, term, page, source) =>
    w.evaluate((args) => window.light.discover(...args), [kind, term, page, source])
  const read = () =>
    w.evaluate(async () => {
      const state = await window.light.initial(),
        proof = document.querySelector('#audio-system')?.dataset
      return {
        session: state.session,
        playing: state.playing,
        mePlayback: state.mePlayback,
        error: state.error,
        quality: state.actualQuality,
        clock: Number(proof?.clock),
        peak: Number(proof?.peak),
        current: Number(proof?.session) === state.session
      }
    })
  await send({
    type: 'settings',
    patch: {
      autoSwitch: false,
      autoUpgrade: false,
      skipFailed: false,
      preload: false,
      javaResolvers: false,
      diskCache: false
    }
  })
  const check = async (goal, wait = 20000) => {
    const end = Date.now() + wait
    let last
    do {
      last = await read()
      if (goal(last)) return last
      if (last.error) break
      await w.waitForTimeout(120)
    } while (Date.now() < end)
    throw Error(JSON.stringify(last))
  }
  // Exercise a pasted link before any station list or cached enclosure is available.
  const cold = await discover(
    'programSearch',
    'https://www.ximalaya.com/sound/886263989?share=private',
    1,
    'ALL'
  )
  assert.equal(cold.songs.length, 1)
  assert.equal(cold.songs[0].source, 'XM')
  await send({ type: 'play', ids: [cold.songs[0].id] })
  const firstPlay = await check((s) => s.current && s.playing && s.clock > 0.8 && s.peak > 0)
  assert.ok(!JSON.stringify(await w.evaluate(() => window.light.initial())).includes('share=private'))
  console.log('XM cold start', firstPlay.quality, firstPlay.clock, firstPlay.peak)
  await send({ type: 'toggle' })
  await check((s) => !s.playing)
  let failures = 0
  for (const [album, id] of [
    ['96978008', '886263989'],
    ['84674973', '808625256']
  ]) {
    try {
      const episode = await discover('programSearch', 'id:' + id, 1, 'XM')
      assert.equal(episode.songs.length, 1)
      const song = episode.songs[0]
      const first = await discover('radioId', album, 1, 'XM')
      const second = await discover('radioId', album, 2, 'XM')
      console.log('XM pages', album, first.total, first.songs.length, second.songs.length)
      assert.equal(first.songs.length, 30)
      assert.ok(second.songs.length && !first.songs.some((t) => second.songs.some((v) => v.id === t.id)))
      assert.ok(first.songs.some((t) => t.id === song.id))
      const listing = first.songs.find((t) => t.id === song.id)
      assert.equal(listing.noDownload, false)
      await send({ type: 'play', ids: [listing.id] })
      const audible = (s) => s.playing && s.current && s.peak > 0
      const before = await check((s) => audible(s) && s.clock > 1)
      await send({ type: 'seek', session: before.session, time: 37 })
      const after = await check((s) => audible(s) && s.clock > 37.35 && s.clock < 50)
      await send({ type: 'toggle' })
      await check((s) => !s.playing)
      await send({ type: 'toggle' })
      const resume = await check((s) => audible(s) && s.clock > after.clock + 0.6)
      console.log(
        'XM playback',
        id,
        song.duration,
        before.quality,
        [before, after, resume].map((s) => [s.clock, s.peak])
      )
      await send({ type: 'toggle' })
    } catch (e) {
      console.error(album, e.message)
      failures++
    }
  }
  await send({ type: 'settings', patch: { autoSwitch: true, autoUpgrade: true } })
  const providerPlaying = await monitorMePlayback(app)
  const me = await discover('programSearch', 'id:984899', 1, 'ME')
  assert.equal(me.songs.length, 1)
  await send({ type: 'play', ids: [me.songs[0].id] })
  const result = await check(
    (s) => s.error || (s.playing && s.current && (s.mePlayback === 'ready' || s.peak > 0) && s.clock > 1),
    35000
  )
  console.log('ME', result)
  if (result.mePlayback === 'ready') {
    assert.ok(await providerPlaying())
    await check((s) => s.session === result.session && s.clock > result.clock + 0.5)
  }
  if (result.error) {
    assert.match(result.error, /受保护|protected|猫耳授权播放不可用|Missevan playback unavailable/i)
    await w.locator('.toast-source').waitFor({ timeout: 3500 })
    // Check the command destination without opening a browser or a personal profile.
    await app.evaluate(({ shell }) => {
      shell.openExternal = async (url) => {
        globalThis.spokenTarget = url
      }
    })
    await w.locator('.toast-source').click()
    await w.waitForTimeout(250)
    assert.equal(
      await app.evaluate(() => globalThis.spokenTarget),
      'https://www.missevan.com/sound/player?id=984899'
    )
    console.log('ME source button target verified')
  }
  for (const [source, id] of [
    ['XM', '1026360152'],
    ['ME', '8259033']
  ]) {
    const paid = await discover('programSearch', 'id:' + id, 1, source)
    assert.equal(paid.songs.length, 1)
    await send({ type: 'play', ids: [paid.songs[0].id] })
    const denial = await check((s) => s.error)
    console.log('Authorization', source, id, denial.error)
    assert.match(denial.error, /授权|authorization/i)
    assert.equal(denial.playing, false)
    assert.equal(denial.mePlayback, undefined)
    assert.equal(await providerPlaying(), false)
  }
  assert.equal(failures, 0)
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 })
}
