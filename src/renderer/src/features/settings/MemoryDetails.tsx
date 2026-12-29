import { useState } from 'react'
import type { MemoryDetail } from '../../../../shared/storage'
import { sourceName } from '../../../../shared/catalogue'
import { Reveal } from '../../ui/Disclosure'
import { ClearField } from '../../ui/Inputs'
import { EmptyState } from '../../ui/EmptyState'
import { SearchX } from 'lucide-react'

export function MemoryDetails({
  en,
  detail,
  refresh,
  disabled
}: {
  en: boolean
  detail?: MemoryDetail
  refresh: () => void
  disabled: boolean
}) {
  const [open, toggle] = useState(false)
  const [query, filter] = useState('')
  const [busy, wait] = useState(false)
  const [usedOnly, showUsed] = useState(false)
  const [notice, tell] = useState('')
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  if (!detail) return null
  async function clear(kind: 'lyrics' | 'playlists' | 'mix' | 'source', source?: string) {
    if (busy || disabled) return
    wait(true)
    tell('')
    try {
      const raw = await window.light.send(
        kind === 'source'
          ? { type: 'clearMemoryRecords', kind, source: source! }
          : { type: 'clearMemoryRecords', kind }
      )
      if (!raw) return
      const { records } = JSON.parse(raw)
      tell(tr('已清理 ' + records + ' 条临时记录。', 'Cleared ' + records + ' temporary records.'))
      refresh()
    } catch {
      tell(tr('无法清理，请刷新后重试。', 'Refresh and try again.'))
    } finally {
      wait(false)
    }
  }
  const compact = (n: number) => Math.ceil(n / 1024) + ' KiB'
  const line = (
    title: string,
    desc: string,
    n: number,
    kind: 'lyrics' | 'playlists' | 'mix' | 'source',
    id?: string
  ) => (
    <div className="storage-item" key={id ?? kind}>
      <div>
        <strong>{title}</strong>
        <span>{desc}</span>
      </div>
      <div className="storage-amount">
        <strong>{n}</strong>
        <span>{tr('条记录', 'records')}</span>
      </div>
      <button
        type="button"
        className="pill storage-clear"
        aria-label={tr('清理', 'Clear ') + title}
        disabled={!n || busy || disabled}
        onClick={() => void clear(kind, id)}
      >
        {tr('清理', 'Clear')}
      </button>
    </div>
  )
  const used = detail.sources.filter((v) => v.browse + v.details + v.lyrics > 0)
  const shown = (usedOnly ? used : detail.sources)
    .filter((v) =>
      (sourceName(v.source) + ' ' + v.source).toLowerCase().includes(query.trim().toLowerCase())
    )
    .sort((a, b) => b.browse + b.details + b.lyrics - a.browse - a.details - a.lyrics)
  return (
    <div className="memory-details">
      <h5>{tr('独立清理 · 仅内存', 'Selective cleanup · Memory')}</h5>
      {line(
        tr('在线歌词', 'Online lyrics'),
        tr('文本数据', 'Text payload') + ' · ' + compact(detail.lyricBytes),
        detail.lyricCount,
        'lyrics'
      )}
      {line(
        tr('在线歌单', 'Online playlists'),
        tr('浏览与查询中的歌单页面和详情', 'Playlist pages and details included in browse and search'),
        detail.playlists,
        'playlists'
      )}
      {line(
        tr('混音特征', 'Mix features'),
        tr(
          'AutoMix 复用的分析结果，保留当前衔接',
          'Cached AutoMix results. The active transition is kept.'
        ),
        detail.mix,
        'mix'
      )}
      <div className="storage-buttons">
        <button type="button" className="pill" aria-expanded={open} onClick={() => toggle((v) => !v)}>
          {open ? tr('收起音源', 'Hide sources') : tr('按音源查看', 'By source')} · {detail.sources.length}
        </button>
      </div>
      <Reveal>
        {open && (
          <div>
            <p>
              {tr(
                '模块状态不代表网络可用性。仅统计可归属的目录与歌词记录。共享资源和会话不参与单独清理。',
                'Module status does not test connectivity. Counts cover attributable catalogue and lyric records. Shared data and sessions stay intact.'
              )}
            </p>
            <div className="memory-source-tools">
              <ClearField
                searchIcon="search"
                value={query}
                change={filter}
                clearLabel={tr('清空筛选', 'Clear filter')}
                aria-label={tr('筛选音源', 'Filter sources')}
                placeholder={tr('搜索音源', 'Find source')}
              />
              <button
                type="button"
                className="pill"
                aria-pressed={usedOnly}
                data-tip={usedOnly ? tr('显示全部', 'Show all') : undefined}
                onClick={() => showUsed((v) => !v)}
              >
                {tr('仅看有记录', 'With records')} · {used.length}
              </button>
            </div>
            <p role="status">
              {tr('当前显示 ' + shown.length + ' 个音源', 'Showing ' + shown.length + ' sources') +
                ' · ' +
                tr('共享记录 ', 'Shared records ') +
                detail.shared}
            </p>
            {!shown.length && (
              <EmptyState
                compact
                icon={SearchX}
                title={tr('未找到匹配的音源', 'No matching source')}
                description={tr('清除筛选后查看全部音源记录。', 'Clear the filter to view all source records.')}
              />
            )}
            {shown.map((v) =>
              line(
                sourceName(v.source),
                [
                  v.active ? tr('已加载', 'Loaded') : tr('未加载', 'Unavailable'),
                  tr('浏览 ', 'Browse ') + v.browse,
                  tr('详情 ', 'Details ') + v.details,
                  tr('歌词 ', 'Lyrics ') + v.lyrics,
                  ...(v.bytes ? [tr('合计约 ', 'Total approx. ') + compact(v.bytes)] : [])
                ].join(' · '),
                v.browse + v.details + v.lyrics,
                'source',
                v.source
              )
            )}
          </div>
        )}
      </Reveal>
      <Reveal>
        {notice && (
          <p role="status" className="storage-feedback">
            {notice}
          </p>
        )}
      </Reveal>
    </div>
  )
}
