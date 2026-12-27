import { afterEach, expect, it, vi } from 'vitest'
import { AmllSearch } from '../../src/services/lyrics/amllSearch'
import { commandSchema } from '../../src/main/commands'

const entry = { id: 12, musicNames: ['Fixture'], artistNames: ['Someone'], albumNames: ['Test'],
  ncmMusicIds: ['88'], qqMusicIds: ['qmid'], format: 'ttml',
  lyrics: '<tt><body><div><p begin="00:00:01.000" end="00:00:02.000">Test</p></div></body></tt>' }
const make = (data: unknown) => Response.json({ status: 200, data })
const signal = new AbortController().signal
afterEach(() => vi.unstubAllGlobals())
it('distinguishes exact platform hits, scopes a cache to the panel and refuses stale or altered identities', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(make(entry)).mockResolvedValueOnce(make(entry))
    .mockResolvedValueOnce(make({...entry, id: 13, qqMusicIds: ['88'], ncmMusicIds: []}))
  vi.stubGlobal('fetch',fetch)
  const db = new AmllSearch()
  const { matches } = await db.find('NC:88',signal)
  const hit = matches[0]
  expect(hit.identity).toBe('NC:88')
  expect((await db.select(hit.key,signal))[0].text).toBe('Test')
  await db.find('NC:88',signal)
  expect(fetch).toHaveBeenCalledTimes(1)
  await expect(db.select(hit.key,signal)).rejects.toThrow()
  await expect(db.find('QQ:88',signal)).rejects.toThrow()
  const qq = (await db.find('QQ:88',signal)).matches[0]
  expect(qq).toMatchObject({ identity:'QQ:88',id:13 })
  expect(fetch.mock.calls[0][0]).toBe('https://api.amll.dev/v1/lyrics/get?ncmMusicId=88')
  expect(fetch.mock.calls[2][0]).toBe('https://api.amll.dev/v1/lyrics/get?qqMusicId=88')
  expect(fetch.mock.calls[0][1]).toMatchObject({redirect:'error',credentials:'omit'})
  db.clear()
  await expect(db.select(qq.key,signal)).rejects.toThrow()
})
it('retains different editions of the same title and only loads by the selected database key', async () => {
  const other = { ...entry, id: 13, albumNames:['Other'] }
  const fetch = vi.fn().mockResolvedValueOnce(make({items:[entry,entry,other],pagination:{hasMore:true}}))
    .mockResolvedValueOnce(make(other)).mockResolvedValueOnce(make(other))
  vi.stubGlobal('fetch',fetch)
  const db = new AmllSearch()
  const response = await db.find('Fixture Someone',signal)
  expect(response).toMatchObject({count:2,partial:true})
  expect(JSON.stringify(response)).not.toContain('<tt>')
  const rows = await db.select(response.matches[1].key,signal)
  expect(rows[0].documentMeta?.song?.album).toBe('Other')
  expect(fetch.mock.calls[1][0]).toBe('https://api.amll.dev/v1/lyrics/get?id=13')
  await expect(db.select(response.matches[0].key,signal)).rejects.toThrow()
})
it('does not transmit blank queries, paths or arbitrary URLs and bounds untrusted results',async()=>{
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null,{status:404}))
    .mockResolvedValueOnce(new Response(null,{status:429})).mockResolvedValueOnce(new Response('x'.repeat(1000001)))
    .mockRejectedValueOnce(new DOMException('time','TimeoutError'))
  vi.stubGlobal('fetch', fetch)
  const db = new AmllSearch()
  for (const value of [' ','/folder/title','https://invalid.example','QQ:!!','C:\\private','x'.repeat(257)])
    await expect(db.find(value,signal)).rejects.toThrow()
  await expect(db.find('fixture',AbortSignal.abort())).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
  expect((await db.find('NC:1',signal)).matches).toEqual([])
  for(let n=0;n<3;n++) await expect(db.find('fixture',signal)).rejects.toThrow()
  expect(commandSchema.safeParse({type:'offlineLyrics',action:'online',keyword:'valid',url:'other'}).success).toBe(false)
  expect(commandSchema.safeParse({type:'offlineLyrics',action:'onlineSelect',key:'free text'}).success).toBe(false)
})
