import { useEffect } from 'react'
import { active, type State } from '../../../shared/model'
import { tempoDefaults, type TempoResult } from '../../../shared/foliaDirector'
import { privateMode } from '../../../shared/playHistory'

async function readAudio(response: Response, signal: AbortSignal, max: number) {
  if (!response.ok || !response.body) return
  const reader = response.body.getReader()
  let length = 0
  const parts: Uint8Array<ArrayBuffer>[] = []
  try {
    if (Number(response.headers.get('content-length')) > max) return
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > max) return
      parts.push(value as Uint8Array<ArrayBuffer>)
    }
    return new Blob(parts).arrayBuffer()
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}

export function useStyleTempo(s: State, main: boolean) {
  const session = s.session
  const job = main && !s.privateTrack && !privateMode(s) && s.styleTempo?.session === session ? s.styleTempo.job : undefined
  const { limit, seconds } = s.prefs.foliaDisplay.director?.detection ?? tempoDefaults
  const track = active(s)
  const id = track?.id
  // Let the main decoder establish the actual route and duration first.
  // A provider-owned player has a clock, but never exposes audio bytes.
  const provider = !!s.mePlayback
  const opening = !!track?.source && s.playing && !provider && s.startedSession !== session
  useEffect(() => {
    if (!job || !id || opening) return
    const controller = new AbortController()
    const { signal } = controller
    let worker: Worker | undefined
    const done = (result: TempoResult['result'], bpm?: number, confidence?: number) => {
      if (signal.aborted) return
      stop()
      void window.light.send({ type: 'styleEstimate', session, job, result, bpm, confidence }).catch(() => undefined)
    }
    const timer = setTimeout(() => done('failed'), 30000)
    function stop() {
      clearTimeout(timer)
      controller.abort()
      worker?.terminate()
    }
    async function run() {
      if (provider) return done('offline')
      const r = await fetch('light://media/' + id + '?session=' + session + '&tempo=' + job, { signal })
      if (!r.ok) return done(r.status === 403 ? 'offline' : 'failed')
      const bytes = await readAudio(r,signal,limit * 1024 * 1024)
      if (!bytes) return done('limit')
      signal.throwIfAborted()
      const audio = await new OfflineAudioContext(1,1,11025).decodeAudioData(bytes)
      signal.throwIfAborted()
      const rate = audio.sampleRate
      const start = Math.floor(rate * Math.min(10,Math.max(0,(audio.duration - seconds) / 2)))
      const samples = new Float32Array(Math.min(audio.length - start,seconds * rate))
      for (let ch = 0; ch < audio.numberOfChannels; ch++) {
        const data = audio.getChannelData(ch)
        for (let i = 0; i < samples.length; i++) samples[i] += data[start + i] / audio.numberOfChannels
      }
      worker = new Worker(new URL('./styleTempo.worker.ts',import.meta.url), { type: 'module' })
      worker.onerror = () => done('failed')
      worker.onmessage = ({ data }) => data.bpm == null ? done('noBeat') : done('estimate',data.bpm,data.confidence)
      worker.postMessage({ samples,rate },[samples.buffer])
    }
    void run().catch(() => done('failed'))
    return stop
  }, [job, session, id, limit, seconds, provider, opening])
}
