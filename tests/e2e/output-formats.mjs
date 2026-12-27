import assert from 'node:assert/strict'
import { scenes } from '../../src/shared/listening.ts'
import { negotiatedPcm, streamFormat } from '../../src/shared/streamFormat.ts'
const sampleRates = [44100, 48000, 88200, 96000, 192000]
const depths = ['auto', 'S16LE', 'S24LE', 'S24_32LE', 'S32LE', 'F32LE']

// Run from effect-matrix on Windows. The parent records and silences IPC
// packets before playback. No endpoint identifiers go into the report.
export async function verifyFormats({ app, w, send, read, initial, id, results, output, deviceIndex, restart }) {
  const endpoints = await w.evaluate(() => window.light.endpoints())
  assert.ok(Number.isInteger(deviceIndex) && deviceIndex >= 0 && deviceIndex <= endpoints.length)
  const nativeDevice = deviceIndex ? endpoints[deviceIndex - 1].id : ''
  const settings = (patch) => send({ type: 'settings', patch })
  const openings = async () => JSON.parse(await send({ type: 'streamMetrics' })).outputOpenings
  const check = async (session, after, label) => {
    const end = Date.now() + 14000
    let state
    do {
      state = await read()
      const { time, playing, outputInfo, outputFallback, deviceMissing, error } = state
      assert.ok(
        !error && playing && !outputFallback && !deviceMissing && state.session === session,
        JSON.stringify({ label, time, playing, error, outputInfo, outputFallback, deviceMissing })
      )
      if (outputInfo && time > after + 0.15) return state
      await w.waitForTimeout(45)
    } while (Date.now() < end)
    throw Error(JSON.stringify([label, state.outputInfo, after, state.time]))
  }
  const packet = async () => {
    await app.evaluate(() => { globalThis.samples = [] })
    await w.waitForTimeout(180)
    return app.evaluate(() => {
      const blocks = globalThis.samples
      const active = blocks.filter((b) => b.some((x) => Math.abs(x) > 0.001)).length
      return { input: globalThis.rate, active, finite: blocks.every((b) => b.every(Number.isFinite)) }
    })
  }
  let session = initial.session
  for (const rate of sampleRates) {
    if (restart) {
      // The DSP clock is chosen when AudioContext is constructed.
      await send({ type: 'toggle' })
      await settings({ autoRate: false, rate, nativeDevice, depth: 'auto', smoothPause: false })
      await w.waitForFunction((rate) => Number(localStorage.getItem('rate')) === rate, rate)
      await w.reload()
      await w.locator('main').waitFor()
      await send({ type: 'play', ids: [id] })
      session = (await read()).session
      await check(session, 0, 'restart')
    }
    for (const depth of depths) {
      const label = rate + '/' + depth
      const before = (await read()).time
      const scene = scenes[1 + results.length % (scenes.length - 1)]
      const t = Date.now()
      await settings({
        nativeDevice, autoRate: false, rate, depth, pauseOnDisconnect: true, effectsOn: true,
        ...scene.patch, viperEnabled: results.length % 2 === 1, viperBass: 28
      })
      const state = await check(session, before, label)
      const elapsed = Date.now() - t
      assert.equal(state.prefs.nativeDevice === nativeDevice, true)
      assert.equal(state.prefs.output, output)
      assert.equal(state.prefs.soundScene, scene.id)
      assert.equal(state.prefs.rate, rate)
      assert.equal(state.prefs.depth, depth)
      assert.equal(state.prefs.autoRate, false)
      const actual = state.outputInfo.match(/^WASAPI · (\d+) Hz · (\w+)$/)
      assert.ok(actual, state.outputInfo)
      const pcmCaps = negotiatedPcm(state.outputInfo)
      assert.equal(pcmCaps?.rate, Number(actual[1]))
      assert.equal(pcmCaps.bits, Number(actual[2].match(/\d+/)[0]))
      assert.equal(pcmCaps.container, actual[2] === 'S24_32LE' ? 32 : pcmCaps.bits)
      assert.match(streamFormat(state, {format:'WAV'}, true), /^PCM · /)
      const exact = Number(actual[1]) === rate && (depth === 'auto' || actual[2] === depth)
      const count = await openings()
      await settings({ ...scenes[results.length % 2 ? 5 : 11].patch })
      const pcm = await packet()
      assert.ok(pcm.finite && pcm.active >= 3, JSON.stringify({ label, pcm }))
      if (restart) assert.equal(pcm.input, rate)
      const next = await check(session, state.time, label)
      assert.equal(next.outputInfo, state.outputInfo)
      assert.equal(await openings(), count, label + ' reopened output after effect edit')
      results.push({ rate, depth, exact, actual: state.outputInfo, scene: scene.id, elapsed, ...pcm })
    }
    console.log('PASS', rate, results.slice(-depths.length).map((r) => r.actual.slice(9)).join(', '))
  }
  console.log('PASS', output, 'device', deviceIndex, 'exact', results.filter((r) => r.exact).length, 'of', results.length)
}
