import { expect, it } from 'vitest'
import { javaPage, libraryPage, recommendations } from '../../src/core/libraryPage'
import { supports } from '../../src/shared/catalogue'
import {
  compareSections,
  sectionTerm,
  sourceSectionOwner,
  sourceSections
} from '../../src/shared/sourceSections'

it('restores only provider roots, without treating arbitrary detail IDs as tabs', () => {
  for (const provider of ['KG', 'XM', 'QQ', 'QI']) {
    for (const { kind } of sourceSections(provider)) {
      expect(supports(provider, kind)).toBe(true)
      expect(sourceSectionOwner(kind)).toBe(provider)
      expect(libraryPage({ page: 'discover', section: kind }, [])?.section).toBe(kind)
    }
  }
  expect(sourceSections('ALL')).toEqual([])
  expect(sourceSections('constructor')).toEqual([])
  expect(libraryPage({ page: 'discover', section: 'xmContext' }, [])?.section).toBeUndefined()
  expect(sectionTerm('KG', 'kgSheetsId')).toBe('rank_1_0')
  expect(sectionTerm('KG', 'kgBooksId')).toBe('906')
  expect(sectionTerm('KG', 'kgChartsId')).toBe('recommended')
  expect(sectionTerm('QQ', 'kgBooksId')).toBe('')
})

it('keeps legacy recommendation indices independent from provider tabs', () => {
  const at = (recommendTabIndex: number) => javaPage({ tabIndex: 1, recommendTabIndex }, [])?.section
  expect(at(0)).toBe('recommended')
  expect(at(14)).toBe('tags')
  expect(at(recommendations.length)).toBeUndefined()
})

it('orders provider sections by content without changing saved IDs or legacy indices', () => {
  const ordered = (provider: string) =>
    ['saved', 'future', ...recommendations, ...sourceSections(provider).map((t) => t.kind)]
      .filter((k) => k === 'future' || supports(provider, k))
      .map((k) => [k])
      .sort(compareSections)
      .flat()
  expect(ordered('XM')).toEqual([
    'xmHome',
    'xmCategory',
    'xmLatest',
    'xmAnchors',
    'hotRadio',
    'xmFm',
    'future',
    'saved'
  ])
  expect(ordered('KG').slice(0, 2)).toEqual(['rank', 'kgChartsId'])
  expect(ordered('KG').slice(-4)).toEqual(['kgBooksId', 'kgSheetsId', 'future', 'saved'])
  for (const [source, a, b] of [
    ['QQ', 'recommended', 'qqFeed'],
    ['QI', 'singers', 'qiArtists']
  ]) {
    const list = ordered(source)
    expect(list).toContain(a)
    expect(list.indexOf(b)).toBe(list.indexOf(a) + 1)
  }
})
