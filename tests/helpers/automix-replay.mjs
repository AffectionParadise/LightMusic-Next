import { _electron as electron } from 'playwright'
import { mkdtempSync, copyFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { reserveAudioOutput } from './audio-output.mjs'
import { parseFile } from 'music-metadata'

export async function replay(rows, pairs, models = '', gpu = '', max = 10, options = {}) {
  const {
    stems = false,
    neural = false,
    pcm = false,
    outputs = [options.output ?? 'browser'],
    mdx = stems && !!models && !neural
  } = options
  for (const mode of outputs) assert.ok(['browser', 'shared', 'exclusive'].includes(mode))
  let output = outputs[0]
  assert.ok(output && (!mdx || models) && (!neural || (models && stems)))
  const dir = mkdtempSync(join(tmpdir(), 'lightmusic-mix-test-'))
  let app, release
  try {
    release = await reserveAudioOutput()
    if (models) {
      mkdirSync(join(dir, 'AutoMix'))
      for (const file of [
        'beat_this.onnx',
        'mel-filterbank.bin',
        ...(neural ? ['htdemucs-wgsl.bin'] : []),
        ...(mdx ? ['UVR-MDX-NET-Voc_FT.onnx'] : [])
      ])
        copyFileSync(join(models, file), join(dir, 'AutoMix', file))
    }
    const tracks = await Promise.all(
      rows.map(async (r, i) => {
        const id = createHash('sha256').update(String(i)).digest('hex')
        const info = (await parseFile(r.path, { skipCovers: true })).format
        const ext = /wave|wav/i.test(info.container)
          ? 'wav'
          : /flac/i.test(info.container)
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
          output,
          mixStems: stems,
          mixNeural: neural,
          mixVocalModel: mdx,
          mode: 102,
          volume: 0.35,
          preload: true,
          autoResume: false,
          skipFailed: false,
          autoSwitch: false,
          autoUpgrade: false,
          transition: 'automix',
          mixBeatModel: !!models,
          mixGpu: options.gpu ?? true,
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
    if (outputs.some((mode) => mode !== 'browser'))
      await app.evaluate(({ ipcMain }) => {
        globalThis.mixBlocks = []
        ipcMain.prependListener('pcm', (_event, _token, rate, bytes) => {
          const data = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
          let power = 0,
            peak = 0
          for (const value of data) {
            peak = Math.max(peak, Math.abs(value))
            power += value * value
          }
          globalThis.mixBlocks.push([data.length / (2 * rate), Math.sqrt(power / data.length), peak])
          bytes.fill(0)
        })
      })
    const w = await app.firstWindow()
    await w.waitForSelector('main')
    await w.addInitScript(() => {
      const original = AudioNode.prototype.connect,
        create = AudioContext.prototype.createMediaElementSource
      window.trace = { frames: [], decks: [], waiting: 0, stems: 0, neural: 0, failures: 0, peak: 0 }
      window.trace.stamp = (plan) =>
        plan &&
        [plan.kind, plan.exit, plan.entry, plan.seconds, plan.rate, plan.pivot, plan.lead ?? 0].join('/')
      const WorkerCtor = window.Worker
      window.Worker = class extends WorkerCtor {
        postMessage(data, ...args) {
          if (data?.plan && data?.weights && data?.pcm) {
            const key = window.trace.stamp(data.plan)
            this.addEventListener(
              'message',
              ({ data }) => {
                if (data?.length === 2) window.trace.ready = key
              },
              { once: true }
            )
          }
          return super.postMessage(data, ...args)
        }
      }
      const Processor = window.AudioWorkletNode
      window.AudioWorkletNode = class extends Processor {
        constructor(ctx, name, options) {
          super(ctx, name, options)
          if (name === 'light-stems') {
            window.trace.stems++
            if (options.processorOptions.neural) window.trace.neural++
            this.addEventListener('processorerror', () => window.trace.failures++)
          }
        }
      }
      AudioContext.prototype.createMediaElementSource = function (el) {
        window.trace.decks.push(el)
        el.addEventListener('waiting', () => window.trace.waiting++)
        return create.call(this, el)
      }
      const measured = new WeakSet()
      AudioNode.prototype.connect = function (dest, ...args) {
        if (dest instanceof AudioDestinationNode && this instanceof GainNode && !measured.has(this)) {
          // Switching back from WASAPI reconnects this same node.
          measured.add(this)
          const probe = this.context.createScriptProcessor(512, 2, 1)
          window.trace.probe = probe
          probe.onaudioprocess = (e) => {
            let p = 0,
              peak = 0
            for (let channel = 0; channel < 2; channel++)
              for (const x of e.inputBuffer.getChannelData(channel)) {
                p += x * x
                peak = Math.max(peak, Math.abs(x))
              }
            window.trace.peak = Math.max(window.trace.peak, peak)
            window.trace.frames.push([
              performance.now() / 1000,
              Math.sqrt(p / (2 * e.inputBuffer.length)),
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
    if (pcm)
      await w.evaluate(() => {
        const media = HTMLMediaElement.prototype
        const src = Object.getOwnPropertyDescriptor(media, 'src')
        Object.defineProperty(media, 'src', {
          ...src,
          set(value) {
            src.set.call(
              this,
              String(value).startsWith('light://media/') ? 'data:audio/wav,invalid' : value
            )
          }
        })
      })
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
            output: s.prefs.output,
            fallback: s.outputFallback,
            gpu: s.mixDevices?.map((d) => d.index)
          }
        })
        if (s.output !== output || s.fallback || s.error || Date.now() - start > timeout)
          throw Error(
            'Playback ' +
              JSON.stringify({
                output: s.output,
                fallback: s.fallback,
                time: s.t,
                decks: s.decks,
                status: s.view?.status,
                models: s.view?.models,
                error: !!s.error
              })
          )
        if (await fn(s)) return s
        await w.waitForTimeout(39)
      }
    }
    const results = []
    for (const [i, j] of pairs)
      for (const mode of outputs) {
        if (output !== mode) {
          output = mode
          await send({ type: 'settings', patch: { output } })
          await w.waitForFunction(
            (mode) => window.light.initial().then((s) => s.prefs.output === mode),
            mode
          )
        }
        await w.evaluate(() => {
          window.trace.stems = window.trace.neural = window.trace.failures = 0
          window.trace.ready = ''
        })
        await send({ type: 'play', ids: [ids[i], ids[j]], index: 0 })
        const first = await wait(
          async (s) => {
            // During preflight only, keep very short clips alive while CPU
            // inference finishes. Clear all probe history before the measured run.
            if (
              (mdx && !s.view?.models?.includes('MDX-Net')) ||
              (neural &&
                (!s.view?.providers?.every(Boolean) ||
                  !(await w.evaluate(
                    (plan) => window.trace.ready === window.trace.stamp(plan),
                    s.view?.plan
                  ))))
            ) {
              if (s.t > 8) await send({ type: 'seek', session: s.id, time: 0.4 })
              return false
            }
            return s.t > 0.3 && s.view?.plan && (!models || s.view.providers?.every(Boolean))
          },
          mdx ? 100000 : 38000
        )
        const { plan, providers } = first.view
        if (pcm)
          await w.waitForFunction(
            () => window.trace.decks.filter((el) => el.currentSrc.startsWith('light://pcm/')).length === 2,
            null,
            { timeout: 5500 }
          )
        if (stems && mdx && plan.seconds > 0)
          assert.ok(
            plan.stems?.every((s) => /[0-9a-f]{9}/.test(s)),
            'missing vocal mask'
          )
        if (process.env.LIGHTMUSIC_TEST_PROVIDER)
          assert.deepEqual(providers, Array(2).fill(process.env.LIGHTMUSIC_TEST_PROVIDER))
        console.log(
          'plan',
          i,
          j,
          first.gpu,
          first.lyrics,
          first.view.models,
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
          window.trace.waiting = window.trace.peak = 0
        })
        if (output !== 'browser')
          await app.evaluate(() => {
            globalThis.mixBlocks = []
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
        const { frames, waiting, processors, failures, peak, rate } = await w.evaluate(() => ({
          rate: window.trace.probe.context.sampleRate,
          processors: window.trace.stems,
          failures: window.trace.failures,
          peak: window.trace.peak,
          frames: window.trace.frames,
          waiting: window.trace.waiting
        }))
        let quiet = 0,
          silence = 0,
          gap = 0,
          previous = 0
        // Main-thread audio callbacks may share a timestamp. Validate the
        // number of actual frames against the elapsed capture window.
        const recorded = (frames.length * 512) / rate
        const elapsed = frames.at(-1)[0] - frames[0][0]
        assert.ok(
          Math.abs(recorded - elapsed) < Math.max(0.15, 0.1 * elapsed),
          'duplicate or incomplete PCM capture'
        )
        const drift = []
        for (const [t, rms, ...clocks] of frames) {
          if (previous) {
            gap = Math.max(gap, t - previous)
          }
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
        let level = peak,
          quietMs = 0,
          duration = 0
        if (output !== 'browser') {
          level = silence = 0
          const blocks = await app.evaluate(() => globalThis.mixBlocks)
          for (const [seconds, rms, blockPeak] of blocks) {
            duration += seconds
            level = Math.max(level, blockPeak)
            quietMs = rms < 0.00001 ? quietMs + seconds * 1000 : 0
            silence = Math.max(silence, quietMs)
          }
          assert.ok(duration >= plan.seconds * 0.85, 'insufficient native PCM')
        }
        assert.ok(Number.isFinite(level) && level > 0 && level <= 1, 'invalid PCM peak')
        if (stems && plan.stems) assert.ok(processors === 2 && !failures, 'missing stem processing')
        const banks = await w.evaluate(() => window.trace.neural)
        if (neural) assert.equal(banks, 2, 'both decks must use the neural filters')
        const metric = {
          banks,
          output,
          pcm,
          processors,
          peak: +level.toFixed(4),
          i,
          j,
          kind: plan.kind,
          ms: Math.round(1000 * plan.seconds),
          rate: plan.rate,
          waiting,
          back: Math.round(back * 1000),
          incoming: Math.round(incoming * 1000),
          silence: output !== 'browser' ? Math.round(silence) : Math.round((silence * 512 * 1000) / rate),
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
