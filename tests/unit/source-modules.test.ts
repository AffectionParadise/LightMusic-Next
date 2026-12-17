import { readdirSync } from 'node:fs'
import { it, expect } from 'vitest'
import { requireSource, sourceAdapter } from '../../src/services/sources/registry'
import {
  installedSources,
  channels,
  sourceIndex,
  sourceManifest,
  lyricSources,
  songChannels,
  otherChannels,
  programOnly
} from '../../src/shared/sources'
import { tuneColors } from '../../src/shared/tune'
import { defaults } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'
it('keeps adapter directories lowercase and public source codes uppercase', () => {
  const dirs = readdirSync('src/services/sources', { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
  expect(dirs.sort()).toEqual(installedSources.map((id) => id.toLowerCase()).sort())
  for (const id of installedSources) expect(id).toBe(id.toUpperCase())
})
it('retains the persisted source indexes independently of adapter installation', () => {
  const ids = 'NC KG QQ KW MG XM QI ME HK DB DT BI HF GG FS YY FA LZ QS'.split(' ')
  expect(Object.keys(channels).slice(0, ids.length)).toEqual(ids)
  ids.forEach((id, index) => expect(sourceIndex(id)).toBe(index))
  expect([...songChannels, ...otherChannels, ...programOnly].sort()).toEqual([...installedSources].sort())
  for (const id of installedSources) {
    const adapter = requireSource(id)
    expect(typeof adapter.search).toBe('function')
    expect(typeof adapter.page).toBe('function')
    expect(typeof adapter.browse).toBe('function')
    expect(Boolean(adapter.lyrics)).toBe(lyricSources.includes(id))
    expect(new Set(sourceManifest(id)?.browse).size).toBe(sourceManifest(id)?.browse.length)
  }
})
it('rejects unknown modules without implicitly selecting a provider', () => {
  for (const id of ['ALL', 'constructor', '__proto__', '../NC', '', 'nc']) {
    expect(sourceManifest(id)).toBeUndefined()
    expect(sourceAdapter(id)).toBeUndefined()
    expect(() => requireSource(id)).toThrow('source')
  }
})
it('keeps Tune settings bounded and sends only distinct literal keywords', () => {
  const p = structuredClone(defaults)
  update(p, { tuneCharacter: 'constructor', tuneScene: '../bad', tuneKeywords: 'a'.repeat(193) })
  expect(p).toEqual(defaults)
  expect(tuneColors('爱，梦, 爱、moon').map((x) => x.word)).toEqual(['爱', '梦', 'moon'])
  expect(tuneColors(Array.from({ length: 32 }, (_, n) => String(n)).join(','))).toHaveLength(16)
})
