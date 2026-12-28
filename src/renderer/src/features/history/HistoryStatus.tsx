import { BusyIcon } from '../../ui/BusyIcon'
import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import { type HistoryFilter } from '../../../../core/historyView'
import { Icon } from '../../ui/Controls'

export function RefreshNotice({ en }: { en: boolean }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 300)
    return () => clearTimeout(timer)
  }, [])
  return visible ? (
    <div className="hist-loading hist-refresh" role="status">
      <BusyIcon inline={false} />
      {en ? 'Refreshing history…' : '正在更新历史…'}
    </div>
  ) : null
}

type EmptyProps = {
  en: boolean
  error: boolean
  waiting: boolean
  loading: boolean
  focus: boolean
  f: HistoryFilter
  busy: boolean
  retry: () => void
  clear: () => void
  library: (id: string) => void
}

export function HistoryEmpty({ en, error, waiting, loading, focus, f, busy, retry, clear, library }: EmptyProps) {
  const t = (zh: string, eng: string) => en ? eng : zh
  return (
    <div className="hist-empty">
      {!error && (waiting || loading) ? <BusyIcon inline={false} size={29} /> : <History size={29} />}
      <b>
        {error
          ? t('无法读取历史', 'History unavailable')
          : waiting
            ? t('正在筛选历史…', 'Filtering history…')
            : loading
              ? t('正在读取历史…', 'Loading history…')
              : focus
                ? t('没有符合条件的记录', 'No matching plays')
                : f.view === 'resume'
                  ? t('还没有待续听的内容', 'Nothing to resume')
                  : t('从下一次播放开始', 'Your next play will appear here')}
      </b>
      {!busy && (
        <p>
          {f.reportOnly
            ? t(
                '早期报告只保存分时统计。已过期的明细也不会在此显示。',
                'Older reports kept time totals only. Expired details are unavailable.'
              )
            : f.view === 'resume' && !focus
              ? t(
                  '播放至少 3 秒后中断的内容会显示在这里。',
                  'Stop after at least 3 seconds to resume here.'
                )
              : focus
                ? t('请尝试其他日期或关键词。', 'Try another date or keyword.')
                : t(
                    '成功播放后，记录会按时间出现在这里。',
                    'Playback history starts when audio starts.'
                  )}
        </p>
      )}
      {(!busy || error) && (
        <button className="pill" onClick={error ? retry : focus ? clear : () => library('local')}>
          <Icon name={error ? 'refresh' : focus ? 'clearFilters' : 'local'} size={15} />
          {error
            ? t('重试', 'Retry')
            : focus
              ? t('清除筛选', 'Reset filters')
              : t('前往曲库', 'Open library')}
        </button>
      )}
    </div>
  )
}
