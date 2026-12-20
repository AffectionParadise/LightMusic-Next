// Opt-in network test. Use real provider records. Range responses alone never count.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'
import { candidates, cases } from '../helpers/queue-online-samples.mjs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

function install() {
  const lab = (window.queueProbe = { decks: [], ramps: [], blocks: 0 })
  const create = AudioContext.prototype.createMediaElementSource
  AudioContext.prototype.createMediaElementSource = function (el) {
    lab.decks.push(el)
    el.addEventListener('playing', () => {
      if (lab.live !== el) {
        lab.left = lab.live ? lab.live.duration - lab.live.currentTime : 0
        lab.live = el
      }
    })
    return create.call(this, el)
  }
  const ramp = AudioParam.prototype.linearRampToValueAtTime
  AudioParam.prototype.linearRampToValueAtTime = function (value, end) {
    lab.ramps.push([value, end])
    return ramp.call(this, value, end)
  }
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...args) {
    if (to instanceof AudioDestinationNode && this instanceof GainNode && !lab.probe) {
      const probe = (lab.probe = this.context.createScriptProcessor(512, 1, 1))
      probe.onaudioprocess = (e) => {
        if (e.inputBuffer.getChannelData(0).some((x) => Math.abs(x) > 0.0001)) lab.blocks++
      }
      connect.call(this, probe)
      connect.call(probe, to)
    }
    return connect.call(this, to, ...args)
  }
}
export async function checkOutput(output, samples, transitions = ['normal', 'gapless', 'crossfade']) {
  assert.ok(['browser', 'shared', 'exclusive'].includes(output))
  const release = await reserveAudioOutput()
  const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-real-queue-'))
  const data = Object.fromEntries(
    Object.values(samples)
      .flat()
      .map((t) => [t.id, t])
  )
  const env = {
    ...process.env,
    LIGHTMUSIC_TEST_WINDOWS: 'hidden',
    LIGHTMUSIC_TEST_OUTPUT: '1',
    LIGHTMUSIC_PROFILE: profile.path
  }
  delete env.ELECTRON_RUN_AS_NODE
  const prefs = {
    mode: 102,
    output,
    autoUpgrade: false,
    preload: true,
    preloadSeconds: 30,
    onlineLyrics: false,
    bufferSeconds: 4,
    playQuality: 128000,
    preferLossless: false,
    javaResolvers: false,
    autoSwitch: false,
    skipFailed: false,
    fadeStop: false,
    autoResume: false,
    hotSearch: false,
    suggest: false,
    autoCheckUpdates: false,
    diskCache: false,
    volume: 0.3
  }
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      data,
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
        { id: 'liked', kind: 'collection', title: '测试', ids: Object.keys(data) }
      ],
      prefs
    })
  )
  let app
  const results = []
  try {
    app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
    const w = await app.firstWindow()
    await app.evaluate(({ ipcMain }) => {
      globalThis.loud = 0
      ipcMain.prependListener('pcm', (_e, _token, _rate, bytes) => {
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
        if (samples.some((x) => Math.abs(x) > 0.0001)) globalThis.loud++
        bytes.fill(0)
      })
    })
    await w.waitForSelector('main')
    await w.addInitScript(install)
    await w.reload()
    await w.waitForSelector('main')
    const send = (c) => w.evaluate((c) => window.light.send(c), c)
    const blocks = () =>
      output === 'browser'
        ? w.evaluate(() => window.queueProbe.blocks)
        : app.evaluate(() => globalThis.loud)
    const read = () =>
      w.evaluate(async () => {
        const s = await window.light.initial()
        const lab = window.queueProbe,
          el = lab.live,
          spare = lab.decks.find((d) => d !== el)
        const track = s.tracks[s.queue.find((q) => q.key === s.current)?.id]
        const buffered = spare?.buffered
        return {
          session: s.session,
          pcm: s.pcmSession ?? s.session,
          from: s.transitionFrom,
          key: s.current,
          id: track?.id,
          source: track?.source,
          via: s.actualSource || s.embeddedSource,
          quality: s.actualQuality,
          mode: s.prefs.transition,
          playing: s.playing,
          paused: el?.paused,
          position: el?.currentTime || 0,
          duration: el?.duration || 0,
          left: lab.left,
          next: s.next,
          nextKey: s.nextKey,
          spare: spare?.readyState || 0,
          spareError: spare?.error?.code,
          buffer: buffered?.length ? buffered.end(0) : 0,
          fallback: s.outputFallback,
          output: s.prefs.output,
          endpoint: s.outputInfo,
          error: !!s.error,
          protected: !!s.mePlayback,
          live: el?.duration === Infinity,
          transport: el?.currentSrc?.startsWith('blob:')
            ? 'HLS'
            : el?.currentSrc?.startsWith('light://pcm/')
              ? 'PCM'
              : 'direct'
        }
      })
    async function one(site, ids, transition) {
      const result = { site, output, transition }
      let last
      const wait = async (fn, reason, ms = 12500) => {
        const end = Date.now() + ms
        do {
          last = await read()
          if (last.output !== output || last.fallback) throw Error('output fallback')
          if (last.protected) throw Error('provider player')
          if (last.error) throw Error('player error')
          if (fn(last)) return last
          await w.waitForTimeout(85)
        } while (Date.now() < end)
        throw Error(reason)
      }
      try {
        await send({ type: 'stop' })
        await send({ type: 'settings', patch: { transition, crossfadeSeconds: 1 } })
        await w.evaluate(() => Object.assign(window.queueProbe, { live: null, left: 0, ramps: [] }))
        const base = await blocks()
        const message = await send({ type: 'play', ids, index: 0 })
        if (message) throw Error('play rejected')
        const a = await wait(
          (s) => s.id === ids[0] && s.playing && !s.paused && s.position > 0.28 && s.duration > 0,
          'start'
        )
        result.path = a.transport
        result.via = a.via || site
        result.duration = Math.round(a.duration)
        if (a.mode !== transition || a.source !== site || a.next !== ids[1] || !a.nextKey)
          throw Error('order')
        if (output !== 'browser' && !a.endpoint?.includes('WASAPI')) throw Error('endpoint')
        if (!Number.isFinite(a.duration) || a.duration < 10) throw Error('live or short')
        const seek = (seconds) => send({ type: 'seek', session: a.session, time: a.duration - seconds })
        if (a.duration - a.position > 14) await seek(12)
        const ready = await wait(
          (s) =>
            s.session !== a.session ||
            s.spareError ||
            (!s.paused && s.spare >= 3 && s.buffer > 0.6 && s.duration - s.position < 14),
          'preload'
        )
        if (ready.session !== a.session || ready.spareError) throw Error('preload failed')
        result.buffer = Math.round(ready.buffer * 10) / 10
        // Real songs can open with digital silence. Count non-silent output,
        // never a wall-clock delay or a single decoder event.
        for (let i = 0; i < 18 && (await blocks()) < base + 3; i++) await w.waitForTimeout(90)
        if ((await blocks()) < base + 3) throw Error('silent first')
        const spare = await w.evaluateHandle(() =>
          window.queueProbe.decks.find((d) => d !== window.queueProbe.live)
        )
        try {
          if (ready.duration - ready.position > 2.5) await seek(transition === 'crossfade' ? 2.1 : 1.3)
          const b = await wait(
            (s) =>
              s.session !== a.session &&
              s.playing &&
              !s.paused &&
              s.position > (transition === 'crossfade' ? 1.1 : 0.28),
            'boundary',
            9500
          )
          result.nextPath = b.transport
          result.nextVia = b.via || site
          result.left = Math.round(b.left * 1000)
          if (b.id !== ids[1] || b.key !== a.nextKey || b.source !== site) throw Error('wrong next')
          if (
            b.from !== a.session ||
            a.pcm !== b.pcm ||
            a.endpoint !== b.endpoint ||
            !(await w.evaluate((el) => window.queueProbe.live === el, spare))
          )
            throw Error('decoder restarted')
          if (!Number.isFinite(result.left)) throw Error('no boundary')
          if (transition === 'crossfade') {
            if (result.left < 900 || result.left > 1050) throw Error('late overlap')
            result.fade = await w.evaluate(() => {
              const rows = window.queueProbe.ramps
              for (let i = 0; i + 63 < rows.length; i++) {
                const r = rows.slice(i, i + 64)
                if (
                  Math.abs(r[62][0]) < 1e-6 &&
                  r[63][0] === 1 &&
                  r.every((v, j) => j % 2 === 0 || v[1] === r[j - 1][1])
                )
                  return Math.round(((r[63][1] - r[1][1]) * 32000) / 31)
              }
              return 0
            })
            if (result.fade < 900 || result.fade > 1002) throw Error('short fade')
          } else if (transition === 'normal' ? result.left !== 0 : result.left < 0 || result.left > 45)
            throw Error('boundary timing')
          const start = await blocks()
          await wait((s) => s.session === b.session && s.position > b.position + 0.42, 'stalled', 4200)
          for (let i = 0; i < 24 && (await blocks()) < start + 3; i++) await w.waitForTimeout(100)
          result.blocks = (await blocks()) - start
          if (result.blocks < 3) throw Error('silent second')
          result.pass = true
        } finally {
          await spare.dispose()
        }
      } catch (e) {
        result.error = /^[a-z ]{1,32}$/.test(e.message) ? e.message : e.name
        if (last) result.state = [Math.round(last.position), last.spare, last.spareError, !!last.error]
      } finally {
        await send({ type: 'stop' })
      }
      console.log(JSON.stringify(result))
      results.push(result)
      return result
    }
    for (const [site, tracks] of Object.entries(samples)) {
      if (tracks.length < 2) {
        console.log(site, 'insufficient playable candidates')
        continue
      }
      const ids = tracks.slice(0, 2).map((t) => t.id)
      for (const transition of transitions) await one(site, ids, transition)
    }
  } finally {
    try {
      await app?.close()
    } finally {
      release()
      profile.remove()
    }
  }
  return results
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [out = 'browser', ...sites] = process.argv.slice(2)
  const selection = sites.length ? sites : Object.keys(cases)
  const samples = {}
  await candidates(selection, (site, tracks, report) => {
    console.log(JSON.stringify({ site, ...report, selected: tracks.length }))
    samples[site] = tracks
  })
  for (const output of out === 'all' ? ['browser', 'shared', 'exclusive'] : [out]) {
    const rows = await checkOutput(output, samples)
    if (rows.length !== selection.length * 3 || rows.some((r) => !r.pass)) process.exitCode = 1
  }
}
