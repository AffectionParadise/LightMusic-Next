import { createIcon } from './createIcon'
// 轻音控件和专用操作图标，蒙版继承主题与状态。
import { Segments } from './Segments'
export { Segments, moveSegment } from './Segments'
import * as interfaceIcons from './icons/interfaceIcons'
import * as libraryIcons from './icons/libraryIcons'
import * as lyricIcons from './icons/lyricIcons'
import * as playbackIcons from './icons/playbackIcons'

const art = { ...interfaceIcons, ...libraryIcons, ...lyricIcons, ...playbackIcons }
export type IconName = keyof typeof art

// 让 Chromium 预解析抽屉用作蒙版的内嵌 SVG。只预热已注册控件，不创建隐藏节点、不保留图片列表、
// 不发远程请求。
export function prepareQueueIcons() {
  for (const name of [
    'manageQueue', 'expandQueue', 'close', 'queuePaused', 'queueFlow', 'locatePlaying',
    'queuePlan', 'queueEntries', 'queuePlayed', 'queueSearch', 'queueMoveNext', 'undoOrder', 'redoOrder'
  ]) {
    if (!Object.hasOwn(art, name)) continue
    const image = new Image()
    image.src = art[name as IconName]
  }
}

export const spectrumIcons = {
  ground: 'spectrumGround',
  above: 'spectrumAbove',
  line: 'spectrumLine',
  curve: 'spectrumCurve',
  hill: 'spectrumHill',
  wave: 'spectrumWave',
  mirrorHill: 'spectrumMirrorHill',
  mirrorWave: 'spectrumMirrorWave'
} as const satisfies Record<(typeof import('../../../core/spectrum').spectrumTypes)[number], IconName>

export const Icon = createIcon(art)

/** 主要播放控制共用实心图标，菜单采用线性播放和暂停图标。 */
export function PlaybackToggleIcon({ playing, size }: { playing: boolean; size?: number }) {
  return <Icon name={playing ? 'pauseSolid' : 'playSolid'} size={size} />
}

export function SegmentSetting({
  title,
  value,
  options,
  compact,
  disabled,
  change
}: {
  title: string
  value: string
  options: string[][]
  /** 窄容器中仍可共用一行的三个短选项。 */
  compact?: boolean
  disabled?: (value: string) => boolean
  change: (value: string) => void
}) {
  return (
    <div className="segment-setting" data-compact={compact || undefined}>
      <span>{title}</span>
      <Segments
        label={title}
        items={options.map(([, name]) => name)}
        keys={options.map(([key]) => key)}
        disabled={disabled && options.map(([key]) => disabled(key))}
        value={Math.max(
          0,
          options.findIndex(([key]) => key === value)
        )}
        change={(index) => change(options[index][0])}
      />
    </div>
  )
}
