import { Btn } from '../App'
import { Icon } from './Controls'
import './directoryPlay.css'

// A sibling of the directory link, so opening and playing have separate hit targets.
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
