import { Btn } from './Btn'
import { Icon } from './Controls'
import './directoryPlay.css'

// 与目录链接同级，打开和播放有独立点击区域。
export function DirectoryPlay({
  en,
  play,
  disabled,
  compact
}: {
  en: boolean
  play: () => void
  disabled?: boolean
  compact?: boolean
}) {
  return (
    <Btn
      cls={compact ? 'tile-play primary compact' : 'tile-play primary'}
      title={en ? 'Play all songs' : '播放全部歌曲'}
      disabled={disabled}
      click={(event) => {
        event.stopPropagation()
        play()
      }}
    >
      <Icon name="playSolid" size={compact ? 12 : 16} />
    </Btn>
  )
}
