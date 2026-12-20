import { afterEach, it, expect, vi } from 'vitest'
import { mediaIssue } from '../../src/services/online'
import { resolveMedia } from '../../src/services/media/mediaSources'
import { miguTrack } from '../../src/services/sources/mg/songs'

afterEach(() => {
  vi.unstubAllGlobals()
})
const resource = {
  copyrightId: '60054701934',
  contentId: '600902000006889322',
  songName: '七里香',
  singer: '周杰伦',
  length: 296
}
const audio = 'https://cdn.migu.cn/test.mp3'
const ok = {
  song: { copyrightId: resource.copyrightId, contentId: resource.contentId, duration: 296 },
  url: audio
}
function install(high: object, metadata = {}, standard: object = ok) {
  const rates: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.pathname.endsWith('resourceinfo.do'))
      return Response.json({ resource: [{ ...resource, ...metadata }] })
    expect(u.searchParams.get('copyrightId')).toBe(resource.copyrightId)
    expect(u.searchParams.get('contentId')).toBe(resource.contentId)
    const rate = u.searchParams.get('toneFlag')!
    rates.push(rate)
    return Response.json({ code: '000000', data: rate === 'PQ' ? standard : high })
  })
  return rates
}
const get = (purpose: 'play' | 'download') =>
  resolveMedia(miguTrack(resource)[0], new AbortController().signal, 320000, purpose)
it.each(['play', 'download'] as const)('explains a membership-only preview on %s', async (purpose) => {
  const rates = install({}, { vipType: '1', auditionsType: '04' })
  await expect(get(purpose)).rejects.toMatchObject({ detail: 'migu-member' })
  expect(rates).toEqual([])
  const fallback = install(
    { cannotCode: '440022' },
    {},
    { cannotCode: '440013', auditionsLength: 60, auditionsStartTime: 80 }
  )
  await expect(
    get(purpose).catch((e) => {
      expect(mediaIssue(e, false)).toContain('会员')
      throw e
    })
  ).rejects.toMatchObject({ detail: 'migu-member' })
  expect(fallback).toEqual(['HQ', 'PQ'])
})
it.each(['440003', '440022'])('verifies the public standard rendition for %s', async (cannotCode) => {
  const rates = install({ cannotCode })
  expect(await get('play')).toBe(audio)
  expect(rates).toEqual(['HQ', 'PQ'])
  install({ cannotCode }, {}, { cannotCode })
  await expect(get('download')).rejects.toMatchObject({ detail: 'migu-login' })
})
it.each([
  { cannotCode: 'unknown' },
  { cannotCode: '440013' },
  { isTrial: 1 },
  { auditionsLength: 60 },
  { auditionsStartTime: 80 },
  { needEncrypt: 1 },
  { ...ok, cannotCode: '440022' },
  { ...ok, song: { ...ok.song, contentId: 'other' } },
  { ...ok, song: { ...ok.song, freeListenType: 1 } }
])('never promotes a preview or conflicting reply to a full recording %j', async (reply) => {
  const rates = install(reply)
  await expect(get('download')).rejects.toThrow()
  expect(rates).toEqual(['HQ'])
})
