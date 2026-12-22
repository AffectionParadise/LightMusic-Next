import { afterEach, expect, it, vi } from 'vitest'
import { downloadReference } from '../../src/services/media/downloadReference'
import { remoteTrack } from '../../src/services/media/remote'

afterEach(() => vi.unstubAllGlobals())

const track = (source = 'HF') => remoteTrack(source, '18140', '海阔天空', 'BEYOND')[0]
const original = { rid: 6764030, name: '海阔天空', artist: 'Beyond', album: '专辑', duration: 322 }
const page = '<div class="abc-splayer-player" data-type="kuwo" data-href="6764030"></div>'
const signal = () => new AbortController().signal

it.each(['HF', 'GG'])('uses the current Kuwo player of %s only for comparison', async (src) => {
  const t = track(src)
  let changed = false
  const request = vi.fn(async (input: string) => {
    const u = new URL(input)
    if (u.hostname.startsWith('www.'))
      return new Response(changed ? page.replace('6764030', '5886682') : page)
    const data = changed ? { ...original, rid: 5886682, album: '其他版本', duration: 324 } : original
    return Response.json({ code: 200, data: { ...data, url: 'https://invalid.example/' } })
  })
  vi.stubGlobal('fetch', request)
  const onEmbedded = vi.fn()
  const first = await downloadReference(t, signal(), onEmbedded)
  expect(onEmbedded).toHaveBeenCalledWith(expect.objectContaining({
    source: 'KW', album: '专辑', remote: expect.objectContaining({ id: '6764030' })
  }))
  expect(JSON.stringify(onEmbedded.mock.calls)).not.toContain('invalid.example')
  expect(first).toMatchObject({ id: t.id, source: src, album: '专辑', duration: 322 })
  expect(first.remote).toEqual(t.remote)
  expect(first.remote?.id).toBe('18140')
  expect(t.album).toBe('')
  expect(t.duration).toBe(0)
  changed = true
  expect(await downloadReference(t, signal())).toMatchObject({ album: '其他版本', duration: 324 })
  expect(request.mock.calls.map(([url]) => new URL(url).searchParams.get('mid'))).toEqual([
    null,
    '6764030',
    null,
    '5886682'
  ])
})

it.each([
  { rid: 4321 },
  { musicrid: 'MUSIC_4321' },
  { name: '海阔天空 (Live)' },
  { artist: '其他人' },
  { duration: 0 },
  { album: '' },
  { canDownload: false }
])('does not infer forum metadata from conflicting or incomplete data %j', async (patch) => {
  const t = track()
  vi.stubGlobal('fetch', async (input: string) =>
    new URL(input).hostname.startsWith('www.')
      ? new Response(page)
      : Response.json({ code: 200, data: { ...original, ...patch } })
  )
  expect(await downloadReference(t, signal())).toBe(t)
})

it('does not request extra details for direct, unrelated or blocked downloads and observes cancellation', async () => {
  const request = vi.fn(async () => new Response(page + '<audio controlslist="nodownload"></audio>'))
  vi.stubGlobal('fetch', request)
  const t = track()
  for (const item of [track('KW'), { ...t, duration: 200, album: '另一个版本' }, t])
    expect(await downloadReference(item, signal())).toBe(item)
  expect(request).toHaveBeenCalledOnce()
  const stop = new AbortController()
  stop.abort()
  await expect(downloadReference(t, stop.signal)).rejects.toMatchObject({ name: 'AbortError' })
})
