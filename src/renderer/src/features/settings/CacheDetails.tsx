import { Waves, Cloud, Image, Boxes, Globe, ListMusic, Activity } from 'lucide-react'
import { describeBytes } from '../../../../shared/download'
import type { Prefs } from '../../../../shared/model'
import { useState, useEffect, useRef } from 'react'
import {
  type StorageReport,
  type CacheScope,
  type CleanupResult,
  mediaKinds,
  storageLabels
} from '../../../../shared/storage'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { SettingExplanation } from './SettingExplanation'
import { MemoryDetails } from './MemoryDetails'

export type Storage = ReturnType<typeof useStorage>
const icons = {
  pcm: Waves,
  streams: Cloud,
  images: Image,
  other: Boxes,
  web: Globe,
  queries: ListMusic,
  analysis: Activity
}
export const bytes = (n: number | null | undefined) => (n == null ? '—' : describeBytes(n))

export function useStorage(enabled: boolean, prefs: Prefs) {
  const [report, show] = useState<StorageReport | null>()
  const [revision, update] = useState(0)
  const [loading, scan] = useState(true)
  const [busy, mark] = useState<CacheScope>()
  const [result, finish] = useState<{ scope: CacheScope; value: CleanupResult | null }>()
  const refresh = () => update((n) => n + 1)
  useEffect(() => {
    if (!enabled) {
      show(undefined)
      finish(undefined)
      return
    }
    let current = true
    scan(true)
    void window.light
      .send({ type: 'storageReport' })
      .then((raw) => {
        if (current) show(JSON.parse(raw))
      })
      .catch(() => {
        if (current) show(null)
      })
      .finally(() => {
        if (current) scan(false)
      })
    return () => {
      current = false
    }
  }, [enabled, revision, prefs.diskCache, prefs.memoryReplay,prefs.lyricMemory, prefs.cachePolicy, prefs.cacheLimit, prefs.streamCacheLimit])

  async function clean(scope: CacheScope) {
    if (loading || busy) return
    mark(scope)
    finish(undefined)
    try {
      const raw = await window.light.send({ type: 'clearStorage', scope })
      if (raw) finish({ scope, value: JSON.parse(raw) })
    } catch {
      finish({ scope, value: null })
    } finally {
      mark(undefined)
      refresh()
    }
  }
  return { report, loading, busy, result, refresh, clean }
}

