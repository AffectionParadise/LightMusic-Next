import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Shared } from '../../App'
import { currentLine } from '../../../../core/lyrics'
import { displayLines } from '../../../../core/lyricDisplay'
import { sourceName } from '../../../../shared/catalogue'
import {
  barActions,
  companionTypes,
  linePattern,
  lyricProviders,
  type LyricLookup
} from '../../../../shared/playerChoices'
import { Icon, PlaybackToggleIcon, type IconName } from '../../ui/Controls'
import { useMotion } from '../../lib/useMotion'
import { ClearField, Slider } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { SettingExplanation } from './SettingExplanation'
import './playerChoices.css'

type Props = Pick<Shared, 's' | 'en' | 'set'>
const icons: Record<string, IconName> = {
  speed: 'speed',
  quality: 'qualitySwitch',
  volume: 'volume',
  covers: 'browseCovers',
  queue: 'queue',
  lyrics: 'lyricsOptions'
}
export function BarPreview({ s, en }: Pick<Props, 's' | 'en'>) {
  const p = s.prefs
  const items = p.barLayout ? p.barLayout.split(',') : barActions
  return (
    <div className="bar-preview" aria-hidden>
      <div className="preview-launch">{en ? 'Player' : '播放页'}</div>
      <div className="preview-transport">
        <Icon name="previousSolid" size={14} />
        <PlaybackToggleIcon playing={false} size={19} />
        <Icon name="nextSolid" size={14} />
        <div className="preview-rail" data-hidden={p.hideAudioProgress || undefined} />
      </div>
      <div className="preview-actions" data-hidden={p.hideAudioTools || undefined}>
        {items.map((item) =>
          item === 'float' ? (
            <span className="preview-split" key={item} />
          ) : (
            <Icon key={item} name={icons[item]} size={14} />
          )
        )}
      </div>
    </div>
  )
}
export function OrderEditor({ s, set, en, bar = false }: Props & { bar?: boolean }) {
  const key = bar ? 'barLayout' : 'lyricPreference'
  const raw = s.prefs[key]
  const items = raw ? raw.split(',') : bar ? [...barActions, 'float'] : companionTypes
  const labels = Object.fromEntries(
    [...barActions, 'float'].map((item, i) => [
      item,
      (en
        ? ['Quality', 'Speed', 'Volume', 'Lyrics', 'Covers', 'Queue', 'On hover']
        : ['音质', '倍速', '音量', '歌词', '封面', '队列', '悬停显示'])[i]
    ])
  )
  const title = bar
    ? en
      ? 'Toolbar arrangement'
      : '底栏工具编排'
    : en
      ? 'Sidecar priority'
      : '同名歌词格式优先级'
  const group = useRef<HTMLDivElement>(null)
  const reduce = useMotion(s.prefs).feedback
  const motion = useRef<Animation[]>([])
  const previous = useRef(new Map<Element, DOMRect>())
  const focus = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    const el = group.current
    if (!el) return
    const active = focus.current
    if (active && document.activeElement === document.body) active.focus({ preventScroll: true })
    focus.current = null
    if (!reduce)
      for (const item of el.children) {
        const before = previous.current.get(item)
        if (!before) continue
        const after = item.getBoundingClientRect()
        const x = before.left - after.left,
          y = before.top - after.top
        if (Math.abs(x) + Math.abs(y) < 1) continue
        motion.current.push(
          item.animate([{ translate: x + 'px ' + y + 'px' }, { translate: '0 0' }], {
            duration: 220,
            easing: 'cubic-bezier(.2,.8,.2,1)'
          })
        )
      }
    previous.current.clear()
    return () => {
      for (const animation of motion.current) animation.cancel()
      motion.current = []
    }
  }, [raw, reduce])
  const held = useRef('')
  const [over, mark] = useState('')
  const tip = en ? 'Drag or use arrow keys to reorder' : '拖动或按方向键调整顺序'
  function move(item: string, index: number) {
    const origin = items.indexOf(item)
    if (origin < 0 || index === origin || index < 0 || index >= items.length) return
    if (group.current) {
      for (const el of group.current.children) previous.current.set(el, el.getBoundingClientRect())
      focus.current = group.current.querySelector('button:focus-visible')
    }
    const next = items.slice()
    next.splice(origin, 1)
    next.splice(index, 0, item)
    set({ [key]: next.join(',') })
  }
  return (
    <div className="choice-studio">
      <SettingExplanation pref={key} title={title} en={en}>
        <div className="choice-head">
          <strong>{title}</strong>
          <button type="button" className="pill" disabled={!raw} onClick={() => set({ [key]: '' })}>
            {bar ? (en ? 'Reset' : '恢复布局') : en ? 'Auto' : '自动择优'}
          </button>
        </div>
      </SettingExplanation>
      <div ref={group} className="action-order" aria-label={tip} role="group">
        {items.map((item, i) => (
          <button
            type="button"
            key={item}
            draggable
            className={'pill' + (item === 'float' ? ' separator' : '') + (over === item ? ' over' : '')}
            data-tip={tip}
            aria-label={(labels[item] ?? item.toUpperCase()) + ' · ' + (i + 1) + ' / ' + items.length}
            onDragStart={(e) => {
              held.current = item
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', item)
            }}
            onDragOver={(e) => {
              if (held.current) {
                e.preventDefault()
                mark(item)
              }
            }}
            onDrop={(e) => {
              e.preventDefault()
              move(held.current, i)
              held.current = ''
              mark('')
            }}
            onDragEnd={() => {
              held.current = ''
              mark('')
            }}
            onKeyDown={(e) => {
              const step = ['ArrowLeft', 'ArrowUp'].includes(e.key)
                ? -1
                : ['ArrowRight', 'ArrowDown'].includes(e.key)
                  ? 1
                  : 0
              if (step) {
                e.preventDefault()
                e.stopPropagation()
                move(item, i + step)
              }
            }}
          >
            <small>{String(i + 1).padStart(2, '0')}</small>
            {labels[item] ?? item.toUpperCase()}
          </button>
        ))}
      </div>
      <small>
        {bar
          ? en
            ? 'Tools after the divider appear on hover or focus.'
            : '拖至高亮分隔项之后，悬停或键盘聚焦时显示。'
          : en
            ? 'Drag to prioritize a format. Untimed text is kept as a fallback.'
            : '拖动排序后重新匹配，保留无时间轴文本作为后备。'}
      </small>
    </div>
  )
}

