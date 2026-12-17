import { it, expect } from 'vitest'
import { remoteTrack } from '../../src/services/media/remote'
import { detectMedia, rememberDelivery, qualityLabel } from '../../src/services/media/mediaInspection'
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
  expect(new Uint8Array(await probe.arrayBuffer())).toEqual(tag)
  const seek = rememberDelivery(partial(mp3(), size + offset, 'audio/flac', offset), link)
  expect(qualityLabel(track, seek)).toBe('MP3 · ≈128 kbps')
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
