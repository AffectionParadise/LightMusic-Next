import type { ReactNode } from 'react'
import catalog from '../../../../shared/catalog.json'
import { atTempo, directorDefaults, remember, songTempo, type StyleDirector } from '../../../../shared/foliaDirector'
import type { Prefs, Track } from '../../../../shared/model'
import { SegmentSetting } from '../../ui/Controls'
import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { Spinner } from '../../ui/Inputs'

type Props = {
  prefs: Prefs; en: boolean; set: (patch: Partial<Prefs>) => void; song?: Track
  open: boolean; expand: (open:boolean) => void; tools: ReactNode; children: ReactNode
}
const styles = catalog.styles.filter(item => item.id !== 'normal')

export function FoliaDirectorControls({ prefs, en, set, song, open, expand, tools, children }: Props) {
  const t = (zh: string, english: string) => en ? english : zh
  const display = prefs.foliaDisplay
  const config = display.director ?? directorDefaults
  const { pins, corrections, strategy, rules, memory } = config
  const pinned = song && pins.find(([id]) => id === song.id)?.[1]
  const bpm = song && songTempo(config, song)
  const corrected = song && corrections.some(([id]) => id === song.id)
  const names = {
    random: t('每曲随机', 'Shuffle'),
    bag: t('随机池＋', 'Random Pool+'),
    fixed: t('固定随机', 'Remember'),
    bpm: t('BPM 导演', 'BPM Director')
  }
  function patch(change: Partial<StyleDirector>, style?: string) {
    set({ foliaDisplay: { ...display, director: { ...config, ...change } }, ...(style ? { style } : {}) })
  }
  function updateTempo(value?: number) {
    if (!song) return
    const mode = !pinned && prefs.foliaRandom && prefs.style !== 'normal'
      ? atTempo(rules, value ?? song.bpm) : undefined
    patch({ corrections: remember(corrections, song.id, value) }, mode)
  }
  function boundary(index: number, max: number) {
    patch({ rules: rules.map((item, i) =>
      i === index ? { ...item, max } : i === index + 1 ? { ...item, min: max } : item) })
  }
  function split(index: number) {
    const rule = rules[index]
    const middle = Math.floor((rule.min + rule.max) / 2)
    const next = [...rules]
    next.splice(index, 1, { ...rule, max: middle }, { ...rule, min: middle })
    patch({ rules: next })
  }
  function merge(index: number) {
    const next = [...rules]
    next.splice(index, 2, { ...rules[index], max: rules[index + 1].max })
    patch({ rules: next })
  }
  return (
    <div className="folia-presentation folia-director">
      <div className="folia-shuffle-toolbar">
        <button type="button" className="pill" aria-expanded={open} onClick={() => expand(!open)}>
          <DisclosureLabel expanded={open} more={t('样式切换', 'Style switching')} less={t('收起样式切换', 'Hide switching')} />
          <span>{names[strategy]}</span>
        </button>
        {tools}
      </div>
      {children}
      <Reveal>{open && <div className="folia-presentation-fields folia-strategy">
        <SegmentSetting title={t('切换策略', 'Switching strategy')} value={strategy}
          options={Object.entries(names)} change={value => patch({ strategy: value as StyleDirector['strategy'] })} />
        <p>{!prefs.foliaRandom ? t('启用上方的随机切换后，策略从下一曲生效。', 'Enable shuffle above to apply this on the next track.')
          : prefs.style === 'normal' ? t('选择一个 Folia 样式后开始切换。', 'Choose a Folia style to start switching.')
          : strategy === 'bag' ? t('每轮打乱所选范围，优先避开最近三首用过的样式。', 'Play each selected style once per round, avoiding the last three when possible.')
          : strategy === 'fixed' ? t('首次随机后记住这首歌的样式，最多保留 2000 首。', 'Remember the first draw for up to 2,000 songs.')
          : strategy === 'bpm' ? t('按节拍选择样式。无 BPM 时保留当前样式，手动选择和固定优先。', 'Choose by tempo. Unknown tempo keeps the current style. Manual choices and pins take priority.')
          : t('每次切歌重新选择，已固定的歌曲保持原样。', 'Draw on each track change, except for pinned songs.')}</p>
        <div className="row folia-strategy-actions">
          <button type="button" className="pill" aria-pressed={!!pinned}
            disabled={!song || (!pinned && prefs.style === 'normal')}
            onClick={() => song && patch({ pins: remember(pins, song.id, pinned ? undefined : prefs.style) })}>
            {pinned ? t('取消本曲固定', 'Unpin song') : t('为本曲固定当前样式', 'Pin style to song')}
          </button>
          <button type="button" className="pill" disabled={!memory.length} onClick={() => patch({ memory: [] })}>
            {t('清除随机记忆', 'Clear draws')} · {memory.length}
          </button>
        </div>
        <Reveal>{strategy === 'bpm' && <div className="folia-bpm">
          <div className="row folia-strategy-actions">
            <span>{t('本曲 BPM', 'Track BPM')}{bpm ? '' : t(' · 未知', ' · Unknown')}</span>
            <Spinner label={t('校正本曲 BPM', 'Adjust track BPM')} disabled={!song}
              min={30} max={360} value={Math.round(bpm ?? 120)} change={updateTempo} />
            <button type="button" className="pill" disabled={!song} onClick={() => updateTempo(corrected ? undefined : Math.round(bpm ?? 120))}>
              {corrected ? t('取消校正', 'Reset correction') : t('使用此值', 'Use value')}
            </button>
          </div>
          {rules.map(({ min, max, mode }, index) => {
            const next = rules[index + 1]
            const range = min + '–' + (max - 1) + ' BPM'
            return <div key={index} className="folia-bpm-rule">
              <div className="folia-bpm-range"><span>{min} – </span>
              {next ? <Spinner label={t('第 ' + (index + 1) + ' 段 BPM 上限', 'Upper BPM for interval ' + (index + 1))}
                min={min} max={next.max - 2} value={max - 1} change={n => boundary(index, n + 1)} />
                : <span>360</span>}</div>
              <select aria-label={range} value={mode}
                data-tip={styles.find(item=>item.id===mode)?.[en?'en':'zh']}
                onChange={e => patch({
                rules: rules.map((rule, i) => i === index ? { ...rule, mode: e.target.value } : rule)
              })}>
                {styles.map(item => <option value={item.id} key={item.id}>{en ? item.en : item.zh}</option>)}
              </select>
              <div className="folia-bpm-actions">
              <button type="button" className="pill" disabled={rules.length >= 32 || max - min < 2}
                aria-label={t('拆分 ', 'Split ') + range} onClick={() => split(index)}>{t('拆分', 'Split')}</button>
              <button type="button" className="pill" disabled={!next}
                aria-label={t('合并到下一段 ', 'Merge with next ') + range} onClick={() => merge(index)}>{t('合并', 'Merge')}</button>
              </div>
            </div>
          })}
          <button type="button" className="pill" onClick={() => patch({ rules: directorDefaults.rules })}>
            {t('恢复默认区间', 'Reset intervals')}
          </button>
        </div>}</Reveal>
      </div>}</Reveal>
    </div>
  )
}
