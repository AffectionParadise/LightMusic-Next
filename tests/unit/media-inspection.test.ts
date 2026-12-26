import { it, expect } from 'vitest'
import { remoteTrack } from '../../src/services/media/remote'
import { detectMedia, hasMediaPrefix, mp3PlaybackBody, rememberDelivery, qualityLabel } from '../../src/services/media/mediaInspection'
import { preferLosslessStream } from '../../src/services/online'
import { flacPrefix } from '../helpers/media-header'

function partial(bytes: Uint8Array<ArrayBuffer>, size: number, type: string, offset = 0) {
  return new Response(bytes, {
    status: 206,
    headers: {
      'content-type': type,
      'content-range': 'bytes ' + offset + '-' + (offset + bytes.length - 1) + '/' + size
    }
  })
}
const size = 2880000
const mp3 = () => {
  const bytes = Buffer.alloc(16384)
  for (let i = 0; i + 4 < bytes.length; i += 417) bytes.writeUInt32BE(0xfffb9064, i)
  return new Uint8Array(bytes)
}

function taggedMp3(version: number) {
  const data = Buffer.alloc(100000)
  data.set([73, 68, 51, version, 0, 0, 0, 5, 0, 0]) // 81920 tag bytes
  data.write('TIT2', 10)
  data.writeUInt32BE(4, 14)
  data.write('APIC', 20) // Part of the title, not a frame.
  data.write('APIC', 24)
  data.writeUInt32BE(version === 4 ? 0x040000 : 65536, 28)
  data.fill(0x45, 34, 34 + 65536)
  data.set(mp3(), 81930)
  return data
}

it.each([3, 4])('isolates an ID3v2.%i picture from the decoder without editing shared bytes or shifting ranges', async version => {
  const data = taggedMp3(version)
  const raw = Buffer.from(data)
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of [data.subarray(0, 5), data.subarray(5, 25), data.subarray(25)]) controller.enqueue(part)
      controller.close()
    }
  })
  const response = await detectMedia(new Response(body, {
    headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(data.length) }
  }), false, true)
  const link = {}
  rememberDelivery(response, link)
  const decoded = Buffer.from(await new Response(mp3PlaybackBody(response, response.body!)).arrayBuffer())
  expect(data.equals(raw)).toBe(true)
  raw.write('XAPC', 24)
  expect(decoded.equals(raw)).toBe(true)
  const seek = rememberDelivery(partial(new Uint8Array(data.subarray(65536)), data.length, 'audio/mpeg', 65536), link)
  expect(mp3PlaybackBody(seek, seek.body!)).toBe(seek.body)
  await seek.body!.cancel()
})

it('starts playback before the whole picture arrives and cancels the upstream read on seek', async () => {
  const data = taggedMp3(3)
  let onCancel!: (reason: unknown) => void
  const cancelled = new Promise<unknown>(resolve => { onCancel = resolve })
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data.subarray(0, 65536))
    },
    cancel: onCancel
  })
  const response = await detectMedia(new Response(body, {
    headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(data.length) }
  }), false, true)
  const reader = mp3PlaybackBody(response, response.body!).getReader()
  expect((await reader.read()).value?.byteLength).toBe(65536)
  await reader.cancel('seek')
  await expect(cancelled).resolves.toBe('seek')
})

it.each(['short', 'flags', 'invalid size', 'oversized frame'])('passes through a %s ID3 prefix unchanged', async kind => {
  const data = taggedMp3(4)
  if (kind === 'flags') data[5] = 0x40
  if (kind === 'invalid size') data[29] = 0x80
  if (kind === 'oversized frame') data[29] = 6
  const bytes = new Uint8Array(data.subarray(0, kind === 'short' ? 8192 : data.length))
  const response = await detectMedia(partial(bytes, data.length, 'audio/mpeg'), false, true)
  const decoded = await new Response(mp3PlaybackBody(response, response.body!)).arrayBuffer()
  expect(Buffer.from(decoded).equals(bytes)).toBe(true)
})

