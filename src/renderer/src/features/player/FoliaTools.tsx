import { ChevronRight } from 'lucide-react'
import { StemMixer } from './StemMixer'
import type { ReactNode } from 'react'
import { Icon } from '../../ui/Controls'
import { useDialogFocus } from '../../ui/Popups'
import { settingHelp } from '../settings/settingHelp'

type Props = {
  title: string
  en: boolean
  open: (panel: string) => void
  song: ReactNode
  audio: ReactNode
  playback: ReactNode
  lyrics: ReactNode
  segmentation?: ReactNode
  theme?: ReactNode
  autoHide: boolean
  change: (enabled: boolean) => void
}

// A dialog lets the volume editor and the existing popup menus retain their own
// keyboard behavior. Opening another panel replaces this one in the same layer.
export function FoliaTools({ title, en, open, song, audio, playback, lyrics, segmentation, theme, autoHide, change }: Props) {
  const dialog = useDialogFocus<HTMLElement>('foliaTools', '.folia-launch')
  return (
    <div className="backdrop folia-tools" onMouseDown={(e) => {
      if (e.target === e.currentTarget) open('')
    }}>
      <section className="dialog" ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        {song}
        <div className="folia-audio">{audio}</div>
        <h4>{en ? 'Playback' : '播放'}</h4>
        <div className="folia-actions">{playback}</div>
        <StemMixer en={en} />
        <div className="folia-tools-heading">
          <h4>{en ? 'Lyrics and visuals' : '歌词与画面'}</h4>
          <button type="button" className="link" onClick={() => open('settings:lyrics:foliaDisplay')}>
            {en ? 'Folia effects' : 'Folia 动效'}<ChevronRight size={15} aria-hidden />
          </button>
        </div>
        <div className="folia-actions">
          <button className="btn" onClick={() => open('style')}>
            <Icon name="style" /><span>{en ? 'Lyric style' : '歌词样式'}</span>
          </button>
          <button className="btn" onClick={() => open('background:visual')}>
            <Icon name="background" /><span>{en ? 'Background' : '背景'}</span>
          </button>
          {lyrics}
          {segmentation}
          {theme}
        </div>
        <label data-tip={settingHelp('foliaAutoHide', en)}>
          {en ? 'Auto-hide player bar' : '自动隐藏播放栏'}
          <input type="checkbox" checked={autoHide} onChange={(e) => change(e.target.checked)} />
        </label>
      </section>
    </div>
  )
}
