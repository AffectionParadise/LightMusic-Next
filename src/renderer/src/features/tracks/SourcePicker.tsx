import { BusyIcon } from '../../ui/BusyIcon'
import { Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { useEffect, useRef, useState } from 'react'
import { captureRowClick, isRowDoubleClick } from '../../ui/rowActions'
import {
  Check,
  CircleAlert,
  LoaderCircle,
  SearchX
} from 'lucide-react'
import { sourceName } from '../../../../shared/catalogue'
import { active, duration, trackByline, type Track } from '../../../../shared/model'
import {
  deliveredLevel,
  qualityName,
  streamTier,
  type SourceProbe,
  type AudioLevel
} from '../../../../shared/quality'
import type { Shared } from '../../App'
import { SourceBadge, QualityBadge, sourceIcon } from './TrackBadges'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './sourcePicker.css'

export function SourcePicker({ s, en, open }: Pick<Shared, 's' | 'en' | 'open'>) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const current = active(s)
  const [session] = useState(s.session)
  const [attempt, refresh] = useState(0)
  const [choices, setChoices] = useState<Track[]>()
  const [picked, select] = useState('')
  const [error, fail] = useState('')
  const [pending, wait] = useState('')
  const [measured, measure] = useState<Record<string, SourceProbe | null>>({})
  const [levels, setLevels] = useState<Record<string, AudioLevel | undefined>>({})
  const requests = useRef(new Map<string, Promise<SourceProbe | undefined>>())
  const selected = picked || choices?.find((t) => measured[t.id] !== null)?.id || ''
  const [checking, check] = useState(false)
  const token = useRef('')
  const recording = s.actualRecording || current
  const source = s.embeddedSource || s.actualSource || current?.source
  const group = useRef<HTMLDivElement>(null)
  const original = s.actualSource ? current : undefined
  const count = (choices?.length || 0) + Number(!!original) + Number(!!recording)
  useEffect(() => {
    if (error) group.current?.querySelector('[data-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [error])
  useEffect(() => {
    if (session !== s.session) open('info')
  }, [session, s.session, open])
  useEffect(() => {
    const key = crypto.randomUUID()
    token.current = key
    measure({})
    setLevels({})
    requests.current.clear()
    check(false)
    setChoices(undefined)
    fail('')
    select('')
    void window.light
      .findSources(session, key)
      .then((items) => {
        if (token.current !== key) return
        setChoices(items)
        void inspect(items)
      })
      .catch(() => {
        if (token.current !== key) return
        setChoices([])
        fail(en ? 'Search failed. Check your connection and try again.' : '搜索失败，请检查网络后重新匹配')
      })
    return () => {
      token.current = ''
      window.light.cancelSources(key)
    }
  }, [session, attempt, en])

  function probe(id: string) {
    const key = token.current
    const cached = requests.current.get(id)
    if (cached) return cached
    const request = window.light.inspectSource(session, key, id).catch(() => undefined)
    requests.current.set(id, request)
    void request.then((result) => {
      if (token.current === key && requests.current.get(id) === request)
        measure((prev) => ({ ...prev, [id]: result || null }))
    })
    return request
  }
  async function inspect(items: Track[]) {
    const key = token.current
    if (!key || !recording) return
    check(true)
    setLevels({})
    measure({})
    requests.current.clear()
    // Give each provider a turn before checking more editions from the same catalogue.
    const providers = new Set<string | undefined>()
    const queue = [...(original ? [original] : []), recording]
    const later: Track[] = []
    for (const item of items) {
      if (providers.has(item.source)) later.push(item)
      else queue.push(item)
      providers.add(item.source)
    }
    queue.push(...later)
    async function worker() {
      while (token.current === key) {
        const item = queue.shift()
        if (!item) return
        await probe(item.id)
      }
    }
    await Promise.all([worker(), worker()])
    if (token.current === key) check(false)
  }
  function levelPicker(item: Track, target: 'current' | 'original' | 'candidate') {
    const result = measured[item.id]
    const options = result?.verified || []
    const name =
      target === 'current'
        ? cn('切换音质', 'Play at')
        : target === 'original'
          ? cn('原音源音质', 'Original quality')
          : cn('播放音质', 'Playback quality')
    const currentTier = deliveredLevel(s.actualQuality)
    const value =
      target === 'current'
        ? options.find((o) => o.tier === currentTier)?.tier
        : (levels[item.id] ?? options[0]?.tier)
    if (!options.length)
      return (
        <span className="level-placeholder">
          {result === undefined && <BusyIcon size={13} />}
          {result === undefined
            ? cn('检测中…', 'Checking…')
            : result
              ? cn('未识别档位', 'Unidentified')
              : '—'}
        </span>
      )
    return (
      <select
        className="source-level"
        aria-label={name + ' · ' + sourceName(item.source) + ' · ' + item.title}
        value={value ?? ''}
        disabled={!!pending || !choices}
        onChange={(e) => {
          const option = options.find((o) => String(o.tier) === e.target.value)
          if (!option) return
          if (target === 'current') {
            void apply(item.id, option.tier)
            return
          }
          if (target === 'candidate') select(item.id)
          fail('')
          setLevels((prev) => ({ ...prev, [item.id]: option.tier }))
        }}
      >
        {value === undefined && (
          <option value="" disabled hidden>
            {name}
          </option>
        )}
        {options.map((o) => (
          <option
            className="source-option"
            style={sourceIcon(streamTier(o.label)!, 'quality')}
            key={o.tier}
            value={o.tier}
          >
            {qualityName(o.tier, en)}
          </option>
        ))}
      </select>
    )
  }
  function qualityOf(item: Track) {
    const result = measured[item.id]
    if (result === undefined) return <LoaderCircle className="source-spinner" size={14} />
    const quality = result?.verified.find((o) => o.tier === levels[item.id])?.label ?? result?.label
    if (!quality || quality === '—')
      return <small>{quality ? cn('音质未知', 'Unknown') : cn('暂不可用', 'Unavailable')}</small>
    return (
      <>
        <QualityBadge track={{ source: item.source }} quality={quality} en={en} probe />
        <small data-tip={quality}>{quality}</small>
      </>
    )
  }
  async function apply(id: string, requested = levels[id]) {
    const key = token.current
    if (!key || pending || !id) return
    wait(id)
    fail('')
    try {
      // Replay the request that actually yielded the best stream. A provider
      // can map a high-tier request to an entirely different rendition.
      const result = await probe(id)
      const quality =
        requested === undefined ? result?.level : result?.verified.find((o) => o.tier === requested)?.level
      if (token.current !== key) return
      if (quality === undefined) {
        fail(
          cn(
            '未检测到可播放音频，请重新检测或选择其他版本',
            'No stream found. Recheck or choose another source.'
          )
        )
        return
      }
      const message = await window.light.send({ type: 'switchSource', id, session, token: key, quality })
      if (token.current !== key) return
      if (message) fail(message)
      else open('info')
    } catch {
      if (token.current === key) fail(cn('换源失败，请稍后重试', 'Could not switch. Please try again.'))
    } finally {
      if (token.current === key) wait('')
    }
  }
  if (!current || !recording) return null
  const peak = measured[recording.id]
  return (
    <div className="recording-picker">
      <div className="source-now">
        <img
          src={recording.cover || current.cover || fallback}
          alt=""
          onError={(e) => {
            if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback
          }}
        />
        <div className="source-descr">
          <small>
            {cn('当前播放', 'Now playing')} · {sourceName(source)}
          </small>
          <strong data-tip={recording.title}>{recording.title}</strong>
          <span data-tip={trackByline(recording)}>{trackByline(recording)}</span>
        </div>
        <div className="source-playing">
          <span>
            <QualityBadge track={{ source }} quality={s.actualQuality} en={en} />
            {s.actualQuality || duration(s.duration || current.duration)}
          </span>
          <span className="source-peak">
            {peak?.label && peak.label === s.actualQuality ? (
              cn('已是实测最高', 'Playing the best available')
            ) : (
              <>
                <span>{cn('实测最高', 'Best')}</span>
                {peak === undefined && !error ? (
                  <LoaderCircle className="source-spinner" size={13} />
                ) : (
                  peak?.label || '—'
                )}
              </>
            )}
          </span>
        </div>
        {levelPicker(recording, 'current')}
      </div>
      <div className="source-list-title">
        <strong>{cn('匹配版本', 'Matching recordings')}</strong>
        {!!choices?.length && <span>{choices.length}</span>}
        <div className="probe-tools">
          <span
            data-tip={cn(
              '从高到低检测实际音频。每行可单独选档，播放时以音源实际返回为准。',
              'Checks each source from the highest tier down. Choose a quality for each recording. Delivery depends on the provider.'
            )}
          >
            {cn('实测最高音质', 'Best detected')}
          </span>
          <button
            className="probe-source"
            disabled={!choices || !count || checking || !!pending}
            onClick={() => choices && void inspect(choices)}
          >
            <Icon name="qualityCheck" size={15} />
            {checking ? Object.keys(measured).length + '/' + count : cn('重新检测', 'Recheck quality')}
          </button>
        </div>
        <button onClick={() => refresh((x) => x + 1)} disabled={!choices || !!pending}>
          <Icon name="matchRecording" size={15} />
          {cn('重新匹配', 'Refresh')}
        </button>
      </div>
      {!choices?.length ? (
        <div className="source-empty" role="status">
          {choices ? error ? <CircleAlert /> : <SearchX /> : <LoaderCircle className="source-spinner" />}
          {choices
            ? error || cn('没有找到匹配的录音版本', 'No matching recordings found')
            : cn('正在匹配歌手、版本和时长…', 'Matching artists, versions and duration…')}
        </div>
      ) : (
        <div
          ref={group}
          className="source-versions"
          role="radiogroup"
          aria-label={cn('选择匹配版本', 'Choose a recording')}
          aria-busy={!!pending}
        >
          {choices.map((item) => (
            <div
              key={item.id}
              className="source-version"
              data-selected={selected === item.id}
              onClick={() => {
                if (!pending) {
                  select(item.id)
                  fail('')
                }
              }}
              onClickCapture={(e) => captureRowClick(e, item.id)}
              onDoubleClick={(e) => {
                if (isRowDoubleClick(e, item.id)) void apply(item.id)
              }}
            >
              <input
                type="radio"
                name="recording"
                aria-label={sourceName(item.source) + ' · ' + item.title + ' · ' + trackByline(item)}
                checked={selected === item.id}
                disabled={!!pending}
                onChange={() => {
                  select(item.id)
                  fail('')
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void apply(item.id)
                  }
                }}
                onFocus={(e) => e.currentTarget.parentElement?.scrollIntoView({ block: 'nearest' })}
              />
              <span className="source-provider">
                <SourceBadge source={item.source} en={en} />
                {sourceName(item.source)}
              </span>
              <span className="source-descr">
                <strong data-tip={item.title}>{item.title}</strong>
                <span data-tip={trackByline(item)}>
                  {trackByline(item) || '—'}
                  {measured[item.id]?.via &&
                    cn(' · 实际来源 ', ' · Via ') + sourceName(measured[item.id]?.via)}
                </span>
              </span>
              <span className="source-quality">{qualityOf(item)}</span>
              <time>{duration(item.duration || measured[item.id]?.duration || 0)}</time>
              {levelPicker(item, 'candidate')}
              <span className="source-check">
                {pending === item.id ? (
                  <LoaderCircle className="source-spinner" size={16} />
                ) : (
                  selected === item.id && <Check size={13} />
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      <Reveal>
        {error && !!choices?.length && (
          <div className="source-error" role="alert">
            <CircleAlert size={15} />
            {error}
          </div>
        )}
      </Reveal>
      <div className="source-actions">
        {original ? (
          <div className="source-return">
            <button
              className="source-restore"
              data-tip={sourceName(original.source)}
              aria-label={cn('恢复原音源', 'Use original')}
              disabled={!!pending}
              onClick={() => void apply(original.id)}
            >
              <Icon name="resetSource" size={15} />
              {cn('恢复原音源', 'Use original')}
              <span className="source-quality">{qualityOf(original)}</span>
            </button>
            {levelPicker(original, 'original')}
          </div>
        ) : (
          <span className="source-preference">{cn('仅对本次播放生效', 'For this track only')}</span>
        )}
        <button className="pill" onClick={() => open('info')}><Icon name="cancelEdit" size={15} cls="action-symbol" />
          {cn('取消', 'Cancel')}
        </button>
        <button
          className="pill primary"
          disabled={!!pending || !selected}
          onClick={() => void apply(selected)}
        >
          {pending ? <BusyIcon size={16} inline={false} /> : <Icon name="sourceSwitch" size={16} />}
          {pending ? cn('正在验证…', 'Checking…') : cn('切换音源', 'Switch source')}
        </button>
      </div>
    </div>
  )
}