export function CacheDetails({ en, store }: { en: boolean; store: Storage }) {
  const { report, loading, busy, result, clean, refresh } = store
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const status = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (result && document.activeElement?.classList.contains('storage-clear')) {
      status.current?.focus({ preventScroll: true })
      status.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [result])
  const media = report?.media
  const available = media && mediaKinds.reduce((total, key) => total + media[key].available, 0)
  const total = media && mediaKinds.reduce((total, key) => total + media[key].bytes, 0)
  const files = media && mediaKinds.reduce((total, key) => total + media[key].count, 0)
  const queries = report?.queries
  const records = queries && queries.browse + queries.details + queries.tags
  const analysis = report?.analysis
  const label = (key: keyof typeof storageLabels) => storageLabels[key][en ? 1 : 0]
  const count = (n: number) =>
    en ? n.toLocaleString('en-US') + (n === 1 ? ' file' : ' files') : n.toLocaleString('zh-CN') + ' 个文件'
  const details = {
    pcm: cn('本地音频解码生成，保留当前曲目。', 'Decoded locally. The current track is kept.'),
    streams: cn(
      '用于本次运行的重播与定位，跳过正在读写的文件。',
      'Temporary playback data. Active reads and writes are kept.'
    ),
    images: cn(
      '仅清理超过 24 小时且曲库未引用的封面。',
      'Only unused artwork older than 24 hours can be cleared.'
    ),
    other: cn('运行索引与未识别文件，仅统计。', 'Runtime indexes and unrecognized files are kept.'),
    web: cn(
      '页面加载的图片等资源。清理后按需重新获取，保留登录状态。',
      'Resources such as online images reload on demand. Sign-ins are kept.'
    ),
    queries: queries
      ? cn(
          '发现页 ' +
            queries.browse +
            ' · 详情 ' +
            queries.details +
            ' · 分类 ' +
            queries.tags +
            '，保留搜索历史。',
          'Discover ' +
            queries.browse +
            ' · Details ' +
            queries.details +
            ' · Categories ' +
            queries.tags +
            '. Search history is kept.'
        )
      : '',
    analysis: cn(
      '清理曲库中未使用的响度测量。保留当前曲目、已应用的响度目标和播放标记。',
      'Remove unused loudness measurements from the library. Keep the active track, applied targets and playback markers.'
    )
  }
  function feedback(scope: CacheScope) {
    if (result?.scope !== scope) return null
    const r = result.value
    const parts = r
      ? [
          r.files ? count(r.files) + ' · ' + bytes(r.bytes) : r.bytes ? bytes(r.bytes) : '',
          r.records ? cn(r.records + ' 条记录', r.records + ' records') : '',
          r.web ? cn('网络资源', 'web resources') : ''
        ].filter(Boolean)
      : []
    return (
      <div ref={status} tabIndex={-1} className="storage-feedback" role="status">
        {r ? (
          <>
            {parts.length
              ? cn('已清理 ', 'Cleared ') + parts.join(' · ')
              : r.failed
                ? cn('本次未完成清理', 'Cleanup incomplete')
                : cn('没有可清理的项目', 'Nothing available to clear')}
            {!!r.failed &&
              cn(
                '。部分项目未清理，请检查权限后重试。',
                '. Some items could not be cleared. Check permissions and retry.'
              )}
          </>
        ) : (
          cn('清理失败，请刷新后重试。', 'Unable to clear. Refresh and retry.')
        )}
      </div>
    )
  }
  function action(scope: CacheScope, allowed: boolean) {
    const bulk = scope === 'all'
    const name = bulk ? cn('清理缓存', 'Clear caches') : cn('清理', 'Clear')
    return (
      <button
        type="button"
        className={'pill storage-clear' + (bulk ? ' storage-bulk' : '')}
        disabled={!allowed}
        aria-disabled={loading || !!busy || !allowed}
        aria-label={bulk ? name : cn('清理' + label(scope), 'Clear ' + label(scope))}
        onClick={() => void clean(scope)}
      >
        {busy === scope ? <BusyIcon size={14} inline={false} /> : bulk && <Icon name="clearCache" size={14} />}
        {busy === scope ? cn('清理中…', 'Clearing…') : name}
      </button>
    )
  }
  return (
    <>
      <div className="cache-summary">
        <SettingExplanation
          pref="cacheUsage"
          en={en}
          title={cn('媒体缓存', 'Media cache')}
          action={
            <button type="button" className="pill" disabled={loading || !!busy} onClick={refresh}>
              {loading ? <BusyIcon size={14} inline={false} /> : <Icon name="scanCache" size={14} />}
              {loading ? cn('统计中…', 'Scanning…') : cn('刷新统计', 'Refresh')}
            </button>
          }
        />
        <div className="storage-head" aria-live="polite">
          <strong>{total == null && loading ? '…' : bytes(total)}</strong>
          {media && (
            <span>
              {count(files!)} · {cn('可释放 ', 'Reclaimable ')}
              {bytes(available)}
            </span>
          )}
        </div>
        <div className="storage-meter" aria-hidden>
          {media &&
            mediaKinds.map((key) => (
              <i
                key={key}
                data-kind={key}
                style={{ width: total ? (media[key].bytes / total) * 100 + '%' : 0 }}
              />
            ))}
        </div>
        <Reveal>{report && (
          <p>
            {cn('统计于 ', 'Checked ')}
            {new Date(report.checked).toLocaleTimeString(en ? 'en-US' : 'zh-CN', {
              hour: '2-digit',
              minute: '2-digit'
            })}{' '}
            ·{' '}
            {cn(
              '仅计算当前媒体目录，网络资源和曲库数据另列。',
              'Media folder only. Web resources and library data are listed separately.'
            )}
          </p>
        )}</Reveal>
        <Reveal>{!loading && !media && (
          <p role="alert">
            {cn(
              '无法读取媒体缓存，请检查目录权限并刷新。',
              'Cannot read media cache. Check permissions and refresh.'
            )}
          </p>
        )}</Reveal>
        <Reveal>{!!media?.skipped && (
          <p>{cn('已跳过链接或无法读取的文件。', 'Links or inaccessible files were skipped.')}</p>
        )}</Reveal>
      </div>
      <div className="storage-list">
        {mediaKinds.map((key) => {
          const data = media?.[key],
            Icon = icons[key]
          return (
            <div key={key} data-kind={key} role="group" aria-label={label(key)}>
              <div className="storage-item">
                <Icon aria-hidden />
                <div>
                  <strong>{label(key)}</strong>
                  <span>
                    {data && count(data.count) + ' · '}
                    {details[key]}
                    {key === 'streams' && !!report?.replayBytes && cn(' 另占内存 ', ' Also in memory: ') + bytes(report.replayBytes)}
                  </span>
                </div>
                <div className="storage-amount">
                  <strong>{bytes(data?.bytes)}</strong>
                  {!!data?.removable && data.count !== data.removable && (
                    <span>
                      {cn('可清 ', 'Free ')}
                      {bytes(data.available)}
                    </span>
                  )}
                </div>
                {key === 'other' ? (
                  <span className="storage-keep">{cn('保留', 'Kept')}</span>
                ) : (
                  action(key, !!data?.removable || (key === 'streams' && !!report?.replayBytes))
                )}
              </div>
              {key !== 'other' && feedback(key)}
            </div>
          )
        })}
      </div>
      <div className="storage-actions">
        <span>
          {cn(
            '一并清理网络资源与查询结果。保留音频分析、原曲、下载和备份。',
            'Includes web and query caches. Keeps analysis, original files, downloads and backups.'
          )}
        </span>
        {action('all', !!(mediaKinds.some((k) => media?.[k].removable) || report?.replayBytes || records || report?.web || report?.memory?.lyricCount))}
      </div>
      {feedback('all')}
      <div className="storage-extra">
        <MemoryDetails detail={report?.memory} en={en} disabled={!!busy||loading} refresh={refresh}/>
        <h5>{cn('网络与分析数据', 'Network and analysis data')}</h5>
        {(['web', 'queries', 'analysis'] as const).map((key) => {
          const Icon = icons[key]
          const value =
            key === 'web'
              ? bytes(report?.web)
              : key === 'queries'
                ? records == null
                  ? '—'
                  : cn(records + ' 条', records + ' records')
                : analysis
                  ? cn(
                      analysis.tracks + ' 曲 · ' + analysis.albums + ' 专辑',
                      analysis.tracks + ' tracks · ' + analysis.albums + ' albums'
                    )
                  : '—'
          return (
            <div key={key} data-kind={key} role="group" aria-label={label(key)}>
              <div className="storage-item">
                <Icon aria-hidden />
                <div>
                  <strong>{label(key)}</strong>
                  <span>{details[key]}</span>
                </div>
                <div className="storage-amount">
                  <strong>{value}</strong>
                  {key === 'queries' && <span>{cn('仅内存', 'Memory only')}</span>}
                  {key === 'analysis' && analysis && (
                    <span>
                      {cn('可清 ' + analysis.removable + ' 项', analysis.removable + ' removable')}
                    </span>
                  )}
                </div>
                {action(
                  key,
                  !!(key === 'web' ? report?.web : key === 'queries' ? records : analysis?.removable)
                )}
              </div>
              {feedback(key)}
            </div>
          )
        })}
      </div>
    </>
  )
}