it('skips a large cover for MP3 probing and excludes ID3 from the bitrate on playback and seek', async () => {
  const [track] = remoteTrack('FA', '123', 'Title', 'Singer')
  const link = {}
  const tag = new Uint8Array(16384)
  tag.set([73, 68, 51, 3, 0, 0, 0, 10, 18, 30])
  const offset = 166184
  const calls: string[] = []
  const probe = await detectMedia(
    partial(tag, size + offset, 'audio/mpeg'),
    false,
    false,
    track,
    async (range) => {
      calls.push(range)
      return partial(mp3(), size + offset, 'audio/mpeg', offset)
    }
  )
  expect(calls).toEqual(['bytes=166184-182567'])
  expect(track.duration).toBeCloseTo(180)
  expect(qualityLabel(track, rememberDelivery(probe, link))).toBe('MP3 · ≈128 kbps')
  expect(hasMediaPrefix(probe)).toBe(true)
  expect(new Uint8Array(await probe.arrayBuffer())).toEqual(tag)
  const seek = rememberDelivery(partial(mp3(), size + offset, 'audio/flac', offset), link)
  expect(qualityLabel(track, seek)).toBe('MP3 · ≈128 kbps')
  // A newly signed link has no verified prefix. Its raw size includes the
  // artwork and must not replace the player's previously measured quality.
  const renewed = rememberDelivery(partial(mp3(), size + offset, 'audio/mpeg', offset), {})
  expect(qualityLabel(track, renewed)).not.toBe(qualityLabel(track, probe))
  expect(hasMediaPrefix(renewed)).toBe(false)
})
it.each(['Hi-Res', 'Master', 'Atmosphere'] as const)(
  'does not elevate a mislabelled MP3 to %s',
  async (claimed) => {
    const [track] = remoteTrack('NC', '123', 'Title', 'Singer', 'Album', 180)
    const link = {}
    const response = await detectMedia(partial(mp3(), size, 'audio/flac'), false, true, track)
    const delivered = rememberDelivery(response, link, claimed)
    expect(qualityLabel(track, delivered)).toBe('MP3 · ≈128 kbps')
    const mid = rememberDelivery(partial(mp3(), size, 'audio/flac', 256), link, claimed)
    expect(qualityLabel(track, mid)).toBe('MP3 · ≈128 kbps')
  }
)
it('updates previously confirmed high resolution after a new prefix on the same audio URL', async () => {
  const [track] = remoteTrack('KG', '123', 'Title', 'Singer')
  const link = {}
  const probe = await detectMedia(
    partial(flacPrefix(180, 96000, 24), 36000000, 'audio/mpeg'),
    false,
    true,
    track
  )
  expect(qualityLabel(track, rememberDelivery(probe, link))).toContain('Hi-Res')
  expect(track.duration).toBe(180)
  const low = await detectMedia(partial(mp3(), size, 'audio/mpeg'), false, true, track)
  expect(qualityLabel(track, rememberDelivery(low, link))).toBe('MP3 · ≈128 kbps')
})
it('rejects an invalid FLAC block on non-forum sources', async () => {
  const bytes = flacPrefix()
  bytes[7] = 0
  await expect(detectMedia(partial(bytes, size, 'audio/flac'), false, false)).rejects.toThrow()
})
it('keeps the higher verified fallback when both resolvers downgrade lossless', async () => {
  const [track] = remoteTrack('QQ', '123', 'Title', 'Singer', 'Album', 180)
  const first = { response: partial(mp3(), size, 'audio/mpeg') }
  const other = { response: partial(mp3(), 7200000, 'audio/mpeg') }
  expect(
    await preferLosslessStream(first, 999000, AbortSignal.timeout(2000), async () => other, track)
  ).toBe(other)
  expect(first.response.bodyUsed).toBe(true)
})
