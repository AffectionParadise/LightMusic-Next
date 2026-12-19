import assert from 'node:assert/strict'

// A stale +6 dB correction can overload a signal even if the effects
// rack is off. Use the same high-frequency section as --viper-space.
export async function checkLevel({ w, read, send, capture, initial, results }) {
  const settings = (patch) => send({ type: 'settings', patch })
  const target = (action, value) => send({ type: 'playbackTools', session: initial.session, action, value })
  await send({ type: 'seek', session: initial.session, time: 82 })
  await w.waitForFunction(() => window.players.some((p) => !p.paused && !p.seeking && p.currentTime > 82.6))
  const ref = await capture()
  assert.ok(ref.reconstructed.sinc16 > 0.5 && ref.reconstructed.sinc16 < 0.8)
  async function record(name) {
    await w.waitForTimeout(750)
    const state = await read()
    const m = await capture()
    const { sample, itu4, sinc16 } = m.reconstructed
    const peak = Math.max(sample, itu4, sinc16)
    assert.ok(state.playing && !state.error && !state.outputFallback)
    assert.equal(state.session, initial.session)
    assert.equal(state.outputInfo, initial.outputInfo)
    if (name === 'track') assert.equal(state.tools.notes.target, -16)
    if (name === 'album') assert.equal(state.tools.notes.albumAnalysis?.target, -16)
    console.log(name, m.reconstructed)
    if (name === 'restore') assert.ok(Math.abs(sinc16 / ref.reconstructed.sinc16 - 1) < 0.04)
    else assert.ok(peak > 0.88 && peak < 0.951, name)
    results.push({ name, ...m.reconstructed, ok: true })
  }
  await settings({ replay: true, albumGain: false })
  await record('tag')
  await settings({ effectsOn: false })
  await target('loudness', -16)
  await record('track')
  await target('loudness', 0)
  await target('albumTarget', -16)
  await record('album')
  await target('albumTarget', 0)
  await record('restore')
}
