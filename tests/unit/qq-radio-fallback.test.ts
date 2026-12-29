import { afterEach, expect, it, vi } from 'vitest'
import { discover } from '../../src/services/catalogue/discover'
import type { Row } from '../../src/services/catalogue/catalogue'

const song = { mid: 'radioSong', title: '夏日海风', singer: [{ name: '海风' }] }
const publicBatch = { code: 0, subcode: 0, default: 0, data: [song] }
const empty = { code: 700000, data: { id: 101, tracks: null } }
const radio = (id: string, page = 1, signal = new AbortController().signal) =>
  discover('radioId', id, page, signal, 'QQ')

function mock(primary: Row, fallback: Row = publicBatch, cancel?: AbortController) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    if (url.hostname === 'c.y.qq.com') {
      expect(url.pathname).toBe('/v8/fcg-bin/fcg_v8_radiosonglist.fcg')
      calls.push('v8:' + url.searchParams.get('labelid'))
      return Response.json(fallback)
    }
    const { method, param } = JSON.parse(url.searchParams.get('data')!).req
    if (method === 'GetRadiolist') {
      calls.push(method)
      const list = [
        { id: 99, title: '猜你喜欢' },
        { id: 101, title: '随心听' },
        { id: 567, title: '抖音神曲' }
      ]
      cancel?.abort()
      return Response.json({ code: 0, req: { code: 0, data: { radio_list: [{ title: '热门', list }] } } })
    }
    expect(method).toBe('get_radio_track')
    calls.push('mix:' + param.id)
    return Response.json({ code: 0, req: primary })
  })
  return calls
}

afterEach(() => vi.unstubAllGlobals())

it('recovers a listed QQ station on 700000 and never requests a second mix for page two', async () => {
  const calls = mock(empty)
  expect(await radio('101')).toMatchObject({
    songs: [{ source: 'QQ', remote: { id: song.mid } }],
    more: false,
    total: 1
  })
  expect((await radio('101', 2)).songs).toEqual([])
  expect(calls).toEqual(['mix:101', 'GetRadiolist', 'v8:101'])
})

it('keeps a healthy primary mix and rejects unrelated station IDs before fallback', async () => {
  const calls = mock({ code: 0, data: { id: 567, tracks: [song] } })
  expect((await radio('567')).songs).toHaveLength(1)
  await expect(radio('101')).rejects.toThrow('schema id')
  await expect(radio('9007199254740993')).rejects.toThrow('id')
  expect(calls).toEqual(['mix:567', 'mix:101'])
})

it('does not substitute public results for a restricted, personal or unlisted station', async () => {
  const denied = mock({ code: 22001 })
  await expect(radio('101')).rejects.toThrow('schema 22001')
  expect(denied).toEqual(['mix:101'])
  const calls = mock(empty)
  await expect(radio('99')).rejects.toThrow('QQ radio empty')
  await expect(radio('777')).rejects.toThrow('catalogue missing')
  expect(calls).toEqual(['mix:99', 'mix:777', 'GetRadiolist'])
})

it.each([{ default: 1 }, { data: [] }, { data: null }, { code: 1 }, { subcode: 1 }])(
  'rejects default or unavailable batches %j',
  async (change) => {
    mock(empty, { ...publicBatch, ...change })
    await expect(radio('101')).rejects.toThrow('QQ radio empty')
  }
)

it.each([{ labelid: 567 }, { id: 567 }, { labelid: 101, id: 567 }])(
  'rejects conflicting IDs %j',
  async (ids) => {
    mock(empty, { ...publicBatch, ...ids })
    await expect(radio('101')).rejects.toThrow('schema id')
  }
)

it('stops before the alternate directory if the lookup is cancelled', async () => {
  const controller = new AbortController()
  const calls = mock(empty, publicBatch, controller)
  await expect(radio('101', 1, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(calls).toEqual(['mix:101', 'GetRadiolist'])
})
