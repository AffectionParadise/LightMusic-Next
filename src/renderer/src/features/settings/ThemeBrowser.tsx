import { ListViewport } from '../../ui/ListViewport'
import { useText } from '../../ui/browseMemory'
import { Reveal } from '../../ui/Disclosure'
import { ResourceButton } from '../../ui/ResourceTools'
import type { Theme } from '../../../../core/theme'
import { useState, useLayoutEffect } from 'react'
import { SettingExplanation } from './SettingExplanation'
import { ThemeEditor } from './ThemeEditor'
import { helpTip } from './settingHelp'
import { Check, Archive, ArchiveRestore } from 'lucide-react'
import catalog from '../../../../shared/catalog.json'
import { Icon, Segments } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import type { Shared } from '../../lib/appContract'

import type { RefObject } from 'react'

type ThemeBrowseKind = 'all' | 'base' | 'season' | 'landscape' | 'festival' | 'custom'
const themeBrowseKinds: readonly ThemeBrowseKind[] = [
  'all',
  'base',
  'season',
  'landscape',
  'festival',
  'custom'
]

export function ThemeBrowser({
  s,
  en,
  set,
  send,
  dialog,
  theme,
  themePreview,
  preview,
  close
}: Omit<Shared, 'open'> & {
  dialog: RefObject<HTMLElement | null>
  theme: Theme
  themePreview: string | Theme
  preview: (v: string | Theme) => void
  close: () => void
}) {
  const p = s.prefs
  const cn = (a: string, b: string) => (en ? b : a)
  const [scope, sortThemes] = useState(0)
  const [themeKind, setThemeKind] = useState<ThemeBrowseKind>('all')
  const [themeFilter, filterTheme] = useText('themes.filter', 'search')
  const [recent, snapshotRecent] = useState(s.themeRecent)
  const draft = typeof themePreview === 'object' ? themePreview : undefined
  const chosen = scope === 3 && typeof themePreview === 'string' ? themePreview : p.theme
  const all: Theme[] = [...catalog.themes, ...s.themes]
  const original = all.find((x) => x.id === (draft?.id ?? (chosen || p.theme))) || all[0]
  const listIds =
    scope === 1 ? s.themeStars : scope === 2 ? recent : scope === 3 ? s.themeArchive : all.map((t) => t.id)
  const themeCategory = (theme: Theme): ThemeBrowseKind => {
    const category = theme.category as ThemeBrowseKind | undefined
    return category && themeBrowseKinds.includes(category)
      ? category
      : s.themes.some((item) => item.id === theme.id)
        ? 'custom'
        : 'base'
  }
  const categoryLabel = (category: ThemeBrowseKind) =>
    ({
      all: cn('全部类型', 'All types'),
      base: cn('基础', 'Foundation'),
      season: cn('季节', 'Seasonal'),
      landscape: cn('风景', 'Scenic'),
      festival: cn('节日', 'Festival'),
      custom: cn('自定义', 'Custom')
    })[category]
  const sceneLabel = (scene: string) =>
    ({
      home: cn('首页', 'Home'),
      player: cn('播放页', 'Player'),
      lyrics: cn('歌词', 'Lyrics'),
      island: cn('音乐岛', 'Island')
    })[scene] || scene
  const query = themeFilter.trim().toLowerCase()
  const filtered = listIds
    .flatMap((id) => all.filter((t) => t.id === id && s.themeArchive.includes(id) === (scope === 3)))
    .filter((t) => {
      const category = themeCategory(t)
      return (
        (themeKind === 'all' || category === themeKind) &&
        (!query || (t.zh + ' ' + t.en + ' ' + t.id).toLowerCase().includes(query))
      )
    })
  const archivedSelection =
    scope === 3 &&
    filtered.some((item) => item.id === chosen) &&
    s.themes.some((item) => item.id === chosen)

  useLayoutEffect(() => {
    if (scope !== 3 || !chosen || s.themeArchive.includes(chosen)) return
    preview('')
    const panel = dialog.current
    const target =
      panel?.querySelector<HTMLElement>('.themes button') ??
      panel?.querySelector<HTMLInputElement>('.theme-filter-row input')
    target?.focus()
  }, [scope, chosen, s.themeArchive, preview, dialog])

  return (
    <>
      <ListViewport en={en} returnDock="toolbar" className="body" key={draft ? 'editor' : 'body'}>
        {draft && <ThemeEditor draft={draft} image={original.image} edit={preview} en={en} />}
        {!draft && (
          <>
            <SettingExplanation pref="theme" title={cn('选择主题', 'Choosing a theme')} en={en} />
            <div className="theme-overview">
              <div className="theme-overview-art" aria-hidden="true">
                {original.image ? (
                  <img
                    src={'light://theme/' + original.image}
                    alt=""
                    style={{ objectPosition: original.imagePosition || '50% 50%' }}
                  />
                ) : (
                  <span style={{ background: original.background }} />
                )}
              </div>
              <div className="theme-overview-copy">
                <strong>{en ? original.en : original.zh}</strong>
                <small className="theme-overview-meta">
                  <span>{categoryLabel(themeCategory(original))}</span>
                  {original.dynamicBackground && <span>{cn('适合动态背景', 'Dynamic-ready')}</span>}
                </small>
                {!!original.recommendedFor?.length && (
                  <small className="theme-overview-scenes">
                    {cn('推荐场景', 'Recommended for') +
                      ' · ' +
                      original.recommendedFor.map(sceneLabel).join(' · ')}
                  </small>
                )}
              </div>
            </div>
            <div className="theme-tools theme-scope-row">
              <Segments
                label={cn('主题分类', 'Theme category')}
                value={scope}
                items={
                  en ? ['All', 'Favorites', 'Recent', 'Archive'] : ['全部', '收藏', '最近使用', '已归档']
                }
                change={(i) => {
                  // 从最近使用中选择时保持卡片原位，包括双击。
                  if (i === 2) snapshotRecent(s.themeRecent)
                  sortThemes(i)
                  preview('')
                }}
              />
              <div className="grow" />
              {scope === 3 ? (
                <div
                  className="theme-tools theme-archive-actions"
                  role="group"
                  aria-label={cn('归档操作', 'Archive actions')}
                >
                  <button
                    type="button"
                    disabled={!archivedSelection}
                    {...helpTip('restoreTheme', en)}
                    onClick={() => {
                      send({ type: 'archiveTheme', id: chosen })
                      close()
                    }}
                  >
                    <ArchiveRestore size={16} />
                    {cn('恢复主题', 'Restore')}
                  </button>
                  <button
                    type="button"
                    className="delete-theme"
                    disabled={!archivedSelection}
                    {...helpTip('deleteTheme', en)}
                    onClick={() => send({ type: 'deleteTheme', id: chosen })}
                  >
                    <Icon name="deleteTheme" size={16} />
                    {cn('永久删除', 'Delete permanently')}
                  </button>
                </div>
              ) : (
                <>
                  <button
                    aria-pressed={s.themeStars.includes(chosen)}
                    onClick={() => send({ type: 'starTheme', id: chosen })}
                  >
                    <Icon size={16} name={s.themeStars.includes(chosen) ? 'starredTheme' : 'starTheme'} />
                    {s.themeStars.includes(chosen) ? cn('已收藏', 'Saved') : cn('收藏主题', 'Favorite')}
                  </button>
                  <button
                    onClick={() =>
                      preview({
                        ...original,
                        zh: ((en ? original.en : original.zh) + cn(' 副本', ' copy')).slice(0, 80),
                        mode: original.mode === 'LIGHT' ? 'LIGHT' : 'DARK'
                      })
                    }
                  >
                    <Icon name="editTheme" />
                    {cn('复制并编辑', 'Edit a copy')}
                  </button>
                </>
              )}
            </div>
            <div className="theme-filter-row">
              <div className="theme-kind-filter" role="group" aria-label={cn('主题类型', 'Theme type')}>
                {themeBrowseKinds.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={themeKind === value ? 'on' : ''}
                    aria-pressed={themeKind === value}
                    onClick={() => setThemeKind(value)}
                  >
                    {categoryLabel(value)}
                  </button>
                ))}
              </div>
              <div className="theme-search">
                <ClearField
                  aria-label={cn('搜索主题', 'Search themes')}
                  placeholder={cn('搜索主题名称', 'Search themes')}
                  value={themeFilter}
                  change={filterTheme}
                  clearLabel={cn('清除主题搜索', 'Clear theme search')}
                  searchIcon="search"
                />
                <span role="status" aria-atomic="true">
                  {filtered.length + cn(' 个主题', filtered.length === 1 ? ' theme' : ' themes')}
                </span>
              </div>
            </div>
            <Reveal>
              {!filtered.length && (
                <div className="theme-empty" role="status">
                  <Icon name="themeSettings" size={24} aria-hidden="true" />
                  <strong>
                    {query
                      ? cn('未找到匹配的主题', 'No matching themes')
                      : cn('这个分类还没有主题', 'No themes in this category')}
                  </strong>
                  <p>
                    {query || themeKind !== 'all'
                      ? cn(
                          '没有符合当前筛选的主题，试试清除类型或搜索条件。',
                          'No themes match these filters. Clear a type or search term to continue.'
                        )
                      : scope === 1
                        ? cn(
                            '收藏喜欢的主题后，它们会集中显示在这里。',
                            'Favorite a theme to collect it here.'
                          )
                        : scope === 2
                          ? cn(
                              '应用主题后会自动记录最近使用。',
                              'Applied themes appear here automatically.'
                            )
                          : scope === 3
                            ? cn(
                                '归档的主题仍可恢复，也可以导入新的主题文件。',
                                'Archived themes can be restored or replaced with an imported theme.'
                              )
                            : cn(
                                '主题列表暂时为空，可以导入 LMT 或从当前主题开始编辑。',
                                'The theme list is empty. Import an LMT file or edit the current theme to get started.'
                              )}
                  </p>
                  <div className="theme-empty-actions">
                    {(query || themeKind !== 'all') && (
                      <button
                        className="pill"
                        onClick={() => {
                          setThemeKind('all')
                          filterTheme('')
                        }}
                      >
                        {cn('清除筛选', 'Clear filters')}
                      </button>
                    )}
                    {!query && themeKind === 'all' && scope !== 0 && (
                      <button
                        className="pill"
                        onClick={() => {
                          sortThemes(0)
                          preview('')
                        }}
                      >
                        {cn('查看全部主题', 'View all themes')}
                      </button>
                    )}
                    <button
                      className="pill primary"
                      onClick={() => {
                        send({ type: 'importTheme' })
                        close()
                      }}
                    >
                      <Icon name="importTheme" size={15} />
                      {cn('导入 LMT', 'Import LMT')}
                    </button>
                  </div>
                </div>
              )}
            </Reveal>
            <div className="themes" data-theme-count={filtered.length}>
              {filtered.map((th) => (
                <button
                  key={th.id}
                  className={chosen === th.id ? 'chosen' : ''}
                  data-theme-id={th.id}
                  aria-label={cn(th.zh, th.en)}
                  aria-pressed={chosen === th.id}
                  onClick={() => {
                    if (scope === 3) preview(th.id)
                    else if (th.id !== p.theme) set({ theme: th.id })
                  }}
                  onDoubleClick={() => {
                    if (scope !== 3) close()
                  }}
                >
                  {th.image ? (
                    <img
                      src={'light://theme/' + th.image}
                      alt=""
                      style={{ objectPosition: th.imagePosition || '50% 50%' }}
                    />
                  ) : (
                    <span style={{ background: th.background, width: '100%', height: 74 }} />
                  )}
                  <span className="theme-card-name">
                    <span>{en ? th.en : th.zh}</span>
                    {chosen === th.id && <Check aria-hidden />}
                  </span>
                  <span className="theme-card-meta">
                    <small>{categoryLabel(themeCategory(th))}</small>
                    {th.dynamicBackground && <small>{cn('动态背景', 'Dynamic')}</small>}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </ListViewport>
      {draft && (
        <div className="end">
          <button className="pill" onClick={() => preview('')}>
            <Icon name="cancelEdit" size={15} cls="action-symbol" />
            {cn('取消', 'Cancel')}
          </button>
          <button
            className="pill primary"
            disabled={!draft.zh.trim()}
            onClick={() => {
              const { accent, textPrimary, lyricHighlight, spectrum } = draft.colors
              send({
                type: 'copyTheme',
                id: draft.id,
                name: draft.zh,
                mode: draft.mode,
                background: draft.background.slice(0, 7),
                image: !!draft.image,
                accent: accent.slice(0, 7),
                textPrimary: textPrimary.slice(0, 7),
                lyricHighlight: (lyricHighlight || accent).slice(0, 7),
                spectrum: (spectrum || accent).slice(0, 7)
              })
              close()
            }}
          >
            <Icon name="applyThemeEdit" size={16} />
            {cn('保存并应用', 'Save and apply')}
          </button>
        </div>
      )}
      {!draft && (
        <div className="end theme-actions">
          <button
            className="pill"
            {...helpTip('importTheme', en)}
            onClick={() => {
              send({ type: 'importTheme' })
              close()
            }}
          >
            <Icon name="importTheme" size={16} />
            {cn('导入 LMT', 'Import LMT')}
          </button>
          <button
            className="pill"
            {...helpTip('themeFolder', en)}
            onClick={() => {
              send({ type: 'themeFolder' })
              close()
            }}
          >
            <Icon name="themeFolder" size={16} />
            {cn('导入目录', 'Import folder')}
          </button>
          <button
            className="pill"
            {...helpTip('exportFolder', en)}
            onClick={() => send({ type: 'exportFolder' })}
          >
            <Icon name="themeFolderExport" size={16} />
            {cn('导出目录', 'Export folder')}
          </button>
          <button
            className="pill"
            {...helpTip('exportTheme', en)}
            onClick={() => send({ type: 'exportTheme' })}
          >
            <Icon name="exportTheme" size={16} />
            {cn('导出当前主题', 'Export active')}
          </button>
          {theme.image && (
            <ResourceButton
              en={en}
              label={cn('导出主题背景', 'Save theme background')}
              src={'light://theme/' + theme.image}
            />
          )}
          {scope !== 3 && s.themes.some((t) => t.id === chosen) && (
            <button
              className="pill"
              {...helpTip('archiveTheme', en)}
              onClick={() => {
                send({ type: 'archiveTheme', id: chosen })
                close()
              }}
            >
              <Archive size={16} />
              {cn('归档', 'Archive')}
            </button>
          )}
        </div>
      )}
    </>
  )
}