export function LookupStatus({ s, en }: Pick<Props, 's' | 'en'>) {
  const paused = Object.values(s.lyricLookup ?? {}).some((code) => typeof code === 'object')
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!paused) return
    const timer = window.setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [paused])
  const status: Record<LyricLookup, string> = en
    ? {
        words: 'Words',
        timed: 'Lines',
        plain: 'Text',
        error: 'Failed',
        timeout: 'Timeout',
        missing: 'No match',
        searching: 'Searching',
        retained: 'Original kept',
        excluded: 'Unavailable',
        local: 'Local policy',
        incomplete: 'Missing tags',
        enough: 'Match found',
        budget: 'Time limit'
      }
    : {
        words: '逐字',
        timed: '逐行',
        plain: '纯文本',
        error: '请求失败',
        timeout: '超时',
        missing: '未匹配',
        searching: '查询中',
        retained: '原词已满足',
        excluded: '不适用',
        local: '由曲库管理',
        incomplete: '信息不足',
        enough: '已有逐字',
        budget: '总时限已到'
      }
  return (
    <div className="choice-studio">
      <small>
        {en
          ? 'Public matching uses title and artist. Local matching stays separate.'
          : '仅使用曲名和歌手跨源查询公开歌词。本地歌曲仍遵循曲库联网设置。'}
      </small>
      <div className="choice-status" aria-live="polite">
        {lyricProviders.map((id) => {
          const code = s.lyricLookup?.[id]
          const remaining = typeof code === 'object' ? Math.ceil((code.pausedUntil - now) / 1000) : 0
          const state =
            typeof code === 'object'
              ? remaining > 0
                ? (en ? 'Paused ' : '暂停 ') + remaining + ' s'
                : en
                  ? 'Ready'
                  : '可查询'
              : code
                ? status[code]
                : s.loadingLyrics
                  ? en
                    ? 'Pending'
                    : '待确认'
                  : en
                    ? 'Skipped'
                    : '未查询'
          const selected = s.lyricProvider === id
          return (
            <span key={id} data-selected={selected || undefined}>
              {en ? id : sourceName(id)}
              <small>
                {selected ? (en ? 'Used · ' : '已采用 · ') : ''}
                {state}
              </small>
            </span>
          )
        })}
      </div>
    </div>
  )
}

