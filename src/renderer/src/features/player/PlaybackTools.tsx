import { ListViewport } from '../../ui/ListViewport'
import { Reveal, useDisclosureViewport } from '../../ui/Disclosure'
import { MapPin as ActionMapPin, Crosshair as ActionCrosshair, Captions, FilePenLine } from 'lucide-react'
import { PlaybackMarks } from './PlaybackMarks'
import { PlaybackPreferences } from './PlaybackPreferences'
import { SleepTimer } from './SleepTimer'
import { CaptionEditor } from '../lyrics/CaptionEditor'
import { discovery } from '../../../../core/discovery'
import { privateMode } from '../../../../shared/playHistory'
import { PracticeCountIn } from './PracticeCountIn'
import { useRef, useState } from 'react'
import { Icon, Segments } from '../../ui/Controls'
import { active } from '../../../../shared/model'
import { SpinnerField } from '../../ui/Inputs'
import { helpTip } from '../settings/settingHelp'
import { CaptionSettings } from './CaptionSettings'
import { ToolHeading } from './ToolHeading'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'
import { useDialogFocus } from '../../ui/Popups'
import './playbackTools.css'
import { useOverflowHint } from '../../ui/Tooltip'
import { captionAlignment, fmt, playbackActions } from './playbackToolsModel'

function ToolsDialog({ title, close, timer, panel, children }: {
  title: string
  close: () => void
  timer?: boolean
  panel: React.Ref<HTMLElement>
  children: React.ReactNode
}) {
  return (
    <div className="backdrop playback-tools-layer" onMouseDown={e => {
      if (e.target === e.currentTarget) close()
    }}>
      <section className={'dialog playback-tools' + (timer ? ' sleep-dialog scroll' : '')}
        ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        {children}
      </section>
    </div>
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
  const titleHint = useOverflowHint(active(s)?.title || '')
  const cn = (a: string, b: string) => (en ? b : a)
  const t = active(s),
    tools = s.tools
  const [suggestions, show] = useState<ReturnType<typeof discovery>>([])
  const [name, rename] = useState('')
  const [choice, switchTab] = useState(t?.video ? 'cc' : 'study')
  const [anchor, setAnchor] = useState<{ media: number; caption: number }>()
  const [target, adjust] = useState('')
  const close = () => open('')
  const cmd = playbackActions(send, s.session)
  const tabs = [
    ...(t?.video ? [{ id: 'cc', text: cn('字幕', 'Subtitles'), icon: <Captions /> }] : []),
    ...(t?.video && tools?.captionLabels.length
      ? [{ id: 'edit', text: cn('校对', 'Edit'), icon: <FilePenLine /> }]
      : []),
    { id: 'study', text: cn('循环与书签', 'Practice'), icon: <Icon name="practiceLoop" /> },
    { id: 'chapters', text: cn('章节', 'Chapters'), icon: <Icon name="chapters" /> },
    ...(!t?.video
      ? [{ id: 'discovery', text: cn('相似曲目', 'Similar'), icon: <Icon name="similarTracks" /> }]
      : []),
    { id: 'timer', text: cn('播放偏好', 'Playback'), icon: <Icon name="sectionTools" /> }
  ]
  const tab = tabs.some(item => item.id === choice) ? choice : tabs[0].id
  const body = useRef<HTMLDivElement>(null)
  useDisclosureViewport(timer ? ref : body, t && tools ? (timer ? 'sleep' : tab) : undefined)
  if (!t || !tools) return null
  if (timer)
    return (
      <ToolsDialog title={cn('定时停止', 'Sleep timer')} close={close} timer panel={ref}>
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
      </ToolsDialog>
    )
  const seek = (time: number) => send({ type: 'seek', time, session: s.session })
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
  const cueTitle = cn('字幕秒数', 'Cue seconds')
  const { validCue, scale, offset, canAlign } = captionAlignment(anchor, target, time, s.prefs.subtitleOffset)
  return (
    <ToolsDialog title={title} close={close} panel={ref}>
      <div className="row">
        <h2>{title}</h2>
        <span className="media-tool-title" ref={titleHint}>
          {t.title}
        </span>
        <span className="list-return-slot" aria-hidden />
        <Btn title={cn('关闭', 'Close')} click={close}>
          <Icon name="close" />
        </Btn>
      </div>
      <nav aria-label={title} onFocus={e => {
        if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth)
          e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }}>
        <Segments
          label={title}
          items={tabs.map((v) => v.text)}
          keys={tabs.map((v) => v.id)}
          icons={tabs.map((v) => v.icon)}
          value={tabs.findIndex((v) => v.id === tab)}
          change={(i) => {
            const { id } = tabs[i]
            switchTab(id)
            if (id === 'discovery') {
              const repeat = privateMode(s) || s.privateTrack ? 'ignore' : s.prefs.discoveryRepeat
              show(discovery(t, Object.values(s.tracks), repeat === 'ignore' ? [] : s.history, en, repeat))
            }
          }}
        />
      </nav>
      <ListViewport en={en} returnDock="toolbar" className="body tool-body scroll" key={tab} ref={body}>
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
          <PlaybackMarks
            tools={tools} tab={tab} en={en} time={time} duration={s.duration}
            cmd={cmd} seek={seek} name={name} rename={rename}
          />
        )}
        {tab === 'study' && !t.video && s.lines.some((line) => line.time >= 0) && exportRow()}
        {tab === 'timer' && (
          <>
            <SleepTimer plan={tools} en={en} s={s} time={time} send={send} />
            <PlaybackPreferences s={s} en={en} send={send} cmd={cmd} />
          </>
        )}
      </ListViewport>
    </ToolsDialog>
  )
}
