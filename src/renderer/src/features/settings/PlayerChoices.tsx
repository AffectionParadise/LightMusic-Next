import { ListViewport } from '../../ui/ListViewport'
import { useEffect, useMemo, useState } from 'react'
import { currentLine, lineEnd } from '../../../../core/lyrics'
import { OffsetRuler } from '../../ui/OffsetRuler'
import { displayLines } from '../../../../core/lyricDisplay'
import { sourceName } from '../../../../shared/catalogue'
import { linePattern, lyricProviders, type LyricLookup } from '../../../../shared/playerChoices'
import { ClearField, Slider } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { SettingExplanation } from './SettingExplanation'
import './playerChoices.css'
import { type Props } from './OrderEditor'
export { BarPreview, OrderEditor } from './OrderEditor'

export function LookupStatus({ s, en, set }: Props) {
  const excluded = s.prefs.excludedLyrics.split(',')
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
        disabled: 'Off',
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
        disabled: '已停用',
        local: '由曲库管理',
        incomplete: '信息不足',
        enough: '已有逐字',
        budget: '总时限已到'
      }
  return (
    <div className="choice-studio">
      <SettingExplanation title={en ? 'Secondary providers' : '允许补查的平台'} en={en} pref="excludedLyrics"/>
      <small>
        {en
          ? 'Choose where to search by title and artist. A track’s own provider remains available.'
          : '点击平台切换补查权限。只发送曲名和歌手，歌曲所属平台始终可以直接取词。'}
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
          const enabled = !excluded.includes(id)
          const name = en ? id : sourceName(id)
          return (
            <button key={id} type="button" className="pill" aria-pressed={enabled}
              aria-label={(en ? 'Search ' : '允许补查') + name}
              data-selected={selected || undefined}
              onClick={() => set({ excludedLyrics: lyricProviders.filter(source =>
                source === id ? enabled : excluded.includes(source)).join(',') })}>
              <b>{name}</b>
              <small>
                {selected ? (en ? 'Used · ' : '已采用 · ') : ''}
                {!enabled && !selected ? status.disabled : state}
              </small>
            </button>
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
  const preview = useMemo(() => displayLines(s.lines, { ...p, ...rules, lyricRulesPaused: false }), [s.lines, p, rules])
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
          disabled={!p.lyricKeywords && !p.lyricPattern && !p.hideLyricCredits && !p.lyricRulesPaused}
          aria-pressed={p.lyricRulesPaused}
          data-tip={p.lyricRulesPaused ? (en ? 'Resume filtering' : '恢复过滤') :
            (en ? 'Pause filtering without deleting the rules' : '暂停过滤，保留已保存的规则')}
          onClick={() => set({ lyricRulesPaused: !p.lyricRulesPaused })}
        >
          {en ? 'Show original' : '显示原文'}
        </button>
      </div>
      <Reveal>
        {!!preview.hidden.length && (
          <ListViewport en={en} className="choice-sample scroll" tabIndex={0} aria-label={en ? 'Hidden line preview' : '过滤命中预览'}>
            {preview.hidden.slice(0, 80).map((line, i) => (
              <span key={i} data-tip={line}>{line}</span>
            ))}
            {preview.hidden.length>80&&<small>{en ? 'Showing the first 80 matches' : '仅预览前 80 项命中'}</small>}
          </ListViewport>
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
                set({ ...draft!, lyricRulesPaused: false })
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
  const end = line && lineEnd(s.lines, index, s.duration, value / 1000)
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
        <OffsetRuler en={en} value={value} change={edit}/>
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
