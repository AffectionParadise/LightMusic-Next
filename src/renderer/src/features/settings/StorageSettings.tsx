import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  Cloud,
  Database,
  FolderInput,
  Globe,
  HardDrive,
  History,
  Image,
  ListMusic,
  RotateCcw,
  Waves
} from 'lucide-react'
import { describeBytes } from '../../../../shared/download'
import {
  mediaKinds,
  storageLabels,
  streamLimit,
  type CacheScope,
  type CleanupResult,
  type StorageReport
} from '../../../../shared/storage'
import type { Prefs } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { SegmentSetting } from '../../ui/Controls'
import { Spinner } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import type { SettingSection } from './SettingsPanel'
import { MemoryDetails } from './MemoryDetails'
import { PreferenceTransfer } from './PreferenceTransfer'
import catalog from '../../../../shared/catalog.json'
import './storage.css'

type Part = Pick<Shared, 's' | 'en' | 'set'>
type Storage = ReturnType<typeof useStorage>
const icons = {
  pcm: Waves,
  streams: Cloud,
  images: Image,
  other: Boxes,
  web: Globe,
  queries: ListMusic,
  analysis: Activity
}
const bytes = (n: number | null | undefined) => (n == null ? '—' : describeBytes(n))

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

function CacheDetails({ en, store }: { en: boolean; store: Storage }) {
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
        {report && (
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
        )}
        {!loading && !media && (
          <p role="alert">
            {cn(
              '无法读取媒体缓存，请检查目录权限并刷新。',
              'Cannot read media cache. Check permissions and refresh.'
            )}
          </p>
        )}
        {!!media?.skipped && (
          <p>{cn('已跳过链接或无法读取的文件。', 'Links or inaccessible files were skipped.')}</p>
        )}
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

function CacheFolder({ en }: { en: boolean }) {
  const [location, show] = useState<{
    active: string
    next: string
    custom: boolean
    unavailable: boolean
  }>()
  const [busy, wait] = useState(false)
  const [message, notify] = useState('')
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  async function request(
    type: 'cacheLocation' | 'chooseCacheFolder' | 'defaultCacheFolder' | 'openCacheFolder' | 'copy'
  ) {
    wait(true)
    notify('')
    try {
      if (type === 'copy' && location) {
        await navigator.clipboard.writeText(location.active)
        notify(cn('已复制路径', 'Path copied'))
      } else if (type === 'openCacheFolder') {
        if (await window.light.send({ type }))
          notify(cn('无法打开当前目录', 'Cannot open the current folder'))
      } else if (type !== 'copy') {
        show(JSON.parse(await window.light.send({ type })))
      }
    } catch {
      notify(
        type === 'copy'
          ? cn('请选中路径后手动复制。', 'Select the path to copy it manually.')
          : cn('无法使用该目录，请检查读写权限。', 'Cannot access the folder. Check permissions.')
      )
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void request('cacheLocation')
  }, [])
  return (
    <>
      <SettingExplanation
        pref="cacheLocation"
        title={cn('缓存目录', 'Cache folder')}
        en={en}
        action={
          <div className="row storage-buttons">
            <button
              type="button"
              className="pill"
              disabled={busy}
              onClick={() => void request('chooseCacheFolder')}
            >
              <Icon name="chooseCache" size={15} />
              {cn('选择目录', 'Choose')}
            </button>
            {(location?.custom || location?.unavailable) && (
              <button
                type="button"
                className="pill"
                disabled={busy}
                onClick={() => void request('defaultCacheFolder')}
              >
                <Icon name="resetPath" size={15} />
                {cn('恢复默认', 'Reset')}
              </button>
            )}
          </div>
        }
      />
      {location && (
        <div className="storage-path">
          <HardDrive aria-hidden size={17} />
          <div>
            <strong>{cn('当前目录', 'Active folder')}</strong>
            <span>{location.active}</span>
          </div>
          <div className="storage-buttons">
            <button type="button" className="pill" disabled={busy} onClick={() => void request('copy')}>
              <Icon name="copyPath" size={14} />
              {cn('复制', 'Copy')}
            </button>
            <button
              type="button"
              className="pill"
              disabled={busy}
              onClick={() => void request('openCacheFolder')}
            >
              <Icon name="cacheFolder" size={14} />
              {cn('打开', 'Open')}
            </button>
          </div>
        </div>
      )}
      <div className="storage-notice" aria-live="polite">
        <Reveal>
          {location && location.next !== location.active && (
            <p>
              {cn('重启后使用', 'After restart')} · {location.next}
            </p>
          )}
        </Reveal>
        <Reveal>
          {location?.unavailable && (
            <p>{cn('所选目录不可用，已使用默认目录。', 'Selected folder unavailable. Using default.')}</p>
          )}
        </Reveal>
        <Reveal>{message && <p>{message}</p>}</Reveal>
      </div>
      <p>
        {cn(
          '切换目录需重启，旧文件不会移动或删除。',
          'Folder changes take effect after restart. Old files stay in place.'
        )}
      </p>
    </>
  )
}

function Policy({ en, s, set }: Part) {
  const p = s.prefs
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const separate = p.streamCacheLimit >= 0
  const limited = p.cachePolicy === 'trim' || p.cachePolicy === 'overflow'
  const shared = p.diskCache && !separate
  const title = cn('转码音频清理策略', 'Converted audio cleanup')
  const convertedTitle = limited
    ? cn('转码容量上限（MiB）', 'Converted limit (MiB)')
    : cn('默认容量上限（MiB）', 'Default limit (MiB)')
  const onlineTitle = cn('单独限制在线音频容量', 'Separate online limit')
  const spinner = (key: 'cacheLimit' | 'streamCacheLimit', label: string) => (
    <Spinner
      label={label}
      min={0}
      max={4096}
      rejectInvalid
      value={p[key]}
      change={(value) => set({ [key]: value })}
    />
  )
  const capacity = (
    <SettingExplanation
      en={en}
      title={convertedTitle}
      pref="cacheLimit"
      action={spinner('cacheLimit', convertedTitle)}
    />
  )
  const limitTitle = cn('在线容量上限（MiB）', 'Online limit (MiB)')
  return (
    <>
      <SettingExplanation pref="cachePolicy" title={title} en={en}>
        <SegmentSetting
          title={title}
          value={p.cachePolicy}
          options={[
            ['trim', cn('按上限', 'Limit')],
            ['overflow', cn('超限清空', 'If over')],
            ['exit', cn('退出清空', 'On exit')],
            ['manual', cn('仅手动', 'Manual')]
          ]}
          change={(cachePolicy) => set({ cachePolicy })}
        />
      </SettingExplanation>
      <Reveal>{limited && capacity}</Reveal>
      <SettingRow pref="memoryReplay" title={cn('同音质重播使用内存缓存', 'Replay from memory at the same quality')} en={en}>
        <input
          type="checkbox"
          checked={p.memoryReplay}
          disabled={p.diskCache}
          onChange={(e) => set({ memoryReplay: e.target.checked })}
        />
      </SettingRow>
      <SettingRow pref="lyricMemory" title={cn('短时缓存公开歌词','Cache public lyrics briefly')} en={en}>
        <input type="checkbox" checked={p.lyricMemory} onChange={e=>set({lyricMemory:e.target.checked})} />
      </SettingRow>
      <SettingRow pref="diskCache" title={cn('将在线音频缓存到磁盘', 'Cache online audio on disk')} en={en}>
        <input
          type="checkbox"
          checked={p.diskCache}
          onChange={(e) => set({ diskCache: e.target.checked })}
        />
      </SettingRow>
      <Reveal>
        {p.diskCache && (
          <>
            <SettingExplanation
              pref="streamCacheLimit"
              title={onlineTitle}
              en={en}
              detail={
                <Reveal className="storage-online-limit">
                  {separate && (
                    <div className="setting-line">
                      <span>{limitTitle}</span>
                      {spinner('streamCacheLimit', limitTitle)}
                    </div>
                  )}
                </Reveal>
              }
            >
              <label>
                <span>{onlineTitle}</span>
                <input
                  type="checkbox"
                  checked={separate}
                  onChange={(e) => set({ streamCacheLimit: e.target.checked ? p.cacheLimit : -1 })}
                />
              </label>
            </SettingExplanation>
            <Reveal>{!limited && shared && capacity}</Reveal>
            <p>
              {streamLimit(p) === 0
                ? cn('上限为 0，在线音频不会缓存。', 'Zero capacity disables online caching.')
                : cn(
                    '本次运行最多缓存 ' + streamLimit(p) + ' MiB 在线音频，退出时清除。',
                    'Up to ' + streamLimit(p) + ' MiB of online audio is kept until you quit.'
                  )}
            </p>
          </>
        )}
      </Reveal>
      <CacheFolder en={en} />
    </>
  )
}

function Copies({ en, store }: { en: boolean; store: Storage }) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const copies = store.report?.copies
  const labels = {
    library: cn('当前曲库', 'Current library'),
    previous: cn('上次保存', 'Previous save'),
    latest: cn('最近导入前', 'Before last import'),
    earlier: cn('较早导入前', 'Before prior import')
  }
  return (
    <>
      <div className="storage-copies">
        {(['library', 'previous', 'latest', 'earlier'] as const).map((key) => {
          const copy = copies?.[key]
          const Icon = key === 'library' || key === 'previous' ? Database : History
          return (
            <div key={key}>
              <Icon aria-hidden size={16} />
              <strong>{labels[key]}</strong>
              <span>
                {copy
                  ? new Date(copy.modified).toLocaleString(en ? 'en-US' : 'zh-CN', {
                      dateStyle: 'medium',
                      timeStyle: 'short'
                    })
                  : !copies
                    ? '—'
                    : cn('暂无', 'None')}
              </span>
              <b>{bytes(copy?.bytes)}</b>
            </div>
          )
        })}
      </div>
      <p>
        {cn(
          '上次保存的副本用于故障恢复。回滚仅支持最近两次导入前的快照，会替换曲库和设置并重启。',
          'The previous save is for recovery. Rollback restores the library and settings from either of the last two pre-import snapshots and restarts the app.'
        )}
      </p>
    </>
  )
}

