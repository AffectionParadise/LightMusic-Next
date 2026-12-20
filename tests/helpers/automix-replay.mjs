import { _electron as electron } from 'playwright'
import { mkdtempSync, copyFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { reserveAudioOutput } from './audio-output.mjs'
import { parseFile } from 'music-metadata'

export async function replay(rows, pairs, models = '', gpu = '', max = 10) {
  const dir = mkdtempSync(join(tmpdir(), 'lightmusic-mix-test-'))
  let app, release
  try {
    release = await reserveAudioOutput()
    if (models) {
      mkdirSync(join(dir, 'AutoMix'))
      for (const file of ['beat_this.onnx', 'mel-filterbank.bin'])
        copyFileSync(join(models, file), join(dir, 'AutoMix', file))
    }
    const tracks = await Promise.all(
      rows.map(async (r, i) => {
        const id = createHash('sha256').update(String(i)).digest('hex')
        const info = (await parseFile(r.path, { skipCovers: true })).format
        const ext = /flac/i.test(info.container)
          ? 'flac'
          : /mp4|m4a/i.test(info.container)
            ? 'm4a'
            : /ogg/i.test(info.container)
              ? 'ogg'
              : 'mp3'
        const filename = id + '.' + ext,
          path = join(dir, filename)
        copyFileSync(r.path, path)
        return {
          id,
          path,
          filename,
          title: r.title,
          artist: r.artist,
          album: r.album,
          format: ext.toUpperCase(),
          lyric: r.lyric,
          duration: r.duration,
          qualityChecked: true
        }
      })
    )
    const ids = tracks.map((t) => t.id)
    writeFileSync(
      join(dir, 'library.json'),
      JSON.stringify({
        version: 1,
        data: Object.fromEntries(tracks.map((t) => [t.id, t])),
        queue: ids.map((id, i) => ({ id, key: 'test-' + i })),
        lists: [
          { id: 'local', kind: 'local', title: '本地音乐', ids },
          { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
        ],
        prefs: {
          output: 'browser',
          mode: 102,
          volume: 0.35,
          preload: true,
          autoResume: false,
          skipFailed: false,
          autoSwitch: false,
          autoUpgrade: false,
          transition: 'automix',
          mixBeatModel: !!models,
          mixGpu: true,
          mixAdapter: gpu,
          mixAlbum: false,
          mixMax: max,
          mixStyle: 'dj',
          hotSearch: false,
          suggest: false,
          reduce: true
        }
      })
    )
    const env = {
      ...process.env,
      LIGHTMUSIC_PROFILE: dir,
      LIGHTMUSIC_TEST_OUTPUT: '1',
      LIGHTMUSIC_TEST_WINDOWS: 'hidden'
    }
    delete env.ELECTRON_RUN_AS_NODE
    const binary = process.env.LIGHTMUSIC_TEST_BINARY
    app = await electron.launch({
      executablePath: binary,
      args: [...(binary ? [] : [resolve('.')]), '--mute-audio'],
      env
    })
    const w = await app.firstWindow()
    await w.waitForSelector('main')
    await w.addInitScript(() => {
      const original = AudioNode.prototype.connect,
        create = AudioContext.prototype.createMediaElementSource
      window.trace = { frames: [], decks: [], waiting: 0 }
      AudioContext.prototype.createMediaElementSource = function (el) {
        window.trace.decks.push(el)
        el.addEventListener('waiting', () => window.trace.waiting++)
        return create.call(this, el)
      }
      AudioNode.prototype.connect = function (dest, ...args) {
        if (dest instanceof AudioDestinationNode && this instanceof GainNode) {
          const probe = this.context.createScriptProcessor(512, 1, 1)
          window.trace.probe = probe
          probe.onaudioprocess = (e) => {
            const data = e.inputBuffer.getChannelData(0)
            let p = 0
            for (const x of data) p += x * x
            window.trace.frames.push([
              e.playbackTime,
              Math.sqrt(p / data.length),
              ...window.trace.decks.map((d) => (d.paused ? -1 : d.currentTime))
            ])
          }
          original.call(this, probe)
          original.call(probe, dest)
        }
        return original.call(this, dest, ...args)
      }
    })
    await w.reload()
    await w.waitForSelector('main')
    const send = (c) => w.evaluate((c) => window.light.send(c), c)
    const wait = async (fn, timeout = 38000) => {
      const start = Date.now()
      for (;;) {
        const s = await w.evaluate(async () => {
          const s = await window.light.initial()
          return {
            t: s.time,
            id: s.session,
            key: s.current,
            next: s.nextKey,
            from: s.transitionFrom,
            playing: s.playing,
            lyrics: s.lines?.length,
            decks: window.trace.decks.map((d) => [d.paused, d.readyState, d.currentTime]),
            audioContext: window.trace.probe?.context.state,
            view: s.autoMix,
            error: s.error,
            gpu: s.mixDevices?.map((d) => d.index)
          }
        })
        if (s.error || Date.now() - start > timeout) throw Error('Playback ' + JSON.stringify(s))
        if (fn(s)) return s
        await w.waitForTimeout(39)
      }
    }
    const results = []
    for (const [i, j] of pairs) {
      await send({ type: 'play', ids: [ids[i], ids[j]], index: 0 })
      const first = await wait(
        (s) => s.t > 0.3 && s.view?.plan && (!models || s.view.providers?.every(Boolean))
      )
      const { plan, providers } = first.view
      if (process.env.LIGHTMUSIC_TEST_PROVIDER)
        assert.deepEqual(providers, Array(2).fill(process.env.LIGHTMUSIC_TEST_PROVIDER))
      console.log(
        'plan',
        i,
        j,
        first.gpu,
        first.lyrics,
        providers,
        plan.kind,
        plan.exit.toFixed(2),
        plan.seconds.toFixed(2),
        plan.rate.toFixed(4)
      )
      await send({ type: 'seek', session: first.id, time: plan.exit - 1.1 })
      await wait((s) => s.t >= plan.exit - 0.65)
      await w.evaluate(() => {
        window.trace.frames = []
        window.trace.waiting = 0
      })
      let last = 0,
        back = 0,
        session = first.id,
        incoming = -1
      const after = await wait(
        (s) => {
          if (session !== s.id) {
            incoming = s.t
            last = 0
            session = s.id
          }
          back = Math.max(back, last - s.t)
          last = s.t
          return s.id !== first.id && s.t >= plan.entry + plan.seconds * plan.rate + 0.35
        },
        (plan.seconds + 8) * 1000
      )
      const { frames, waiting } = await w.evaluate(() => ({
        frames: window.trace.frames,
        waiting: window.trace.waiting
      }))
      let quiet = 0,
        silence = 0,
        gap = 0,
        previous = 0
      const drift = []
      for (const [t, rms, ...clocks] of frames) {
        if (previous) gap = Math.max(gap, t - previous)
        previous = t
        quiet = rms < 0.00001 ? quiet + 1 : 0
        silence = Math.max(silence, quiet)
        if (clocks.filter((v) => v > 0).length === 2) {
          const a = Math.max(...clocks),
            b = Math.min(...clocks)
          if (
            a > plan.exit + Math.min(0.2, plan.seconds * 0.2) &&
            a < plan.exit + plan.seconds - Math.min(0.1, plan.seconds * 0.1)
          )
            drift.push(Math.abs(b - plan.entry - (a - plan.exit) * plan.rate))
        }
      }
      drift.sort((a, b) => a - b)
      const metric = {
        i,
        j,
        kind: plan.kind,
        ms: Math.round(1000 * plan.seconds),
        rate: plan.rate,
        waiting,
        back: Math.round(back * 1000),
        incoming: Math.round(incoming * 1000),
        silence: Math.round((silence * (frames.at(-1)[0] - frames[0][0]) * 1000) / (frames.length - 1)),
        gap: Math.round(gap * 1000),
        samples: drift.length,
        drift: Math.round(drift[Math.floor(drift.length * 0.95)] * 1000),
        handoff: after.from === first.id && after.key === first.next
      }
      results.push(metric)
      console.log('mix', JSON.stringify(metric))
      await send({ type: 'stop' })
    }
    for (const metric of results) {
      assert.ok(
        metric.handoff &&
          metric.incoming > 0 &&
          metric.samples > 0 &&
          metric.back <= 30 &&
          metric.waiting === 0 &&
          metric.silence < 150,
        JSON.stringify(metric)
      )
    }
    return results
  } finally {
    try {
      await app?.close()
    } finally {
      release?.()
      rmSync(dir, { force: true, recursive: true, maxRetries: 5 })
    }
  }
}
