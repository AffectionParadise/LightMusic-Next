import { useId } from 'react'
import './queueSave.css'

type Props = {
  en: boolean
  total: number
  upcoming: number
  pending: boolean
  change: (pending: boolean) => void
}

export function QueueSaveScope({ en, total, upcoming, pending, change }: Props) {
  const id = useId()
  const tr = (zh: string, english: string) => (en ? english : zh)
  const options = [
    {
      key: 'all',
      title: tr('全部队列', 'Entire queue'),
      count: total,
      detail: total
        ? tr('按队列原顺序保存', 'In the original queue order')
        : tr('队列中暂无曲目', 'The queue is empty')
    },
    {
      key: 'upcoming',
      title: tr('接下来', 'Up next'),
      count: upcoming,
      detail: upcoming
        ? tr('仅含已排定曲目，不含当前曲目', 'Excludes the current track')
        : tr('暂无已排定的待播曲目', 'No tracks scheduled')
    }
  ]
  return (
    <div className="queue-save-scope">
      <div className="queue-save-heading">
        <strong id={id}>{tr('保存范围', 'Tracks to save')}</strong>
        <span id={id + '-note'}>{tr('保留重复曲目', 'Duplicates included')}</span>
      </div>
      <div
        className="decision-choices"
        role="radiogroup"
        aria-labelledby={id}
        aria-describedby={id + '-note'}
      >
        {options.map(({ key, title, count, detail }) => (
          <label key={key}>
            <span className="queue-save-title">
              <strong>{title}</strong>
              <span className="queue-save-count" id={id + key + '-count'}>
                {count.toLocaleString(en ? 'en-US' : 'zh-CN')}
                {en ? (count === 1 ? ' track' : ' tracks') : ' 首'}
              </span>
            </span>
            <small id={id + key}>{detail}</small>
            <input
              type="radio"
              name="queue-scope"
              value={key}
              aria-label={title}
              aria-describedby={id + key + '-count ' + id + key}
              checked={pending === (key === 'upcoming')}
              disabled={!count}
              onChange={() => change(key === 'upcoming')}
            />
          </label>
        ))}
      </div>
    </div>
  )
}
