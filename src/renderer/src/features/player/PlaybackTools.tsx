import { ListViewport } from '../../ui/ListViewport'
import { ActionSwitch, Reveal, useDisclosureViewport } from '../../ui/Disclosure'
import {
  MapPin as ActionMapPin,
  Crosshair as ActionCrosshair,
  StepBack as ActionStepBack,
  Cpu as ActionCpu,
  AudioLines as ActionAudioLines,
  Split as ActionSplit,
  ScanText as ActionScanText
} from 'lucide-react'
import { SleepTimer } from './SleepTimer'
import { AssCanvas } from '../lyrics/AssCanvas'
import { streamStatus } from '../../audio/videoStream'
import { media } from '../../audio/audio'
import { CaptionEditor } from '../lyrics/CaptionEditor'
import { discovery } from '../../../../core/discovery'
import { PracticeCountIn } from './PracticeCountIn'
import { AudioAnalysis } from '../effects/AudioAnalysis'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Captions, FilePenLine } from 'lucide-react'
import { Icon, Segments } from '../../ui/Controls'
import { active, type State } from '../../../../shared/model'
import {
  indexCaptions,
  markSelector,
  markText,
  type SubtitleRow,
  type ToolCommand
} from '../../../../shared/playbackTools'
import { SpinnerField } from '../../ui/Inputs'
import { SettingRow, SettingExplanation } from '../settings/SettingExplanation'
import { helpTip } from '../settings/settingHelp'
import { CaptionSettings } from './CaptionSettings'
import { ToolHeading } from './ToolHeading'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'
import { useDialogFocus } from '../../ui/Popups'
import './playbackTools.css'

