import { lazy, Suspense, type ReactNode } from 'react'
import { active, type Clock, type State } from '../../../../shared/model'
import type { Theme } from '../../../../core/theme'
import { privateMode } from '../../../../shared/playHistory'
import { silent } from '../../lib/windowState'
import type { Shared } from '../../lib/appContract'
import type { usePanelStack } from '../../lib/usePanelStack'
import type { OpenAuthor } from '../comments/Comments'
import type { CatalogueRequest } from '../catalogue/SearchPanel'
import type { LibraryRequest } from '../library/Library'
import type { useQuickStart } from '../library/useQuickStart'
import { Layer, useDialogFocus } from '../../ui/Popups'
import { BusyIcon } from '../../ui/BusyIcon'
import { FoliaReading } from '../lyrics/FoliaReading'
import { FoliaTools } from '../player/FoliaTools'
import { NebbiaControls } from '../player/NebbiaControls'
import { FoliaSegmentation } from '../lyrics/FoliaSegmentation'
import { FoliaThemePanel } from '../lyrics/FoliaThemePanel'
import { SourceLoginDialog } from '../settings/SourceAccounts'
import { SourceConfigDialog } from '../settings/SourceConfigDialog'
import { HomePanel } from '../catalogue/HomePanel'
import { PodcastPanel } from '../catalogue/PodcastPanel'
import { PlaybackToolsPanel } from '../player/PlaybackTools'
import { TrackTools } from '../tracks/TrackTools'
import { Queue } from '../player/Queue'
import { Icon } from '../../ui/Controls'
import { generateFoliaTheme } from '../../../../core/foliaTheme'
import { isTrackTool, optionsPanelKey, parseAppPanel } from './appPanelModel'

// 设置、音效和主题编辑器只在打开相关面板时加载，避免阻塞主窗口页头和播放控件。
function OptionsUnavailable({ en, open }: Pick<Shared, 'en' | 'open'>) {
  const dialog = useDialogFocus<HTMLElement>('options-unavailable')
  const close = () => open('')
  const title = en ? 'Unable to load this panel' : '面板加载失败'
  return (
    <div className="backdrop" onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) close()
    }}>
      <section className="dialog" ref={dialog} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <h2>{title}</h2>
        <button type="button" onClick={close}>{en ? 'Close' : '关闭'}</button>
      </section>
    </div>
  )
}
const Options = lazy(async () => {
  try {
    return { default: (await import('../settings/Options')).Options }
  } catch {
    return { default: OptionsUnavailable }
  }
})

type Guide = ReturnType<typeof useQuickStart>

export type AppPanelLayerProps = {
  frames: ReturnType<typeof usePanelStack>['frames']
  closePanels: () => void
  shared: Shared
  original: State
  clock: Clock
  time: number
  total: number
  pos: number
  theme: Theme
  sampled: string
  coverColor: string
  preview: string | Theme
  suspended: boolean
  drag: { session: number; time: number } | null
  guide: Guide
  dockCard: ReactNode
  volume: ReactNode
  quality: ReactNode
  modesBtn: ReactNode
  speeds: ReactNode
  effects: ReactNode
  queue: ReactNode
  lyricOptions: ReactNode
  browseCovers: ReactNode
  setBrowse: (value: boolean) => void
  setShowLyrics: (value: boolean) => void
  expand: (full: boolean) => void
  requestPage: (request: LibraryRequest) => void
  visitCredit: (target: Omit<CatalogueRequest, 'id'>) => void
  visitAuthor: OpenAuthor
  previewTheme: (value: string | Theme) => void
}

// 深度相同的图层沿用原实例。末尾留一层空位，让刚关闭的对话框在原位置完成退场并归还焦点。
export function AppPanelLayer({ frames, ...props }: AppPanelLayerProps) {
  return [...frames, null].map((entry, depth) => (
    <PanelFrame
      key={depth}
      {...props}
      panel={entry?.panel ?? ''}
      foreground={depth === frames.length - 1}
      shared={entry ? { ...props.shared, open: entry.open } : props.shared}
    />
  ))
}

