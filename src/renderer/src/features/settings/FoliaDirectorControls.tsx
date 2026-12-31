import { useState, type ReactNode } from 'react'
import catalog from '../../../../shared/catalog.json'
import { atTempo, directorDefaults, remember, songTempo, tempoDefaults, togglePin, type StyleDirector, type TempoState, type TempoSettings } from '../../../../shared/foliaDirector'
import type { Prefs, Track } from '../../../../shared/model'
import { SegmentSetting } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { Slider, Spinner } from '../../ui/Inputs'

type Props = {
  prefs: Prefs; en: boolean; set: (patch: Partial<Prefs>) => void; song?: Track
  open: boolean; expand?: (open:boolean) => void; tools: ReactNode; children: ReactNode
  tempo?: TempoState; act: (action: 'apply'|'detect') => void
}
const styles = catalog.styles.filter(item => item.id !== 'normal')

export function strategyNames(en: boolean) {
  const t = (zh: string, english: string) => en ? english : zh
  return {
    random: t('每曲随机', 'Shuffle'),
    bag: t('随机池＋', 'Random Pool+'),
    fixed: t('固定随机', 'Remember'),
    bpm: t('BPM 导演', 'BPM Director')
  }
}

export function FoliaDirectorControls({ prefs, en, set, song, open, expand, tools, children, tempo, act }: Props) {
  const [test, simulate] = useState(120)
  const t = (zh: string, english: string) => en ? english : zh
  const display = prefs.foliaDisplay
  const config = display.director ?? directorDefaults
  const { pins, corrections, strategy, rules, memory } = config
  const pinned = song && pins.find(([id]) => id === song.id)?.[1]
  const options = config.detection ?? tempoDefaults
  const estimates = config.estimates ?? []
  const bpm = song && (tempo?.bpm ?? songTempo(config,song))
  const match = styles.find(item => item.id === atTempo(rules,test))
  const source = {
    manual: t('单曲校正','Correction'), tag: t('歌曲标签','Tag'), analysis: t('已有分析','Analysis'),
    cache: t('检测记忆','Cache'), estimate: t('本机估算','Local estimate'), unknown: t('未知','Unknown'),
    pending: t('正在检测','Detecting'), limit: t('超过大小上限','Over size limit'), offline: t('没有可用的音频或缓存','No available audio or cache'),
    failed: t('音频读取或分析失败','Audio read or analysis failed'),
    noBeat: t('未检测到稳定节拍','No reliable beat'), low: t('置信度不足','Low confidence')
  }
  const corrected = song && corrections.some(([id]) => id === song.id)
  const names = strategyNames(en)
  function patch(change: Partial<StyleDirector>, style?: string) {
    set({ foliaDisplay: { ...display, director: { ...config, ...change } }, ...(style ? { style } : {}) })
  }
  function updateTempo(value?: number) {
    if (!song) return
    patch({ corrections: remember(corrections, song.id, value) })
  }
  function boundary(index: number, key: 'min' | 'max', value: number) {
    const next = rules.slice()
    const current = rules[index]
    next[index] = { ...current, [key]: value }
    if (key === 'max' && current.max === next[index + 1]?.min) next[index + 1] = { ...next[index + 1], min: value }
    if (key === 'min' && current.min === next[index - 1]?.max) next[index - 1] = { ...next[index - 1], max: value }
    patch({ rules: next })
  }
  const gap = rules.findIndex((rule, i) => rule.min > (rules[i - 1]?.max ?? 30))
  function add() {
    const index = gap < 0 ? rules.length : gap
    const next = rules.slice()
    next.splice(index,0,{ min: rules[index - 1]?.max ?? 30, max: rules[index]?.min ?? 361, mode: 'classic' })
    patch({ rules: next })
  }
  const detection = (value: Partial<TempoSettings>) => patch({ detection: { ...options, ...value } })
  const flag = (key: 'detect'|'online'|'respectManual'|'restore', zh: string, english: string) =>
    <label><span>{t(zh,english)}</span><input type="checkbox" checked={options[key]}
      onChange={e => detection({ [key]: e.target.checked })} /></label>
  const modes = styles.map(item => <option value={item.id} key={item.id}>{en ? item.en : item.zh}</option>)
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
        {expand && <button type="button" className="pill" aria-expanded={open} onClick={() => expand(!open)}>
          {t('样式切换', 'Style switching')}
          <span className="pill-value">{names[strategy]}</span>
        </button>}
        {tools}
      </div>
      {children}
      <Reveal>{open && <div className="folia-presentation-fields folia-strategy">
        <SegmentSetting title={t('切换策略', 'Switching strategy')} value={strategy}
          options={Object.entries(names)} change={value => patch({ strategy: value as StyleDirector['strategy'] })} />
        <p>{!prefs.foliaRandom ? t('开启切歌时自动切换后使用所选策略。', 'Turn on automatic switching to use this strategy.')
          : prefs.style === 'normal' ? t('选择一个 Folia 样式后开始切换。', 'Choose a Folia style to start switching.')
          : strategy === 'bag' ? t('每轮打乱所选范围，优先避开最近三首。混合范围每第四次优先抽取本轮剩余模组。', 'Shuffle once per round, avoid the last three, and prefer an available mod every fourth draw.')
          : strategy === 'fixed' ? t('首次随机后记住这首歌的样式，最多保留 2000 首。', 'Remember the first draw for up to 2,000 songs.')
          : strategy === 'bpm' ? t('按节拍选择样式。未知节拍默认保留当前样式，可在下方指定备用样式。', 'Choose by tempo. Set a fallback below or keep the current style when the tempo is unknown.')
          : t('每次切歌重新选择，已固定的歌曲保持原样。', 'Draw on each track change, except for pinned songs.')}</p>
        <div className="row folia-strategy-actions">
          <button type="button" className="pill" aria-pressed={!!pinned}
            data-tip={pinned ? t('取消本曲固定', 'Unpin song') : undefined}
            disabled={!song || (!pinned && prefs.style === 'normal')}
            onClick={() => song && set(togglePin(prefs,song.id))}>
            {t('为本曲固定当前样式', 'Pin style to song')}
          </button>
          <button type="button" className="pill" disabled={!memory.length} onClick={() => patch({ memory: [] })}>
            {t('清除随机记忆', 'Clear draws')} · {memory.length}
          </button>
        </div>
        <Reveal>{strategy === 'bpm' && <div className="folia-bpm">
          <p role="status">{song?.title || t('无可用歌曲','No available track')} · {t('本曲 BPM','Track BPM')} {bpm ?? '—'}
            {' · '}{source[tempo?.source ?? (corrected ? 'manual' : bpm ? 'tag' : 'unknown')]}
            {tempo?.confidence != null && ' · ' + t('置信度 ','Confidence ') + Math.round(tempo.confidence * 100) + '%'}
            {tempo?.held && t(' · 本曲手动接管',' · Manual override')}
          </p>
          <div className="row folia-strategy-actions">
            <button type="button" className="pill" disabled={!song || corrected || !!tempo?.job || prefs.style === 'normal'}
              onClick={() => act('detect')}>{t('重新检测','Detect again')}</button>
            <button type="button" className="pill" disabled={!song || !prefs.foliaRandom || prefs.style === 'normal'}
              onClick={() => act('apply')}>{t('立即应用','Apply now')}</button>
            {[0.5,2].map(n => <button type="button" className="pill" key={n}
              disabled={!bpm || bpm * n < 30 || bpm * n > 360}
              onClick={() => bpm && updateTempo(bpm * n)}>{n === 2 ? '×2' : '÷2'}</button>)}
            <Spinner label={t('校正本曲 BPM', 'Adjust track BPM')} disabled={!song}
              min={30} max={360} value={Math.round(bpm ?? 120)} change={updateTempo} />
            <button type="button" className="pill" disabled={!song} aria-pressed={!!corrected}
              data-tip={corrected ? t('取消校正', 'Reset correction') : t('使用此值', 'Use value')}
              onClick={() => updateTempo(corrected ? undefined : Math.round(bpm ?? 120))}>
              {t('使用校正值', 'Use correction')}
            </button>
          </div>
          <div className="row folia-strategy-actions">
            <span>{t('试算 BPM','Test BPM')}</span>
            <Spinner label={t('试算 BPM','Test BPM')} min={30} max={360} value={test} change={simulate} />
            <output>{match ? en ? match.en : match.zh : t('保留当前样式','Keep current')}</output>
          </div>
          {rules.map(({ min, max, mode }, index) => {
            const prev = rules[index - 1]
            const next = rules[index + 1]
            const range = min + '–' + (max - 1) + ' BPM'
            return <div key={index} className="folia-bpm-rule">
              <div className="folia-bpm-range">
                <Spinner label={t('第 ' + (index + 1) + ' 段 BPM 下限', 'Lower BPM for interval ' + (index + 1))}
                  min={!prev ? 30 : prev.max === min ? prev.min + 1 : prev.max} max={max - 1}
                  value={min} change={n => boundary(index,'min',n)} />
                <span>–</span>
                <Spinner label={t('第 ' + (index + 1) + ' 段 BPM 上限', 'Upper BPM for interval ' + (index + 1))}
                  min={min} max={!next ? 360 : next.min === max ? next.max - 2 : next.min - 1}
                  value={max - 1} change={n => boundary(index,'max',n + 1)} />
              </div>
              <select aria-label={range} value={mode}
                data-tip={styles.find(item => item.id === mode)?.[en ? 'en' : 'zh']}
                onChange={e => patch({
                  rules: rules.map((rule, i) => i === index ? { ...rule, mode: e.target.value } : rule)
                })}>
                {modes}
              </select>
              <div className="folia-bpm-actions">
                <button type="button" className="pill" disabled={rules.length >= 32 || max - min < 2}
                  aria-label={t('拆分 ', 'Split ') + range} onClick={() => split(index)}>{t('拆分', 'Split')}</button>
                <button type="button" className="pill" disabled={!next}
                  aria-label={t('合并到下一段 ', 'Merge with next ') + range} onClick={() => merge(index)}>{t('合并', 'Merge')}</button>
                <button type="button" className="pill" disabled={rules.length === 1}
                  aria-label={t('删除 ', 'Delete ') + range}
                  onClick={() => patch({ rules: rules.filter((_, i) => i !== index) })}>{t('删除','Delete')}</button>
              </div>
            </div>
          })}
          <div className="row folia-strategy-actions">
            <button type="button" className="pill" onClick={add} disabled={rules.length >= 32 || gap < 0 && rules.at(-1)?.max === 361}>
              {t('新增空缺区间','Fill first gap')}
            </button>
            <button type="button" className="pill" onClick={() => patch({ rules: directorDefaults.rules })}>
              {t('恢复默认区间', 'Reset intervals')}
            </button>
          </div>
          <p>{t('试算只预览命中样式。修改区间会即时保存，相邻区间共用的边界会一起移动。合并时保留前一段样式，未覆盖的 BPM 沿用当前样式。','Test BPM only previews a match. Edits save immediately and move shared boundaries together. Merging keeps the first style. Gaps leave the current style unchanged.')}</p>
          {flag('respectManual','本曲手动切换后暂停自动','Respect manual style changes')}
          {flag('restore','停用时恢复之前的样式','Restore the previous style when disabled')}
          {flag('detect','没有 BPM 时自动检测','Estimate missing tempo')}
          {flag('online','允许额外读取可播放的在线音频','Allow additional reads of playable streams')}
          <p>{t('本曲校正值优先，再次点击「使用校正值」可取消。缺少校正、歌曲标签、分析和检测记忆时才自动检测。隐私播放期间不发起检测，额外在线读取会消耗流量。','A correction takes priority. Press Use correction again to remove it. Automatic detection runs only without a correction, tag, analysis or saved estimate. Private playback skips detection. Additional online reads use data.')}</p>
          <label><span>{t('低置信度或未知 BPM','Low confidence or unknown BPM')}</span>
            <select value={options.fallback} onChange={e => detection({ fallback: e.target.value })}>
              <option value="">{t('保留当前样式','Keep current')}</option>{modes}
            </select>
          </label>
          <Slider label={t('置信度门槛 (%)','Confidence threshold (%)')} min={0} max={100}
            value={Math.round(options.threshold * 100)} step={1} change={v => detection({ threshold: v / 100 })} />
          <p>{t('检测结果低于门槛时使用上方备用样式。分析时长限制参与计算的片段，文件上限限制整首音频的读取量。超出上限会跳过检测。','Estimates below this threshold use the fallback above. Duration limits the portion analyzed. The size limit applies to the entire audio file. Larger files are skipped.')}</p>
          <label><span>{t('分析时长（秒）','Analyze seconds')}</span>
            <Spinner label={t('分析时长','Analyze seconds')} min={20} max={120} value={options.seconds} change={seconds => detection({ seconds })} />
          </label>
          <label><span>{t('文件上限','Size limit')} · MiB</span>
            <Spinner label={t('文件上限','Size limit')} min={16} max={256} value={options.limit} change={limit => detection({ limit })} />
          </label>
          <button type="button" className="pill" disabled={!estimates.length} onClick={() => patch({ estimates: [] })}>
            {t('清除检测记忆（保留校正）','Clear estimates, keep corrections')} · {estimates.length} / 500
          </button>
        </div>}</Reveal>
      </div>}</Reveal>
    </div>
  )
}