export function LyricRules({ s, set, en }: Props) {
  const p = s.prefs
  const [draft, edit] = useState<{ lyricKeywords: string; lyricPattern: string }>()
  const rules = draft ?? p
  const invalid = !!rules.lyricPattern && !linePattern(rules.lyricPattern)
  const preview = useMemo(() => displayLines(s.lines, { ...p, ...rules }), [s.lines, p, rules])
  const fields = ['lyricKeywords', 'lyricPattern'] as const
  return (
    <div className="choice-studio">
      {fields.map((k, i) => {
        const title = i ? (en ? 'Pattern' : '受限正则') : en ? 'Keywords' : '过滤词'
        return (
          <SettingExplanation key={k} pref={k} title={title} en={en}>
            <div className="choice-rule">
              <strong>{title}</strong>
              <ClearField
                className="pattern"
                value={rules[k]}
                maxLength={i ? 96 : 180}
                clearLabel={en ? 'Clear' : '清空'}
                aria-label={title}
                aria-invalid={i === 1 && invalid}
                placeholder={i ? '^Lyrics|^Music' : en ? 'Separate with commas' : '多个词用逗号分隔'}
                change={(v) =>
                  edit({ lyricKeywords: rules.lyricKeywords, lyricPattern: rules.lyricPattern, [k]: v })
                }
              />
            </div>
          </SettingExplanation>
        )
      })}
      <div className="choice-head" aria-live="polite">
        {invalid
          ? en
            ? 'Use ^ $ . and | only for pattern syntax'
            : '仅支持 ^ $ . 和 | 四种正则语法'
          : preview.fallback
            ? en
              ? 'All lines matched. Showing original.'
              : '全部命中，已保留原文'
            : (en ? 'Matches · ' : '当前歌曲命中 · ') + preview.hidden.length}
        <button
          className="pill"
          type="button"
          onClick={() => {
            edit(undefined)
            set({ lyricKeywords: '', lyricPattern: '', hideLyricCredits: false })
          }}
        >
          {en ? 'Show original' : '显示原文'}
        </button>
      </div>
      <Reveal>
        {!!preview.hidden.length && (
          <div className="choice-sample">
            {preview.hidden.slice(0, 4).map((line, i) => (
              <span key={i}>{line}</span>
            ))}
          </div>
        )}
      </Reveal>
      <Reveal>
        {!!draft && (
          <div className="choice-end">
            <button className="pill" onClick={() => edit(undefined)}>
              {en ? 'Cancel' : '取消'}
            </button>
            <button
              className="pill primary"
              disabled={invalid}
              onClick={() => {
                set(draft!)
                edit(undefined)
              }}
            >
              {en ? 'Apply rules' : '应用规则'}
            </button>
          </div>
        )}
      </Reveal>
    </div>
  )
}
export function FineTiming({ s, set, time, en }: Props & { time: number }) {
  const baseline = Math.round(s.prefs.offset * 1000)
  const [draft, edit] = useState<number>()
  const value = draft ?? baseline
  const now = time + value / 1000
  const index = currentLine(s.lines, now)
  const line = index >= 0 ? s.lines[index] : undefined
  const end = line?.endTime ?? s.lines[index + 1]?.time
  const fraction = line && end && end > line.time ? Math.min(1, (now - line.time) / (end - line.time)) : 0
  const title = en ? 'Lyric offset' : '歌词偏移'
  return (
    <div className="choice-studio">
      <div className="timing-sample">
        <small>
          {value === 0
            ? en
              ? 'In sync'
              : '同步'
            : value > 0
              ? en
                ? 'Earlier'
                : '提前'
              : en
                ? 'Later'
                : '延后'}{' '}
          · {Math.abs(value)} ms
        </small>
        <strong key={index}>
          {line && line.time >= 0
            ? line.text
            : en
              ? 'Play a timed song to preview'
              : '播放带时间轴的歌曲以预览'}
        </strong>
        <div className="timing-ruler" style={{ backgroundPositionX: -value / 2 + 'px' }} />
        <div className="timing-fill" aria-hidden>
          <span style={{ transform: 'scaleX(' + fraction + ')' }} />
        </div>
      </div>
      <SettingExplanation pref="offset" title={title} en={en}>
        <Slider
          min={-60000}
          max={60000}
          step={1}
          value={value}
          neutral={0}
          unit=" ms"
          label={title}
          change={edit}
        />
      </SettingExplanation>
      <div className="choice-end">
        {[-10, -1, 0, 1, 10].map((d) => (
          <button
            key={d}
            type="button"
            className="pill"
            aria-label={d ? (d > 0 ? '+' : '') + d + ' ms' : en ? 'Reset' : '归零'}
            onClick={() => edit(d ? Math.min(60000, Math.max(-60000, value + d)) : 0)}
          >
            {d ? (d > 0 ? '+' : '') + d : en ? 'Zero' : '归零'}
          </button>
        ))}
      </div>
      <Reveal>
        {draft !== undefined && (
          <div className="choice-end">
            <button className="pill" onClick={() => edit(undefined)}>
              {en ? 'Cancel' : '取消'}
            </button>
            <button
              className="pill primary"
              onClick={() => {
                set({ offset: value / 1000 })
                edit(undefined)
              }}
            >
              {en ? 'Apply offset' : '应用偏移'}
            </button>
          </div>
        )}
      </Reveal>
    </div>
  )
}
