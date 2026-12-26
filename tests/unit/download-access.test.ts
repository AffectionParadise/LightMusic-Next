import { afterEach, expect, it, vi } from 'vitest'
import { sameDownloadFile } from '../../src/services/media/downloadAccess'
import { remoteTrack } from '../../src/services/media/remote'
import { checkAudioAccess, checkCatalogue, checkVideoAccess, NotAvailable } from '../../src/services/media/mediaPolicy'
import { deliveredSource, mediaIssue, qualityLabel, stream } from '../../src/services/online'
import { deniesTrackDownload, playbackRestricted } from '../../src/shared/access'
import { songChannels } from '../../src/shared/sources'

afterEach(() => vi.unstubAllGlobals())

it.each(['play', 'download'] as const)('rejects trial media for %s before opening the file', purpose => {
  for (const flag of [
    { trial_url: 'sample' }, { is_trial: '1' }, { freeTrialInfo: { start: 0, end: 30 } },
    { trialInfo: { length: 15 } }, { is_free_part: true }, { previewOnly: 1 }, { is_ugc_pay_preview: 1 }
  ]) {
    const reason = new NotAvailable('preview')
    for (const check of [
      () => checkAudioAccess(purpose, {}, flag),
      () => checkAudioAccess(purpose, flag, {}),
      () => checkVideoAccess(flag, purpose)
    ]) expect(check).toThrow(expect.objectContaining({ detail: reason.detail }))
    expect(mediaIssue(reason, false)).toContain('试听片段')
    expect(mediaIssue(reason, true)).toContain('preview')
  }
  expect(() => checkAudioAccess(purpose, { isTrial: 0, freeTrialInfo: 'false', trial_url: '' })).not.toThrow()
  expect(() => checkAudioAccess(purpose, { isDrm: 1 })).toThrow(expect.objectContaining({ detail: 'unavailable' }))
})

const legacy = {
  payPlay: '1111',
  payDown: '1111',
  download: '0',
  canDownload: false,
  allowDownload: false,
  onlyVipPlay: true,
  onlyVipDownload: true,
  privilege: 10,
  fee: 1,
  isPaid: true,
  isVip: 1,
  payType: 2,
  needPay: true,
  publicHash: 'old',
  downloadRates: []
}
it.each([...new Set([...songChannels, 'ME', 'XM'])])(
  'ignores saved catalogue flags for %s without confusing a different file with this one',
  (source) => {
    const t = remoteTrack(source, '42', '小熊', '金志文', '小熊', 228)[0]
    Object.assign(t.remote!, legacy)
    const proof = { source, id: '42', seconds: 228 }
    expect(playbackRestricted(t)).toBe(false)
    expect(deniesTrackDownload(t)).toBe(false)
    expect(() => checkCatalogue(t, 'play')).not.toThrow()
    expect(() => checkCatalogue(t, 'download')).not.toThrow()
    // KuGou and QQ require a fresh download decision even when playback used the same file.
    expect(sameDownloadFile(t, proof)).toBe(source !== 'KG' && source !== 'QQ')
    for (const override of [{ id: '43' }, { source: 'other' }, { seconds: 248 }])
      expect(sameDownloadFile(t, { ...proof, ...override })).toBe(false)
    for (const invalid of [{ suggestion: true }, { isTrial: true }, { previewOnly: 1 }, { isDrm: true }])
      expect(sameDownloadFile({ ...t, remote: { ...t.remote, ...invalid } }, proof)).toBe(false)
    expect(t.remote).toMatchObject(legacy)
  }
)

it('checks QQ download permission again after a matching full playback at the same bitrate', async () => {
  const t = remoteTrack('QQ', 'sampleMid', 'Track', 'Artist', '', 59)[0]
  t.remote!.mediaMid = 'mediaMid'
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const host = new URL(url).hostname
    calls.push(host)
    if (host === 'u.y.qq.com')
      return Response.json({
        code: 0,
        req: {
          code: 0,
          data: {
            sip: ['https://a.qqmusic.qq.com/'],
            midurlinfo: [{ songmid: 'sampleMid', result: 0, purl: 'song.mp3', duration: 59 }]
          }
        }
      })
    return new Response('ID3sample', { headers: { 'content-type': 'audio/mpeg' } })
  })
  const signal = AbortSignal.timeout(3000)
  await (await stream(t, null, signal, 128000, 'play', true)).body?.cancel()
  await expect(stream(t, null, signal, 128000, 'download')).rejects.toMatchObject({ detail: 'audio-download' })
  expect(calls).toEqual(['u.y.qq.com', 'a.qqmusic.qq.com', 'u.y.qq.com'])
})

it.each(['cold', 'playing', 'resume', 'denied', 'preview'])(
  'requests the original Kuwo file for 小熊 without a catalogue lookup (%s)',
  async (mode) => {
    const t = remoteTrack('KW', '676689898', '小熊 (依然依然)', '金志文', '小熊 (依然依然)', 228)[0]
    Object.assign(t.remote!, { payPlay: '1100', payDown: '1111', download: '0' })
    const signal = AbortSignal.timeout(4000)
    const requests: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL, options: RequestInit) => {
      const url = new URL(input)
      requests.push(url.hostname)
      if (url.hostname === 'mobi.kuwo.cn') {
        expect(url.searchParams.get('br')).toBe('320kmp3')
        expect(url.searchParams.get('rid')).toBe('676689898')
        return Response.json({
          code: 200,
          data: {
            rid: '676689898',
            duration: 228,
            bitrate: 320,
            url: 'https://cdn.kuwo.cn/song.mp3',
            canDownload: mode !== 'denied',
            isTrial: mode === 'preview'
          }
        })
      }
      const range = new Headers(options.headers).get('range')
      const offset = range === 'bytes=1024-' ? 1024 : 0
      const bytes = 228 * 40000
      const body = Buffer.alloc(bytes - offset)
      body.write('ID3')
      return new Response(body, {
        status: range ? 206 : 200,
        headers: {
          'content-type': 'audio/mpeg',
          'content-length': String(body.length),
          ...(range ? { 'content-range': 'bytes ' + offset + '-' + (bytes - 1) + '/' + bytes } : {})
        }
      })
    })
    if (mode === 'playing')
      await (await stream(t, 'bytes=0-', signal, 320000, 'play', true, true)).body?.cancel()
    const pending = stream(
      t,
      mode === 'resume' ? 'bytes=1024-' : null,
      signal,
      320000,
      'download',
      false,
      true
    )
    if (mode === 'denied' || mode === 'preview') {
      await expect(pending).rejects.toBeInstanceOf(NotAvailable)
      expect(requests).toEqual(['mobi.kuwo.cn'])
      return
    }
    const result = await pending
    expect(deliveredSource(t, result)).toBe('KW')
    if (mode === 'resume') expect(result.status).toBe(206)
    else expect(qualityLabel(t, result)).toContain('320 kbps')
    await result.body?.cancel()
    expect(requests).toEqual([
      'mobi.kuwo.cn',
      'cdn.kuwo.cn',
      ...(mode === 'playing' ? ['cdn.kuwo.cn'] : [])
    ])
  }
)
