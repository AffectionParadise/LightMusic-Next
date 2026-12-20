import { expect, it } from 'vitest'
import { javaPage, libraryPage, recommendations } from '../../src/core/libraryPage'
import { supports } from '../../src/shared/catalogue'
import { sectionTerm, sourceSectionOwner, sourceSections } from '../../src/shared/sourceSections'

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
