import { Headphones, MonitorPlay } from 'lucide-react'
import { localizedCount, playCount } from '../../../../shared/playCount'
import './playCount.css'

type Props = {
  value?: number
  en: boolean
  video?: boolean
  exact?: boolean
}

export function PlayCount({ value, en, video = false, exact = false }: Props) {
  const n = playCount(value)
  if (n == null) return null
  const full = n.toLocaleString(en ? 'en-US' : 'zh-CN')
  const unit = video ? 'view' : 'play'
  const label = en ? full + ' ' + unit + (n === 1 ? '' : 's') : full + ' 次播放'
  const Glyph = video ? MonitorPlay : Headphones
  return (
    <span
      className={exact ? 'play-count exact' : 'play-count'}
      role="img"
      data-tip={exact ? undefined : label}
      aria-label={label}
    >
      <Glyph aria-hidden />
      {exact ? label : localizedCount(n, en)}
    </span>
  )
}