// 每一层只操作自己的窗口。明确导航到曲库或播放页时才关闭所有父窗口。
function PanelFrame({
  panel,
  foreground,
  closePanels,
  shared,
  original,
  clock,
  time,
  total,
  pos,
  theme,
  sampled,
  coverColor,
  preview,
  suspended,
  drag,
  guide,
  dockCard,
  volume,
  quality,
  modesBtn,
  speeds,
  effects,
  queue,
  lyricOptions,
  browseCovers,
  setBrowse,
  setShowLyrics,
  expand,
  requestPage,
  visitCredit,
  visitAuthor,
  previewTheme
}: Omit<AppPanelLayerProps, 'frames'> & { panel: string; foreground: boolean }) {
  const { s, en, send, set, open } = shared
  const p = s.prefs
  const t = active(s)
  const { tool, toolId, scoreInstrument } = parseAppPanel(panel)
  const toolTrack = toolId ? s.tracks[toolId] : t
  const toolsTitle = en ? 'Playback options' : '播放选项'
  const cn = (a: string, b: string) => (en ? b : a)
  return (
    <Layer fullscreen>
      {panel === 'foliaTools' ? (
        <FoliaTools
          mode={p.style}
          title={toolsTitle}
          en={en}
          open={open}
          song={dockCard}
          audio={
            <>
              {volume}
              {quality}
            </>
          }
          playback={
            <>
              {modesBtn}
              {speeds}
              {effects}
              {queue}
            </>
          }
          lyrics={
            <>
              {lyricOptions}
              {browseCovers}
              {p.style === 'nebbia' && (
                <NebbiaControls en={en} send={send} profile={p.foliaProfiles.nebbia} />
              )}
            </>
          }
          segmentation={
            t && !privateMode(s) && !s.privateTrack ? (
              <button className="btn folia-segmentation-launch" onClick={() => open('foliaSegmentation')}>
                <Icon name="lyricsView" />
                <span>{cn('调整分词', 'Adjust segmentation')}</span>
              </button>
            ) : undefined
          }
          theme={
            t && !privateMode(s) && !s.privateTrack ? (
              <button className="btn folia-theme-launch" onClick={() => open('foliaTheme')}>
                <Icon name="palette" />
                <span>{cn('生成歌曲主题', 'Generate song theme')}</span>
              </button>
            ) : undefined
          }
          autoHide={p.foliaAutoHide}
          change={(foliaAutoHide) => set({ foliaAutoHide })}
        />
      ) : panel === 'foliaReading' ? (
        <FoliaReading {...shared} time={pos} total={total} preview={suspended || !!drag} />
      ) : panel === 'foliaSegmentation' ? (
        <FoliaSegmentation foreground={foreground} s={s} en={en} send={send} open={open} close={() => open('')} />
      ) : panel === 'foliaTheme' && t ? (
        <FoliaThemePanel
          foreground={foreground}
          key={s.session}
          time={pos}
          total={total}
          playing={s.playing && !drag && !clock.buffering}
          s={s}
          en={en}
          theme={generateFoliaTheme(theme, t.title, sampled || coverColor)}
          send={send}
          open={open}
          close={() => open('')}
        />
      ) : panel === 'sourceConfig' ? (
        <SourceConfigDialog s={s} en={en} close={() => open('')} />
      ) : panel === 'sourceLogin' ? (
        <SourceLoginDialog en={en} close={() => open('')} />
      ) : panel === 'homeLibrary' ? (
        <HomePanel {...shared} />
      ) : panel === 'podcast' ? (
        <PodcastPanel {...shared} />
      ) : (panel === 'playbackTools' || panel === 'sleepTimer') && t && s.tools ? (
        <PlaybackToolsPanel timer={panel === 'sleepTimer'} key={t.id} {...shared} time={time} />
      ) : isTrackTool(tool) && toolTrack ? (
        <TrackTools
          key={tool + toolTrack.id + scoreInstrument}
          scoreInstrument={scoreInstrument}
          pageSize={s.prefs.commentPageSize}
          track={toolTrack}
          onAuthor={visitAuthor}
          en={en}
          tool={tool}
          send={send}
          close={() => open('')}
        />
      ) : panel === 'queue' ? (
        <Queue
          details={visitCredit}
          {...shared}
          expand={(queueContext) => {
            closePanels()
            expand(false)
            requestPage({ page: 'queue', queueContext })
          }}
        />
      ) : (
        panel &&
        panel !== 'commands' &&
        panel !== 'donate' && (
          <Suspense fallback={<div className="backdrop" role="status" aria-label={cn('加载中', 'Loading')}><BusyIcon /></div>}>
            <Options
              key={optionsPanelKey(panel)}
              guide={guide}
              {...shared}
              s={original}
              visit={(page) => {
                closePanels()
                setBrowse(false)
                expand(page === 'lyrics')
                if (page === 'lyrics') {
                  setShowLyrics(true)
                  requestAnimationFrame(() =>
                    document.querySelector<HTMLButtonElement>('header .collapse')?.focus()
                  )
                } else requestPage({ page })
              }}
              theme={theme}
              bins={clock.session === s.session ? clock.bins : silent.bins}
              panel={panel}
              themePreview={preview}
              preview={previewTheme}
              time={time}
            />
          </Suspense>
        )
      )}
    </Layer>
  )
}
