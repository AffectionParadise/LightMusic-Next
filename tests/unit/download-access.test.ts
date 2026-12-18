import { expect, it, vi } from 'vitest'
import { currentDownload } from '../../src/services/media/downloadAccess'
import { remoteTrack } from '../../src/services/media/remote'
import { checkCatalogue } from '../../src/services/media/mediaPolicy'

it.each(['KW', 'QQ'])(
  'only refreshes stale %s tier hints on affirmative same-ID download decisions',
  async (source) => {
    const t = remoteTrack(source, '42', '小熊', '金志文', '小熊', 228)[0]
    t.remote = { ...t.remote, payDown: source === 'KW' ? '1111' : 1, download: 0, releaseId: '77' }
    const hit = {
      ...t,
      remote: { ...t.remote, download: 1, payDown: source === 'KW' ? '1100' : 0, publicDownloadMid: '42' }
    }
    const s = AbortSignal.timeout(5000)
    expect(() => checkCatalogue(t, 'download')).toThrow()
    const updated = await currentDownload(t, s, async () => [hit])
    expect(() => checkCatalogue(updated, 'download')).not.toThrow()
    const missingRelease = { ...t, remote: { ...t.remote, releaseId: '0' } }
    const verified = await currentDownload(missingRelease, s, async () => [hit])
    expect(() => checkCatalogue(verified, 'download')).not.toThrow()
    expect(() => checkCatalogue(t, 'download')).toThrow()
    for (const override of [
      { id: '43' },
      { releaseId: '88' },
      { previewOnly: 1 },
      { suggestion: true },
      { canDownload: false },
      { payDown: 1 }
    ]) {
      expect(
        await currentDownload(t, s, async () => [{ ...hit, remote: { ...hit.remote, ...override } }])
      ).toBe(t)
    }
    expect(await currentDownload(t, s, async () => [{ ...hit, duration: 248 }])).toBe(t)
    const lookup = vi.fn(async () => [hit])
    await currentDownload({ ...t, remote: { ...t.remote, forbidDownload: 1 } }, s, lookup)
    expect(lookup).not.toHaveBeenCalled()
  }
)
