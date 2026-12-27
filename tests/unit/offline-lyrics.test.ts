import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { unzipSync } from 'fflate'
import { expect, it, vi } from 'vitest'
import { LocalAmllIndex, amllIds, lyricArchive } from '../../src/services/lyrics/offlineLibrary'
import { sidecar } from '../../src/services/lyrics/localLyrics'
import { decodeLyrics } from '../../src/services/lyrics/decodeLyrics'
import { commandSchema } from '../../src/main/commands'
import type { Local } from '../../src/shared/model'

const xml = (id: string, artist: string) => '<tt xmlns:amll="urn:amll"><head><metadata>' +
  '<amll:meta key="musicName" value="Fixture"/><amll:meta key="artists" value="' + artist + '"/>' +
  '<amll:meta key="qqMusicId" value="' + id + '"/></metadata></head><body><div>' +
  '<p begin="00:00:01.000" end="00:00:03.000"><span begin="00:00:01.110" end="00:00:01.750">A</span></p></div></body></tt>'
const track = { title: 'Fixture', artist: 'Test', album: 'Set', duration: 5, id: 'demo', format: 'flac' } as Local
const online = { ...track, source: 'QQ', remote: { id: 'qmid', songId: 88 } }
const signal = () => new AbortController().signal

it('indexes a selected AMLL folder, distinguishes providers, and rejects replaced files and stale selections', async () => {
  const root = await mkdtemp(join(tmpdir(), 'light-amll-local-'))
  try {
    const db = new LocalAmllIndex()
    await mkdir(join(root, 'ttml'))
    await writeFile(join(root, 'ttml', '1.ttml'), xml('88', 'Example'))
    await writeFile(join(root, '2.amll'), xml('89', 'Test'))
    await writeFile(join(root, 'bad.ttml'), 'invalid')
    expect(amllIds(online)).toEqual(['QQ:qmid', 'QQ:88'])
    await db.scan(root, signal())
    const results = db.find('', online)
    expect(results.matches.map(item => item.exact)).toEqual([true, false])
    expect(db.find('', { ...online, source: 'NC' }).matches.some(item => item.exact)).toBe(false)
    expect(db.find('Fixture Test').matches).toHaveLength(1)
    expect(db.find('missing').count).toBe(0)
    await writeFile(join(root,'nc.ttml'),xml('88','Test').replace('qqMusicId','ncmMusicId'))
    await writeFile(join(root,'similar.ttml'),xml('880','Example'))
    const next = new LocalAmllIndex()
    await next.scan(root, signal())
    expect(next.find('88').matches.filter(item=>item.exact)).toHaveLength(2)
    expect(next.find('qq:88').matches.map(item=>item.identity)).toEqual(['QQ:88'])
    expect(next.find('NCM：88').matches.map(item=>item.identity)).toEqual(['NC:88'])
    expect(next.find('qq:8').count).toBe(0)
    expect(JSON.stringify(results)).not.toContain(root)
    const key = results.matches[0].key
    expect((await db.select(key))[0]).toMatchObject({ text: 'A', words: [{ text: 'A', startTime: 1.11 }] })
    await writeFile(join(root, 'ttml', '1.ttml'), 'invalid')
    await expect(db.select(key)).rejects.toThrow()
    await expect(db.scan(root, AbortSignal.abort())).rejects.toThrow()
    db.clear()
    await expect(db.select(results.matches[1].key)).rejects.toThrow()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('exports sidecars and cache hits offline, records skipped entries, avoids name collisions and honors cancellation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'light-fia-local-'))
  try {
    const path = join(root, 'demo.flac')
    const file = { ...track, path }
    const data = { lyric: '[00:01]<0,200>A<200,300>B', translation: '[00:01]甲', roman: '[00:01]ab' }
    const cached = vi.fn((item: Local) => item.id === 'demo' ? data : undefined)
    await writeFile(join(root, 'demo.lrc'), data.lyric)
    const saved = await lyricArchive([file, { ...file, id: 'duplicate' }, online,
      { ...online, id: 'denied', restricted: true }, { ...online, id: 'no', noDownload: true },
      { ...online, id: 'absent' }, { ...online, id: 'unsafe', title: '../A:/B\\C' }], cached, signal())
    expect(saved).toMatchObject({ count: 3, skipped: 4 })
    expect(cached).toHaveBeenCalledTimes(3)
    const archive = unzipSync(saved.bytes)
    expect(Object.keys(archive)).toEqual(expect.arrayContaining([
      'local/Test - Fixture.fia', 'local/Test - Fixture (2).lrc', 'QQ/Test - Fixture.trans.lrc',
      'QQ/Test - Fixture.roma.lrc', 'manifest.json'
    ]))
    const report = Buffer.from(archive['manifest.json']).toString()
    const nested = { ...file, folderRoot:'opaque', folder:'Recordings/Session' }
    const tree = await lyricArchive([nested,nested,{...nested,folder:'../invalid'},online],cached,signal(),true)
    const entries = unzipSync(tree.bytes)
    expect(Object.keys(entries)).toEqual(expect.arrayContaining([
      'local/Recordings/Session/Test - Fixture.fia','local/Recordings/Session/Test - Fixture (2).lrc',
      'local/Test - Fixture.fia','QQ/Test - Fixture.fia'
    ]))
    expect(Buffer.from(entries['manifest.json']).toString()).not.toMatch(/opaque|invalid|\.\./)
    expect(Object.keys(unzipSync((await lyricArchive([nested],cached,signal())).bytes)).join()).not.toContain('Session')
    expect(report).not.toContain(root)
    expect(report).toContain('unavailable')
    expect(report).toContain('not-cached')
    const enhanced = await decodeLyrics(Buffer.from(archive['QQ/Test - Fixture.lrc']), 'lrc')
    expect(enhanced.lyric).toContain('<200,300>B')
    await writeFile(join(root, 'demo.fia'), archive['QQ/Test - Fixture.fia'])
    const loaded = await sidecar(path)
    expect(loaded?.voices?.[0]).toMatchObject({ text: 'AB', sub: '甲', roman: 'ab' })
    await expect(lyricArchive([file], cached, AbortSignal.abort())).rejects.toThrow()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('accepts only service-owned candidate identifiers and fixed archive scopes', () => {
  const req = { type: 'offlineLyrics', action: 'scan', keyword: 'Fixture' }
  expect(commandSchema.safeParse(req).success).toBe(true)
  expect(commandSchema.safeParse({ ...req, path: 'unexpected' }).success).toBe(false)
  expect(commandSchema.safeParse({ type: 'offlineLyrics', action: 'select', key: 'file.ttml' }).success).toBe(false)
  expect(commandSchema.safeParse({ type: 'offlineLyrics', action: 'archive', scope: 'other' }).success).toBe(false)
})
