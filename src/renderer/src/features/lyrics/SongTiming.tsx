import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { active, type State } from '../../../../shared/model'
import { applyCalibration, type LyricCalibration } from '../../../../shared/normalLyricTiming'
import { calibrationKey } from '../../../../core/normalLyricTiming'
import { Icon } from '../../ui/Controls'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { OffsetRuler } from '../../ui/OffsetRuler'
import { settingHelp } from '../settings/settingHelp'
import './songTiming.css'

export function useSongTiming(s: State, regular: boolean) {
  const id = regular && !s.loadingLyrics ? active(s)?.id : undefined
  return useMemo(() => calibrationKey(id, s.lines), [id, s.lines])
}

export function useTimingDraft(s: State, regular: boolean) {
  const key = useSongTiming(s, regular)
  const [edits, edit] = useState<LyricCalibration>({})
  const [expanded, show] = useState(false)
  const saved = s.prefs.normalLyricOffsets
  const patch = useMemo(() => Object.keys(edits).length
    ? { normalLyricOffsets: applyCalibration(saved, edits) } : {}, [saved, edits])
  const preview = useMemo(() => patch.normalLyricOffsets
    ? { ...s, prefs: { ...s.prefs, ...patch } } : s, [s, patch])
  const change = (ms: number) => {
    if (key) edit(previous => ({ ...previous, [key]: ms }))
  }
  return { key, preview, change, patch, show, expanded: !!key && expanded,
    value: preview.prefs.normalLyricOffsets?.[key] ?? 0 }
}

export function SongTiming({ draft, en, disabled, children }: {
  draft: ReturnType<typeof useTimingDraft>; en: boolean; disabled: boolean; children: ReactNode
}) {
  const { expanded, value, change, show } = draft
  const toggle = useRef<HTMLButtonElement>(null)
  const adjust = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // 新一面提交时交接焦点，避免反向切换后上一帧再把焦点抢走。
    if (expanded && document.activeElement === toggle.current)
      adjust.current?.querySelector<HTMLElement>('.offset-ruler')?.focus({ preventScroll: true })
  }, [expanded])
  const action = expanded ? en ? 'Back to search' : '返回查找' : en ? 'Track timing' : '本曲校时'
  const direction = value > 0 ? (en ? 'Earlier' : '提前') : value < 0 ? (en ? 'Later' : '延后') : (en ? 'Track' : '本曲')
  const label = direction + ' ' + Math.abs(value) + ' ms'
  const description = label + ' · ' + settingHelp('normalLyricOffsets', en)
  return <>
    <ActionSwitch selected={expanded} className="fx-finder-fields">
      {expanded ? <div className="fx-track-adjust" ref={adjust} key={draft.key}
        onKeyDown={event => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          show(false)
          toggle.current?.focus()
        }}>
        <OffsetRuler en={en} value={value} change={change} />
        <button type="button" disabled={disabled || !value} onClick={() => change(0)}
          aria-label={en ? 'Reset track timing' : '重置本曲校时'}
          data-tip={en ? 'Reset this lyric version. Save to remove the correction.' : '仅重置本曲当前版本的校时，保存后移除。'}>
          {label}
        </button>
      </div> : children}
    </ActionSwitch>
    <Reveal mode="inline" className="fx-clock-slot">
      {!!draft.key && <button type="button" ref={toggle} className="fx-track-clock" aria-expanded={expanded}
        aria-label={action} disabled={disabled} data-adjusted={value !== 0 || undefined}
        aria-description={expanded ? undefined : description}
        data-tip={expanded ? action : description}
        onClick={() => show(!expanded)}>
        <Icon name={expanded ? 'search' : 'lyricTiming'} size={16} />
      </button>}
    </Reveal>
  </>
}
