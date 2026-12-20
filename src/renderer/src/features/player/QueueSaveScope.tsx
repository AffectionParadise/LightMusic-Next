import { PlaylistChoices } from '../../ui/PlaylistChoices'
import './queueSave.css'

type Props = {
  en: boolean
  total: number
  upcoming: number
  pending: boolean
  change: (pending: boolean) => void
}

export function QueueSaveScope({ en, total, upcoming, pending, change }: Props) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const badge = (n: number) =>
    n.toLocaleString(en ? 'en-US' : 'zh-CN') + (en ? (n === 1 ? ' track' : ' tracks') : ' 首')
  const options = [
    {
      key: 'all',
      title: tr('全部队列', 'Entire queue'),
      badge: badge(total),
      disabled: !total,
      detail: total
        ? tr('按队列原顺序保存', 'In the original queue order')
        : tr('队列中暂无曲目', 'The queue is empty')
    },
    {
      key: 'upcoming',
      title: tr('接下来', 'Up next'),
      badge: badge(upcoming),
      disabled: !upcoming,
      detail: upcoming
        ? tr('仅含已排定曲目，不含当前曲目', 'Excludes the current track')
        : tr('暂无已排定的待播曲目', 'No tracks scheduled')
    }
  ] as const
  return (
    <PlaylistChoices
      label={tr('保存范围', 'Tracks to save')}
      note={tr('保留重复曲目', 'Duplicates included')}
      options={options}
      value={pending ? 'upcoming' : 'all'}
      change={(key) => change(key === 'upcoming')}
    />
  )
}