function Backup({ en, store,theme }: { en: boolean; store: Storage;theme:string }) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const [pending, mark] = useState('')
  const [display, selecting] = useState(false)
  const [message, notify] = useState('')
  async function run(
    type: 'legacy' | 'legacyFolder' | 'backup' | 'restore' | 'exportDisplay' | 'importDisplay'
  ) {
    if (pending) return
    mark(type)
    selecting(type === 'exportDisplay' || type === 'importDisplay')
    notify('')
    try {
      const result = await window.light.send({ type })
      notify(result)
      if (result && (type === 'legacy' || type === 'legacyFolder')) store.refresh()
    } catch {
      notify(
        cn('操作失败，请检查文件与访问权限。', 'Operation failed. Check the file and its permissions.')
      )
    } finally {
      mark('')
    }
  }
  const feedback = (
    <Reveal>
      {message && (
        <div role="status" className="storage-feedback">
          {message}
        </div>
      )}
    </Reveal>
  )
  return (
    <>
      <SettingExplanation
        pref="displayTransfer"
        title={cn('显示偏好', 'Display preferences')}
        en={en}
        action={
          <div className="storage-buttons">
            <button
              type="button"
              className="pill"
              aria-disabled={!!pending}
              onClick={() => void run('exportDisplay')}
            >
              <ArrowUpFromLine size={15} aria-hidden />
              {cn('导出偏好', 'Export')}
            </button>
            <button
              type="button"
              className="pill"
              aria-disabled={!!pending}
              onClick={() => void run('importDisplay')}
            >
              <ArrowDownToLine size={15} aria-hidden />
              {cn('导入偏好', 'Import')}
            </button>
          </div>
        }
      />
      <p>
        {cn(
          '在设备间迁移外观、歌词效果与频谱样式。自定义主题和图片需另行复制。',
          'Transfer appearance, lyric effects and spectrum styles. Copy custom themes and images separately.'
        )}
      </p>
      {display && feedback}
      <PreferenceTransfer en={en} builtIn={catalog.themes.some(t=>t.id===theme)} />
      <h5 className="storage-subheading">{cn('歌单与曲库', 'Playlists & library')}</h5>
      <p>
        {cn(
          '备份不包含音乐文件。完整导入旧版数据会替换队列和历史，合并歌单与收藏会保留当前播放和设置。',
          'Backups exclude music files. A full legacy import replaces the queue and history. Merging lists and favorites preserves playback and settings.'
        )}
      </p>
      {(
        [
          [
            'legacyFolder',
            FolderInput,
            cn('导入旧版目录', 'Import legacy folder'),
            cn('选择含 config.lmd 的旧版目录', 'Migrate from a Java folder with config.lmd')
          ],
          [
            'legacy',
            ArrowDownToLine,
            cn('导入 LMD / JSON', 'Import LMD / JSON'),
            cn('JSON 仅合并歌单与收藏', 'JSON merges playlists and favorites only')
          ],
          [
            'backup',
            ArrowUpFromLine,
            cn('备份列表', 'Backup'),
            cn('导出 JSON，音乐文件需另行复制', 'Export JSON and copy music files separately')
          ],
          [
            'restore',
            RotateCcw,
            cn('回滚导入', 'Rollback'),
            cn('选择导入前快照并重启', 'Choose a pre-import snapshot and restart')
          ]
        ] as const
      ).map(([action, ActionIcon, label, summary]) => (
        <SettingExplanation
          key={action}
          pref={action}
          title={label}
          en={en}
          action={
            <button
              type="button"
              className="pill import-action"
              aria-disabled={!!pending}
              onClick={() => void run(action)}
            >
              <ActionIcon size={16} aria-hidden />
              {label}
            </button>
          }
        >
          <span className="import-summary">{summary}</span>
        </SettingExplanation>
      ))}
      {!display && feedback}
    </>
  )
}