const fmt = (t?: number) => {
  if (t == null) return '—'
  return (
    [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':') +
    '.' +
    (Math.floor(t * 10) % 10)
  )
}
export function CaptionOverlay({ s, time }: { s: State; time: number }) {
  const revision = s.tools?.revision
  const [snapshot, store] = useState<{ revision: number; data: SubtitleRow[][] }>()
  useEffect(() => {
    let live = true
    if (revision != null)
      void window.light.captions(revision).then((data) => {
        if (live) store({ revision, data })
      })
    else store(undefined)
    return () => {
      live = false
    }
  }, [revision])
  const tracks = useMemo(() => snapshot?.data.map(indexCaptions) || [], [snapshot])
  const styled = !!s.tools && !s.tools.notes.plainAss && !s.prefs.highContrastCaptions
  const [renderers, setRenderers] = useState<Record<number, number>>({})
  const ready = useCallback(
    (i: number, ok: boolean) => {
      setRenderers((old) => ({ ...old, [i]: ok && revision != null ? revision : -1 }))
    },
    [revision]
  )
  useEffect(() => {
    if (!styled) setRenderers({})
  }, [styled])
  if (snapshot?.revision !== revision || !s.tools) return null
  const n = s.tools.notes
  const at = time * (n.scale || 1) + s.prefs.subtitleOffset + (n.offset || 0)
  const rows = tracks.flatMap((read, i) =>
    read(at + (i ? n.secondaryOffset || 0 : 0)).map((c) => ({ c, i }))
  )
  const scripts = styled ? snapshot?.data.map((track) => track[0]?.assScript) : undefined
  const placed = rows.filter(({ c }) => c.layout && !s.prefs.highContrastCaptions && !n.safeArea)
  const visible = rows.filter(
    (row) => (!scripts?.[row.i] || renderers[row.i] !== revision) && !placed.includes(row)
  )
  function body(c: SubtitleRow, i: number) {
    const now = at + (i ? n.secondaryOffset || 0 : 0)
    return (
      <span dir="auto">
        {c.speaker && (
          <b style={{ color: s.prefs.highContrastCaptions ? 'inherit' : voiceColor(c.speaker) }}>
            {c.speaker} ·{' '}
          </b>
        )}
        {c.runs && !s.prefs.highContrastCaptions
          ? c.runs.map((r, j) => (
              <span key={j} className={r.time > now ? 'cue-future' : ''}>
                {r.text}
              </span>
            ))
          : c.text}
      </span>
    )
  }
  return (
    <>
      {scripts?.map(
        (script, i) =>
          script && (
            <AssCanvas
              key={revision + '-' + i}
              script={script}
              track={i}
              ready={ready}
              scale={n.scale || 1}
              offset={s.prefs.subtitleOffset + (n.offset || 0) + (i ? n.secondaryOffset || 0 : 0)}
            />
          )
      )}
      {placed.map(({ c, i }, index) => {
        const { vertical, position, line, size, align } = c.layout!
        const end = align === 'right' || align === 'end'
        const anchor = end ? 100 : align === 'left' || align === 'start' ? 0 : 50
        const p = position ?? anchor
        const length = size ?? (anchor === 50 ? Math.min(p, 100 - p) * 2 : end ? p : 100 - p)
        const start = Math.max(0, Math.min(100 - length, p - (anchor * length) / 100))
        const cross = line ?? (vertical ? 7 : 86)
        const crossAxis = vertical === 'rl' ? 100 - cross : cross
        return (
          <div
            className="cue-plane"
            key={index}
            style={{
              writingMode: vertical
                ? (('vertical-' + vertical) as 'vertical-lr' | 'vertical-rl')
                : 'horizontal-tb',
              fontSize: s.prefs.subtitleSize,
              textAlign: align || 'center',
              color: i ? '#ffde91' : 'white',
              inlineSize: Math.max(12, length) + '%',
              top: (vertical ? start : crossAxis) + '%',
              left: (vertical ? crossAxis : start) + '%',
              transform: vertical ? 'translateX(-' + crossAxis + '%)' : 'translateY(-' + crossAxis + '%)'
            }}
          >
            {body(c, i)}
          </div>
        )
      })}
      {n.announce && (
        <div className="caption-reader" aria-live="polite" aria-atomic="true">
          {rows.map(({ c }) => [c.speaker, c.text].filter(Boolean).join(' · ')).join(' · ')}
        </div>
      )}
      {!!visible.length && (
        <div
          className={'subtitle dual-subtitles' + (s.prefs.highContrastCaptions ? ' strong-captions' : '')}
          aria-live="off"
          style={{ fontSize: s.prefs.subtitleSize, bottom: n.safeArea ? n.safeArea + '%' : undefined }}
        >
          {visible.map(({ c, i }, index) => (
            <div className={i ? 'secondary-caption' : ''} key={index}>
              {c.image ? <img src={c.image} alt="" /> : body(c, i)}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function voiceColor(speaker: string) {
  let hue = 0
  for (const c of speaker) hue = (hue * 31 + c.charCodeAt(0)) % 360
  return 'hsl(' + hue + ' 90% 80%)'
}
function StreamStatus({ en }: { en: boolean }) {
  const stats = streamStatus(media)
  if (!stats) return null
  return (
    <p>
      HLS · {stats.kbps} kb/s · {en ? 'Segment' : '分片'} {stats.ms} ms · {en ? 'Buffer' : '缓冲'}{' '}
      {stats.buffered.toFixed(1)} / {stats.target} s
      {stats.slow && (en ? ' · Slow connection, try a lower quality' : ' · 连续分片加载较慢，建议降低画质')}
    </p>
  )
}
export function PlaybackToolsPanel({
  s,
  en,
  send,
  open,
  time,
  timer
}: { time: number; timer?: boolean } & Shared) {
  const ref = useDialogFocus<HTMLElement>('playback-tools')
  const cn = (a: string, b: string) => (en ? b : a)
  const t = active(s),
    tools = s.tools
  const [suggestions, show] = useState<ReturnType<typeof discovery>>([])
  const [name, rename] = useState('')
  const [tab, switchTab] = useState(t?.video ? 'cc' : 'study')
  const [filter, search] = useState('')
  const [anchor, setAnchor] = useState<{ media: number; caption: number }>()
  const [target, adjust] = useState('')
  const close = () => open('')
  const cmd = (action: ToolCommand['action'], value?: number, label?: string) =>
    send({ type: 'playbackTools', session: s.session, action, value, label })
  const body = useRef<HTMLDivElement>(null)
  useDisclosureViewport(timer ? ref : body, t && tools ? (timer ? 'sleep' : tab) : undefined)
  if (!t || !tools) return null
  if (timer)
    return (
      <div
        className="backdrop playback-tools-layer"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) close()
        }}
      >
        <section
          className="dialog playback-tools sleep-dialog scroll"
          ref={ref}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={cn('定时停止', 'Sleep timer')}
        >
          <SleepTimer
            plan={tools}
            en={en}
            s={s} time={time} send={send}
            dismiss={
              <Btn title={cn('关闭', 'Close')} click={close}>
                <Icon name="close" />
              </Btn>
            }
          />
        </section>
      </div>
    )
  const seek = (time: number) => send({ type: 'seek', time, session: s.session })
  const n = tools.notes
  const title = cn('播放工具', 'Playback tools')
  const exportRow = (second = false) => {
    const script = tools.scriptFormats?.[second ? tools.secondary : tools.primary]
    const label = t.video
      ? second
        ? cn('导出副字幕', 'Export secondary')
        : cn('导出主字幕', 'Export primary')
      : cn('导出定时歌词', 'Export synced lyrics')
    return (
      <section className="tool-section">
        <ToolHeading pref={t.video ? 'timedExport' : 'lyricsExport'} title={label} en={en}>
          {t.video && script && (
            <button onClick={() => cmd('saveTranscript', second ? 1 : 0, script)}>
              <Icon name="subtitleOriginal" size={15} />
              {script.toUpperCase()} · {cn('保留样式与原时基', 'Keep styles and timebase')}
            </button>
          )}
          {['srt', 'vtt', 'lrc'].map((ext) => (
            <button key={ext} onClick={() => cmd('saveTranscript', second ? 1 : 0, ext)}>
              <Icon name="exportLyrics" size={15} />
              {ext.toUpperCase()}
            </button>
          ))}
        </ToolHeading>
      </section>
    )
  }
  const tabs = [
    ...(t.video ? [{ id: 'cc', text: cn('字幕', 'Subtitles'), icon: <Captions /> }] : []),
    ...(t.video && tools.captionLabels.length
      ? [{ id: 'edit', text: cn('校对', 'Edit'), icon: <FilePenLine /> }]
      : []),
    { id: 'study', text: cn('循环与书签', 'Practice'), icon: <Icon name="practiceLoop" /> },
    { id: 'chapters', text: cn('章节', 'Chapters'), icon: <Icon name="chapters" /> },
    ...(!t.video
      ? [{ id: 'discovery', text: cn('相似曲目', 'Similar'), icon: <Icon name="similarTracks" /> }]
      : []),
    { id: 'timer', text: cn('播放偏好', 'Playback'), icon: <Icon name="sectionTools" /> }
  ]
  const marks = tab === 'study' ? n.marks : tools.chapters
  const query = filter.trim().toLowerCase()
  const filtered = query ? marks.filter((x) => markText(x).toLowerCase().includes(query)) : marks
  const cueTitle = cn('字幕秒数', 'Cue seconds')
  const validCue = target !== '' && +target >= 0 && +target <= 604800
  const scale = anchor && time > anchor.media + 0.5 ? (+target - anchor.caption) / (time - anchor.media) : 0
  const offset = anchor ? anchor.caption - scale * anchor.media - s.prefs.subtitleOffset : 0
  const canAlign = validCue && scale >= 0.5 && scale <= 2 && Math.abs(offset) <= 600
  return (
    <div
      className="backdrop playback-tools-layer"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        className="dialog playback-tools"
        role="dialog"
        aria-label={title}
        aria-modal="true"
        tabIndex={-1}
        ref={ref}
      >
        <div className="row">
          <h2>{title}</h2>
          <span className="media-tool-title" data-tip={t.title}>
            {t.title}
          </span>
          <Btn title={cn('关闭', 'Close')} click={close}>
            <Icon name="close" />
          </Btn>
        </div>
        <nav aria-label={title}>
          <Segments
            label={title}
            items={tabs.map((v) => v.text)}
            keys={tabs.map((v) => v.id)}
            icons={tabs.map((v) => v.icon)}
            value={tabs.findIndex((v) => v.id === tab)}
            change={(i) => {
              const { id } = tabs[i]
              switchTab(id)
              search('')
              if (id === 'discovery') show(discovery(t, Object.values(s.tracks), s.history, en))
            }}
          />
        </nav>
        <ListViewport en={en} className="body tool-body scroll" key={tab} ref={body}>
          {tab === 'edit' && <CaptionEditor s={s} send={send} en={en} />}
          {tab === 'discovery' && (
            <section className="tool-section">
              <ToolHeading pref="similarTracks" title={cn('本地匹配', 'Library matches')} en={en} />
              <p>
                {suggestions.length
                  ? cn('点击曲目添加到下一首', 'Select a song to play it next')
                  : cn('当前曲库没有匹配项', 'No matches in this library')}
              </p>
              {suggestions.map(({ track, reasons }) => (
                <div className="media-mark" key={track.id}>
                  <button
                    data-tip={track.filename || track.title}
                    onClick={() => {
                      send({ type: 'insert', ids: [track.id] })
                      close()
                    }}
                    aria-label={cn('下一首播放 · ', 'Play next · ') + track.title}
                  >
                    <Icon name="playNext" />
                    <b>
                      {track.title} · {track.artist} · {track.format}
                    </b>
                  </button>
                  <span>{reasons.join(' · ')}</span>
                </div>
              ))}
            </section>
          )}
          {tab === 'cc' && (
            <>
              <CaptionSettings s={s} send={send} en={en} />
              <section className="tool-section">
                <ToolHeading pref="captionAlignment" title={cn('两点校准', 'Two-point sync')} en={en} />
                <div className="media-actions">
                  <SpinnerField
                    label={cueTitle}
                    min={0}
                    max={604800}
                    step={0.1}
                    value={target}
                    change={adjust}
                    placeholder={cn('对应字幕秒数', 'Cue seconds')}
                  />
                  <button disabled={!validCue} onClick={() => setAnchor({ media: time, caption: +target })}><ActionMapPin size={15} aria-hidden="true" className="action-symbol" />
                    {anchor ? cn('首点 ', 'First ') + fmt(anchor.media) : cn('标记首点', 'Set point 1')}
                  </button>
                  <button
                    disabled={!canAlign}
                    onClick={() => {
                      cmd('scale', scale)
                      cmd('offset', offset)
                      setAnchor(undefined)
                    }}
                  ><ActionCrosshair size={15} aria-hidden="true" className="action-symbol" />
                    {cn('按当前点校准', 'Align to point 2')}
                  </button>
                  <button
                    onClick={() => {
                      cmd('scale', 1)
                      cmd('offset', 0)
                      cmd('secondaryOffset', 0)
                      setAnchor(undefined)
                      adjust('')
                    }}
                  ><Icon name="resetAlignment" size={15} cls="action-symbol" />
                    {cn('复位', 'Reset')}
                  </button>
                </div>
                <Reveal>
                  {anchor && !canAlign && (
                    <p>
                      {cn(
                        '请在首点 0.5 秒后输入第二个字幕时间，倍率需在 0.5–2 之间，偏移不超过 ±600 秒。',
                        'Enter the second cue over 0.5 s after the first. Use a ratio of 0.5–2 and an offset within ±600 s.'
                      )}
                    </p>
                  )}
                </Reveal>
              </section>
              {tools.primary >= 0 && exportRow()}
              {tools.secondary >= 0 && exportRow(true)}
            </>
          )}
          {tab === 'study' && (
            <>
              <section className="tool-section">
                <ToolHeading pref="practiceLoop" title={cn('片段循环', 'A–B loop')} en={en}>
                  {!t.video && (
                    <button {...helpTip('practiceLine', en)} onClick={() => cmd('repeatLine')}><Icon name="repeatLine" size={15} cls="action-symbol" />
                      {cn('循环当前歌词', 'Repeat line')}
                    </button>
                  )}
                  <button
                    {...helpTip('loopClear', en)}
                    disabled={tools.a == null}
                    onClick={() => cmd('clearLoop')}
                  ><Icon name="cancelLoop" size={15} cls="action-symbol" />
                    {cn('清除循环', 'Clear loop')}
                  </button>
                </ToolHeading>
                <div className="tool-points">
                  <button {...helpTip('loopStart', en)} onClick={() => cmd('a', time)}>
                    <b>A</b>
                    {fmt(tools.a)}
                  </button>
                  <button
                    {...helpTip('loopEnd', en)}
                    disabled={tools.a == null}
                    onClick={() => cmd('b', time)}
                  >
                    <b>B</b>
                    {fmt(tools.b)}
                  </button>
                </div>
                <p role="status">
                  {tools.b != null
                    ? cn('正在循环选定片段', 'Repeating selection')
                    : cn(
                        '播放到片段开头时设置 A 点，至少 0.3 秒后设置 B 点。',
                        'Set A at the start and B at least 0.3 seconds later.'
                      )}
                </p>
              </section>
              <PracticeCountIn key={s.session} s={s} en={en} send={send} />
            </>
          )}
          {(tab === 'study' || tab === 'chapters') && (
            <section className="tool-section">
              {tab === 'study' ? (
                <>
                  <ToolHeading pref="playbackMarks" title={cn('书签', 'Bookmarks')} en={en} />
                  <form
                    className="media-actions"
                    onSubmit={(e) => {
                      e.preventDefault()
                      cmd('mark', time, name)
                      rename('')
                    }}
                  >
                    <input
                      value={name}
                      maxLength={150}
                      aria-label={cn('书签名称', 'Bookmark name')}
                      placeholder={cn('书签名称', 'Bookmark name')}
                      onChange={(e) => rename(e.target.value)}
                    />
                    <button type="submit">
                      <Icon name="bookmarkAdd" />
                      {cn('添加书签', 'Bookmark')} · {fmt(time)}
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <ToolHeading pref="playbackChapters" title={cn('章节列表', 'Chapter list')} en={en}>
                    <button onClick={() => cmd('importChapters')}><Icon name="importChapters" size={15} cls="action-symbol" />
                      {cn('导入章节', 'Import chapters')}
                    </button>
                  </ToolHeading>
                  <SettingRow
                    pref="chapterStop"
                    title={
                      tools.stopAt
                        ? cn('停止于 ', 'Stop at ') + fmt(tools.stopAt)
                        : cn('本章结束时暂停', 'Pause after chapter')
                    }
                    en={en}
                  >
                    <input type="checkbox" checked={!!tools.stopAt} onChange={() => cmd('chapterEnd')} />
                  </SettingRow>
                  <Reveal>
                    {!marks.length && (
                      <p>
                        {cn(
                          '暂无章节。开启暂停后，播放会在本曲结尾停止。',
                          'No chapters yet. Enable the switch to pause at the end of this track.'
                        )}
                      </p>
                    )}
                  </Reveal>
                </>
              )}
              <Reveal>
                {(marks.length > 8 || filter) && (
                  <input
                    aria-label={cn('筛选', 'Filter')}
                    placeholder={cn('筛选', 'Filter')}
                    value={filter}
                    onChange={(e) => search(e.target.value)}
                  />
                )}
              </Reveal>
              <Reveal>{filter && !filtered.length && <p>{cn('没有匹配项', 'No matches')}</p>}</Reveal>
              {filtered.map((x) => (
                <div className="media-mark" key={x.time + ':' + markSelector(x)}>
                  <button onClick={() => seek(x.time)} data-tip={cn('跳转到 ', 'Seek to ') + fmt(x.time) + ' · ' + markText(x)}>
                    <Icon name="cueSeek" />
                    {x.moment?.kind === 'tag' ? cn('标签', 'Tag') :
                      x.moment?.kind === 'untimed' ? cn('评论', 'Comment') : fmt(x.time)} <b>{markText(x)}</b>
                  </button>
                  {tab === 'chapters' && x.pregap != null && (
                    <button onClick={() => seek(x.pregap!)}><ActionStepBack size={15} aria-hidden="true" className="action-symbol" />{cn('前间隙', 'Pregap')}</button>
                  )}
                  {tab === 'chapters' && (
                    <button
                      {...helpTip('chapterRepeat', en)}
                      aria-pressed={tools.a === x.time && tools.b != null}
                      onClick={() =>
                        tools.a === x.time && tools.b != null
                          ? cmd('clearLoop')
                          : cmd('chapterLoop', x.time)
                      }
                    ><Icon name="chapterLoop" size={15} cls="action-symbol" />
                      {cn('循环本章', 'Loop chapter')}
                    </button>
                  )}
                  {tab === 'study' && (
                    <button
                      aria-label={cn('删除书签', 'Remove bookmark')}
                      onClick={() => cmd('unmark', x.time, markSelector(x))}
                    >
                      <Icon name="bookmarkDelete" />
                    </button>
                  )}
                </div>
              ))}
            </section>
          )}
          {tab === 'study' && !t.video && s.lines.some((line) => line.time >= 0) && exportRow()}
          {tab === 'timer' && (
            <>
              <SleepTimer plan={tools} en={en} s={s} time={time} send={send} />
              <StreamStatus en={en} />
              <section className="tool-section">
                <h3>{cn('播放速度', 'Playback speed')}</h3>
                <SettingRow pref="trackSpeed" title={cn('本曲速度', 'Track speed')} en={en}>
                  <select value={n.speed || 0} onChange={(e) => cmd('speed', +e.target.value)}>
                    {[0, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3].map((v) => (
                      <option key={v} value={v}>
                        {v ? v + '×' : cn('跟随全局', 'Default')}
                      </option>
                    ))}
                  </select>
                </SettingRow>
              </section>
              <section className="tool-section">
                <h3>{cn('全局设置', 'Global settings')}</h3>
                <div className="tool-grid">
                  <SettingRow
                    pref="rememberLongMedia"
                    title={cn('记住长节目进度', 'Remember long media')}
                    en={en}
                  >
                    <input
                      type="checkbox"
                      checked={s.prefs.rememberLongMedia}
                      onChange={() => cmd('remember')}
                    />
                  </SettingRow>
                  <SettingRow
                    pref="privateControls"
                    title={cn('隐藏系统媒体信息', 'Hide system metadata')}
                    en={en}
                  >
                    <input
                      type="checkbox"
                      checked={s.prefs.privateControls}
                      onChange={() => cmd('private')}
                    />
                  </SettingRow>
                </div>
              </section>
              {!t.source && !t.video && <AudioAnalysis s={s} en={en} send={send} />}
              {(!t.source || t.video) && (
                <details className="tool-section">
                  <summary>{cn('本地转录与分轨', 'Offline tools')}</summary>
                  <Reveal>
                    {!t.source && !tools.processing && (
                      <>
                        <ToolHeading
                          pref="speechModel"
                          title={cn('转录模型', 'Transcription model')}
                          en={en}
                        />
                        <div className="media-actions">
                          <button aria-pressed={!n.speechModel} onClick={() => cmd('speechModel', 0, '')}><Icon name="modelDefaults" size={15} cls="action-symbol" />
                            {cn('环境变量模型', 'Configured model')}
                          </button>
                          {tools.offline?.models?.map((m) =>
                            m.installed ? (
                              <div className="media-actions" key={m.name}>
                                <button
                                  aria-pressed={n.speechModel === m.name}
                                  onClick={() => cmd('speechModel', 0, m.name)}
                                >
                                  <ActionCpu size={15} aria-hidden="true" />
                                  {m.name}
                                </button>
                                <button onClick={() => cmd('removeModel', 0, m.name)}><Icon name="modelRemove" size={15} cls="action-symbol" />
                                  {cn('移除', 'Remove')} {m.name}
                                </button>
                              </div>
                            ) : (
                              <button key={m.name} onClick={() => cmd('installModel', 0, m.name)}><Icon name="modelInstall" size={15} cls="action-symbol" />
                                {cn('下载', 'Download')} {m.name} · {m.mb} MB
                              </button>
                            )
                          )}
                        </div>
                        <ToolHeading pref="voiceMode" title={cn('说话人识别', 'Speaker detection')} en={en} />
                        <div className="media-actions">
                          {['', 'stereo', 'turns'].map((m, i) => (
                            <button
                              key={m}
                              aria-pressed={(n.voiceMode ?? tools.offline?.mode ?? '') === m}
                              onClick={() => cmd('voiceMode', 0, m)}
                            >
                              {i === 0 ? <ActionAudioLines size={15} aria-hidden="true" /> :
                                i === 1 ? <ActionSplit size={15} aria-hidden="true" /> :
                                <Icon name="voiceTurns" size={15} />}
                              {en
                                ? ['Mono', 'Stereo speakers', 'Turns (TDRZ model)'][i]
                                : ['普通转录', '双声道说话人', '轮次（需 TDRZ 模型）'][i]}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </Reveal>
                  <ActionSwitch selected={!!tools.processing} className="tool-processing">
                    {tools.processing ? (
                      <div className="media-actions">
                        <span role="status">{tools.processing}</span>
                        <button onClick={() => cmd('cancelProcessing')}><Icon name="processingStop" size={15} cls="action-symbol" />{cn('取消处理', 'Cancel')}</button>
                      </div>
                    ) : (
                      <>
                        {!t.source && (
                          <>
                            <SettingExplanation
                              pref="speechTranscribe"
                              title="Whisper"
                              en={en}
                              action={
                                <button disabled={!tools.offline?.speech} onClick={() => cmd('speech')}><Icon name="transcribe" size={15} />
                                  {cn('语音转录', 'Transcribe')}
                                </button>
                              }
                            />
                            <SettingExplanation
                              pref="speechStems"
                              title="Demucs"
                              en={en}
                              action={
                                <button disabled={!tools.offline?.stems} onClick={() => cmd('stems')}><Icon name="splitStems" size={15} />
                                  {cn('导出人声和伴奏', 'Export stems')}
                                </button>
                              }
                            />
                          </>
                        )}
                        {t.video && (
                          <SettingExplanation
                            pref="speechOcr"
                            title="Tesseract"
                            en={en}
                            action={
                              <button
                                disabled={!tools.offline?.ocr || tools.primary < 0}
                                onClick={() => cmd('ocr')}
                              ><ActionScanText size={15} aria-hidden="true" className="action-symbol" />
                                {cn('位图转文字', 'Bitmap OCR')}
                              </button>
                            }
                          />
                        )}
                      </>
                    )}
                  </ActionSwitch>
                  <p role="status">
                    {tools.result ||
                      cn(
                        '未配置的工具不可用。安装说明见项目的媒体功能文档。',
                        'Unavailable tools need setup. See the media guide.'
                      )}
                  </p>
                </details>
              )}
            </>
          )}
        </ListViewport>
      </section>
    </div>
  )
}
