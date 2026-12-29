import { useEffect, useRef } from 'react'
import { media } from '../../audio/audio'
import { playbackTiming } from '../../audio/outputTiming'
import { energyProfile, referenceByteLimit, referenceDurationLimit, slowAlignment } from './slowAlignment'

async function readAudio(response: Response, signal: AbortSignal) {
  if (!response.ok || !response.body) return
  const reader = response.body.getReader()
  const parts: ArrayBuffer[] = []
  let length = 0
  try {
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > referenceByteLimit) return
      parts.push(Uint8Array.from(value).buffer)
    }
    return new Blob(parts).arrayBuffer()
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}

// 只给本地真实逐字歌词提供校时。失败、换源、暂停和跳转都回到媒体时钟。
export function useLocalReference(id: string | undefined, session: number) {
  const alignment = useRef<ReturnType<typeof slowAlignment> | undefined>(undefined)
  useEffect(() => {
    if (!id) return
    const input = playbackTiming()?.input
    if (!input) return
    const sourceNode = input
    const player = media
    const controller = new AbortController()
    const { signal } = controller
    let pending: ReturnType<typeof setTimeout> | undefined
    let requested = false
    let meter: AnalyserNode | undefined
    const source = player.currentSrc
    const valid = () => !signal.aborted && media === player && player.currentSrc === source &&
      source.startsWith('light://media/' + id + '?') && playbackTiming()?.input === sourceNode
    async function load() {
      if (!valid() || !player.preservesPitch || player.playbackRate >= 1 ||
        !(player.duration > 0 && player.duration <= referenceDurationLimit)) return
      requested = true
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(10000)])
      const response = await fetch(source, { signal: timeout })
      const bytes = await readAudio(response, timeout)
      if (!bytes || !valid()) return
      const audio = await new OfflineAudioContext(1, 1, 11025).decodeAudioData(bytes)
      if (!valid() || audio.numberOfChannels > 2 || Math.abs(audio.duration - player.duration) > 0.05) return
      const left = audio.getChannelData(0)
      const right = audio.numberOfChannels === 1 ? left : audio.getChannelData(1)
      const levels = await energyProfile(left, right, audio.sampleRate, signal)
      if (!valid()) return
      const node = sourceNode.context.createAnalyser()
      node.fftSize = 4096
      sourceNode.connect(node)
      meter = node
      const fit = slowAlignment(levels, node)
      alignment.current = {
        reset: fit.reset,
        read(time, rate) {
          if (valid() && player.preservesPitch && rate < 1) return fit.read(time, rate)
          fit.reset()
          return 0
        }
      }
    }
    const schedule = () => {
      alignment.current?.reset()
      if (requested || pending || player.paused) return
      pending = setTimeout(() => { pending = undefined; void load().catch(() => undefined) }, 400)
    }
    for (const event of ['playing', 'ratechange', 'loadedmetadata', 'canplay'])
      player.addEventListener(event, schedule, { signal })
    schedule()
    return () => {
      if (pending) clearTimeout(pending)
      controller.abort()
      if (meter) sourceNode.disconnect(meter)
      alignment.current = undefined
    }
  }, [id, session])
  return alignment
}