export function storageSections(parts: Part, store: Storage): SettingSection[] {
  const { en } = parts
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  return [
    {
      title: cn('空间占用', 'Usage'),
      keywords:
        '缓存 缓存占用 清理 图片 封面 转码 在线音频 响度 专辑 分析 磁盘 内存 cache usage clear disk memory artwork audio',
      entries: [
        cn('媒体缓存', 'Media cache'),
        cn('按音源查看','By source'),cn('混音特征','Mix features'),cn('在线歌单','Online playlists'),cn('在线歌词','Online lyrics'),
        ...([...mediaKinds, 'web', 'queries', 'analysis'] as const).map(
          (k) => storageLabels[k][en ? 1 : 0]
        ),
        cn('清理缓存', 'Clear caches')
      ],
      body: <CacheDetails en={en} store={store} />
    },
    {
      title: cn('缓存策略与目录', 'Cache policy'),
      keywords: '缓存在线音频 内存 重播 磁盘 缓存 空间 上限 在线容量上限 默认容量上限 退出 清空 位置 路径 手动 cache location online limit default limit exit manual',
      entries: [
        cn('转码音频清理策略', 'Converted audio cleanup'),
        cn('同音质重播使用内存缓存', 'Replay from memory at the same quality'),
        cn('将在线音频缓存到磁盘', 'Cache online audio on disk'),
        cn('转码容量上限（MiB）', 'Converted limit (MiB)'),
        cn('单独限制在线音频容量', 'Separate online limit'),
        cn('缓存目录', 'Cache folder')
      ],
      body: <Policy {...parts} />
    },
    {
      title: cn('曲库与快照', 'Snapshots'),
      keywords: '曲库文件 上次保存 历史 快照 library save snapshots',
      body: <Copies en={en} store={store} />
    },
    {
      title: cn('导入与备份', 'Import & backup'),
      keywords:
        'LM1 Folia 外观分享码 分组迁移 Java 迁移 旧版 config.lmd.bak JSON 恢复 快照 合并 歌单 收藏 回滚 历史 导入与备份 Import backup restore migration snapshot merge rollback',
      entries: [
        cn('显示偏好', 'Display preferences'),
        cn('分享与分组迁移','Sharing and migration'),
        cn('外观分享码','Display code'),
        cn('选择导出分组','Export groups'),
        cn('导出偏好', 'Export'),
        cn('导入偏好', 'Import'),
        cn('导入旧版目录', 'Import legacy folder'),
        cn('导入 LMD / JSON', 'Import LMD / JSON'),
        cn('备份列表', 'Backup'),
        cn('回滚导入', 'Rollback')
      ],
      body: <Backup en={en} store={store} theme={parts.s.prefs.theme} />
    }
  ]
}
