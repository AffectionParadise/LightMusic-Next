import { describe, expect, it } from 'vitest'
import {
  libraryColumnLayout,
  libraryContentClass,
  rememberedLibraryNavigation
} from '../../src/renderer/src/features/library/libraryViewModel'

describe('曲库入口模型', () => {
  it('按页面和数据来源生成内容区 class', () => {
    expect(libraryContentClass('local', false, false)).toBe('content local-music')
    expect(libraryContentClass('history', false, false)).toBe('content history-content')
    expect(libraryContentClass('local', true, false)).toBe('content local-music search-page')
    expect(libraryContentClass('local', false, true)).toBe('content local-music discover-page')
  })

  it('在非本地页面不生成列布局属性', () => {
    expect(libraryColumnLayout(false, 'auto', false, 'shown', 'hidden', 40)).toEqual({
      density: undefined,
      columns: undefined,
      style: undefined
    })
    expect(libraryColumnLayout(true, 'auto', true, 'shown', 'hidden', 40)).toMatchObject({
      density: 'tight',
      columns: '01',
      style: { '--title-fr': '40fr', '--field-fr': '60fr' }
    })
  })

  it('只在开启记忆时生成导航快照', () => {
    expect(rememberedLibraryNavigation({
      rememberPage: false,
      rememberTabs: true,
      page: 'local',
      favorite: 'album',
      section: 'lists',
      discovering: true
    })).toBeUndefined()
    expect(rememberedLibraryNavigation({
      rememberPage: true,
      rememberTabs: false,
      page: 'history',
      favorite: 'album',
      section: 'lists',
      discovering: true
    })).toEqual({ page: 'history', favorite: 'song', section: undefined })
  })
})
