import { expect, it, vi } from 'vitest'
import { chooseRendition } from '../../src/core/playbackChoice'
import { createRenditionPicker } from '../../src/main/playback/renditionPicker'
import { EmptyMediaLink, NotAvailable } from '../../src/services/media/mediaPolicy'
import { remoteTrack } from '../../src/services/media/remote'
import { empty, type Prefs } from '../../src/shared/model'

const { read } = vi.hoisted(() => ({ read: vi.fn() }))
vi.mock('../../src/main/playback/playbackStream', () => ({ playbackStream: read }))
vi.mock('../../src/main/library/library', () => ({ publicInfo: vi.fn() }))

const track = remoteTrack('NC', '32', '测试录音', '歌手', '发行版', 4)[0]
const low = 'MP3 · ≈128 kbps'
function scenario(error: Error) {
  const s = empty()
  const calls: unknown[] = []
  read.mockImplementation(async (_track, _range, _signal, prefs: Prefs) => {
    calls.push(prefs.playQuality)
    if (prefs.playQuality !== 320000) throw error
    return new Response(null, { headers: { 'content-type': 'audio/mpeg', 'content-length': '160000' } })
  })
  const picker = createRenditionPicker({
    s, lookup: () => undefined, getReplacement: () => undefined,
    playbackPrefs: (level) => ({ ...s.prefs, playQuality: level ?? 999000 }), beforeOpen() {}
  })
  return { calls, ...picker }
}

it.each([new EmptyMediaLink(), Error('HTTP 404'), Error('HTTP 410')])(
  '一个档位缺失时换源和预加载仍保留同一录音的其他档位 %s', async error => {
    for (const upgrade of [true, false]) {
      const { probeRecording } = scenario(error)
      const choice = await chooseRendition(
        [track], 999000, AbortSignal.timeout(5000), probeRecording, upgrade, upgrade ? low : undefined
      )
      expect(choice).toEqual({ track, request: 320000 })
    }
  }
)
it.each([new NotAvailable('preview'), new NotAvailable('login'), new NotAvailable(), Error('HTTP 403')])(
  '拒绝和试听不能作为缺档重试 %s', async error => {
    const { calls, probeRecording } = scenario(error)
    expect(await chooseRendition([track], 999000, AbortSignal.timeout(5000), probeRecording, true, low))
      .toBeUndefined()
    expect(calls).toEqual([999000])
  }
)
it('单档超时仍可取得 HQ，用户取消则不得再换档', async () => {
  const error = new DOMException('单档超时', 'TimeoutError')
  const { probeRecording } = scenario(error)
  expect(await chooseRendition([track], 999000, AbortSignal.timeout(5000), probeRecording, true, low))
    .toEqual({ track, request: 320000 })
  const control = new AbortController()
  read.mockImplementationOnce(async () => {
    control.abort()
    throw error
  })
  await expect(probeRecording(track, control.signal, 999000)).rejects.toMatchObject({ name: 'AbortError' })
})

it('手选版本的空地址仍直接报告错误', async () => {
  const error = new EmptyMediaLink()
  await expect(scenario(error).probeStream(track, AbortSignal.timeout(5000), 999000)).rejects.toBe(error)
})
