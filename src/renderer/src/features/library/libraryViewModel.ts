import type { LibraryPage } from '../../../../shared/libraryCommands'

export type LibraryColumnLayout = {
  density: string | undefined
  columns: string | undefined
  style: { '--title-fr': string; '--field-fr': string } | undefined
}

/** 统一曲库内容区的样式派生，页面分支只决定数据和组件。 */
export function libraryContentClass(page: string, online: boolean, discovering: boolean) {
  return 'content' +
    (page === 'local' ? ' local-music' : '') +
    (page === 'annual' ? ' annual-content' : page === 'history' ? ' history-content' : '') +
    (online ? ' search-page' : discovering ? ' discover-page' : page === 'liked' ? ' favorites-page' : '')
}

/** 根据曲库列设置计算数据属性，避免 JSX 内重复维护隐藏列规则。 */
export function libraryColumnLayout(
  local: boolean,
  density: string,
  compact: boolean,
  first: string,
  second: string,
  width: number
): LibraryColumnLayout {
  if (!local) return { density: undefined, columns: undefined, style: undefined }
  const fieldCount = first === 'hidden' || second === 'hidden' ? 1 : 2
  return {
    density: density === 'auto' ? (compact ? 'tight' : 'standard') : density,
    columns: (first === 'hidden' ? '1' : '0') + (second === 'hidden' ? '1' : '0'),
    style: {
      '--title-fr': width + 'fr',
      '--field-fr': (100 - width) / fieldCount + 'fr'
    }
  }
}

/** 统一记忆曲库入口，未启用记忆时不生成副作用数据。 */
export function rememberedLibraryNavigation(input: {
  rememberPage: boolean
  rememberTabs: boolean
  page: string
  favorite: LibraryPage['favorite']
  section: string | undefined
  discovering: boolean
}) {
  if (!input.rememberPage) return undefined
  const navigation: LibraryPage = {
    page: input.page,
    favorite: input.rememberTabs ? input.favorite : 'song',
    section: input.discovering && input.rememberTabs ? input.section : undefined
  }
  return navigation
}
