import type { ReactNode } from 'react'
import type { Clock, State, Track } from '../../../../shared/model'
import type { Theme } from '../../../../core/theme'
import { privateMode } from '../../../../shared/playHistory'
import { silent } from '../../lib/windowState'
import type { Shared } from '../../lib/appContract'
import type { OpenAuthor } from '../comments/Comments'
import type { CatalogueRequest } from '../catalogue/SearchPanel'
import type { LibraryRequest } from '../library/Library'
import type { useQuickStart } from '../library/useQuickStart'
import { Layer } from '../../ui/Popups'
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
import { Options } from '../settings/Options'
import { Icon } from '../../ui/Controls'
import { generateFoliaTheme } from '../../../../core/foliaTheme'
import { isTrackTool, optionsPanelKey, parseAppPanel } from './appPanelModel'

type Guide = ReturnType<typeof useQuickStart>

export type AppPanelLayerProps = {
  panel: string
  shared: Shared
  s: State
  original: State
  clock: Clock
  time: number
  total: number
  pos: number
  p: State['prefs']
  en: boolean
  theme: Theme
  sampled: string
  coverColor: string
  preview: string | Theme
  suspended: boolean
  drag: { session: number; time: number } | null
  guide: Guide
  t: Track | undefined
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

// 面板层只负责根据应用面板标识选择页面，窗口订阅和命令副作用仍由应用入口提供。
export function AppPanelLayer({
  panel,
  shared,
  s,
  original,
  clock,
  time,
  total,
  pos,
  p,
  en,
  theme,
  sampled,
  coverColor,
  preview,
  suspended,
  drag,
  guide,
  t,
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
}: AppPanelLayerProps) {
  const { send, set, open } = shared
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
        <FoliaSegmentation s={s} en={en} send={send} open={open} close={() => open('')} />
      ) : panel === 'foliaTheme' && t ? (
        <FoliaThemePanel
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
            open('')
            expand(false)
            requestPage({ page: 'queue', queueContext })
          }}
        />
      ) : (
        panel &&
        panel !== 'commands' &&
        panel !== 'donate' && (
          <Options
            key={optionsPanelKey(panel)}
            guide={guide}
            {...shared}
            s={original}
            visit={(page) => {
              open('')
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
        )
      )}
    </Layer>
  )
}
