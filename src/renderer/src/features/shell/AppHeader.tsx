import type { ReactNode } from 'react'
import { recordingLive } from '../../../../shared/ximalaya'
import type { State } from '../../../../shared/model'
import type { foliaContent } from '../../../../shared/folia'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { iconHint } from '../../ui/Tooltip'
import { FoliaStatus } from '../lyrics/FoliaReading'
import { MainMenu } from '../commands/MainMenu'
import type { Shared } from '../../lib/appContract'
import fallback from '../../../../../resources/icon/brand/cover.svg'

type Props = {
  shared: Shared
  p: State['prefs']
  en: boolean
  full: boolean
  content: ReturnType<typeof foliaContent> | undefined
  switchable: boolean
  showLyrics: boolean
  setShowLyrics: (value: boolean) => void
  onGuideTrack: boolean
  expand: (full: boolean) => void
  nativeButtons: boolean
  controlsLeft: boolean
  controls: ReactNode
  launchPalette: () => void
  paletteShortcut: string | false | undefined
}

// 切换封面时经过静止指针不触发悬停。
function trackReturnMotion(event: React.TransitionEvent<HTMLButtonElement>) {
  // React 仅在过渡结束事件复制 propertyName，启动和取消时不复制。
  const { propertyName, type } = event.nativeEvent
  if (propertyName === 'left') event.currentTarget.toggleAttribute('data-moving', type === 'transitionrun')
}

// 标题栏只负责窗口级操作和页面切换，播放控制与业务面板由应用入口继续装配。
export function AppHeader({
  shared, p, en, full, content, switchable, showLyrics, setShowLyrics, onGuideTrack, expand,
  nativeButtons, controlsLeft, controls, launchPalette, paletteShortcut
}: Props) {
  const { s, send, open } = shared
  const cn = (a: string, b: string) => (en ? b : a)
  return (
    <header data-controls={nativeButtons ? 'native' : controlsLeft ? 'left' : 'right'}
      data-player-blur={full && p.foliaDisplay.headerBlur || undefined}>
      {controlsLeft && controls}
      {activeTrack(s) && content && content !== 'timed' && <FoliaStatus {...shared} content={content} />}
      {switchable && (
        <button className="art-switch" onClick={() => setShowLyrics(!showLyrics)}
          {...iconHint(showLyrics ? cn('封面', 'Cover') : cn('歌词', 'Lyrics'))}>
          <Icon name={showLyrics ? 'coverView' : 'lyricsView'} />
          <span>{showLyrics ? cn('封面', 'Cover') : cn('歌词', 'Lyrics')}</span>
        </button>
      )}
      {!full && (
        <div className="brand">
          <img src={fallback} draggable={false} />
          <b>LightMusic</b>
        </div>
      )}
      {/* Electron 按 DOM 顺序叠加拖动区域，绝对定位的返回键放在占位元素之后，确保禁拖区域优先。 */}
      <div className="grow title-drag" />
      {full && (
        <button
          className="collapse"
          data-auto-hide={p.persistentBack ? undefined : ''}
          onClick={() => expand(false)}
          {...iconHint(cn(onGuideTrack ? '返回曲库' : '返回', 'Back'))}
          onTransitionRun={trackReturnMotion}
          onTransitionCancel={trackReturnMotion}
          onTransitionEnd={trackReturnMotion}
        >
          <Icon name="hideDetails" />
        </button>
      )}
      {recordingLive(s.fmRecording) && (
        <Btn title={cn('停止录制', 'Stop recording') + ' · ' + s.fmRecording?.title} click={() => send({ type: 'fmRecord', id: '' })}>
          <Icon name="fmRecordStop" />
        </Btn>
      )}
      <Btn title={cn('主题与配色', 'Themes')} click={() => open('theme')}>
        <Icon name="palette" />
      </Btn>
      <Btn title={cn('设置', 'Settings')} click={() => open('settings')}>
        <Icon name="settings" />
      </Btn>
      <MainMenu {...shared} launchPalette={launchPalette} paletteShortcut={paletteShortcut} />
      <div className="divider" />
      <Btn title={cn('迷你模式', 'Mini player')} click={() => send({ type: 'mini' })}>
        <Icon name="mini" />
      </Btn>
      {(!p.hideFullscreenButton || s.windowing?.fullscreen) && (
        <Btn title={s.windowing?.fullscreen ? cn('退出全屏', 'Exit fullscreen') : cn('全屏', 'Fullscreen')}
          click={() => send({ type: 'fullscreen' })}>
          {s.windowing?.fullscreen ? <Icon name="toggleFullscreen" /> : <Icon name="fullscreen" />}
        </Btn>
      )}
      {!controlsLeft && controls}
    </header>
  )
}

function activeTrack(state: State) {
  return Boolean(state.current && state.tracks[state.current])
}
