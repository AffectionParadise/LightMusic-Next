import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import type { Line, LyricDocumentMeta } from '../../../../core/lyrics'
import { serializeFia } from '../../../../core/foliaProject'
import {
  calibrate, calibrationDraft, calibrationEnd, calibrationWords, revise,
  type CalibrationDraft, type CalibrationHistory, type CalibrationTarget
} from '../../../../core/lyricCalibration'
import { ClearField, SpinnerField } from '../../ui/Inputs'
import { ValidatedForm } from '../../ui/ValidatedForm'
import { Reveal } from '../../ui/Disclosure'
import { decode } from './foliaAiFeedback'
import { FoliaOfflineLyrics } from './FoliaOfflineLyrics'
import { ReferenceWave } from './ReferenceWave'

type Props = {
  en: boolean
  current?: { id: string; session: number; duration: number; song: LyricDocumentMeta['song']; lines?: () => Line[] }
}

type Project = { history: CalibrationHistory; duration: number; title: string }

export function FoliaTimeline({ en, current }: Props) {
  const cn = (zh: string, english: string) => en ? english : zh
  const [project, setProject] = useState<Project>()
  const [busy, setBusy] = useState(false)
  const [message, notify] = useState('')
  const [revision, setRevision] = useState(0)
  const [discard, setDiscard] = useState(false)

  function open(lines: Line[], duration: number, song?: LyricDocumentMeta['song']) {
    if (!lines.length) throw Error('No timed lyrics')
    const meta = lines[0].documentMeta
    const rows = lines.slice()
    if (!meta && song) rows[0] = { ...rows[0], documentMeta: { song } }
    setProject({
      title: meta?.song?.title || song?.title || cn('外部工程', 'External project'),
      duration: (meta?.song?.durationMs ?? 0) / 1000 || duration || lines.at(-1)!.endTime || 0,
      history: { past: [], current: { lines: rows, target: { index: 0 } }, future: [] }
    })
    setDiscard(false)
    setRevision(n => n + 1)
    notify('')
  }
  async function handle(action: 'read' | 'write' | 'preview') {
    setBusy(true)
    try {
      if (action === 'read') {
        const raw = await window.light.send({ type: 'foliaEdit', action })
        if (!raw) return
        const result = decode<{ ok: boolean; lines: Line[] }>(raw)
        if (!result?.ok || !result.lines?.length) throw Error()
        open(result.lines, 0)
      } else if (project) {
        const document = serializeFia(project.history.current.lines, project.duration)
        const raw = action === 'write'
          ? await window.light.send({ type: 'foliaEdit', action, document })
          : current && await window.light.send({ type: 'foliaEdit', action, document, track: current.id, session: current.session })
        if (!raw) return
        if (!decode<{ ok: boolean }>(raw)?.ok) throw Error()
        notify(action === 'write' ? cn('工程已另存。', 'Project saved.') :
          cn('已在当前歌曲临时试用，切歌后恢复。', 'Applied for this track until you switch songs.'))
      }
    } catch {
      notify(cn('无法读取或应用工程。请检查格式、文件大小和当前歌曲。', 'Check the format, file size and current track.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="fia-work" aria-label={cn('逐词校时', 'Word timing')}>
      <div className="fia-tools">
        <strong>{cn('逐词校时', 'Word timing')}</strong>
        <div className="grow" />
        <button className="pill" disabled={busy || !!project || !current?.lines} onClick={() => current?.lines &&
          open(current.lines(), current.duration, current.song)}>{cn('载入当前歌词', 'Use current lyrics')}</button>
        <button className="pill" disabled={busy || !!project} onClick={() => void handle('read')}>
          {cn('打开独立 .fia', 'Open separate .fia')}
        </button>
      </div>
      <FoliaOfflineLyrics en={en} disabled={busy || !!project} open={rows => open(rows, 0)} />
      <Reveal>
        {project && <>
          <Editor key={revision} en={en} project={project} notify={notify} update={history => {
            setProject({ ...project, history })
            setDiscard(false)
            notify('')
          }} />
          <div className="fia-tools">
            <button className="pill" disabled={busy} onClick={() => {
              if (!discard && project.history.past.length) {
                setDiscard(true)
                notify(cn('未另存的改动会丢失。再次点击确认。', 'Unsaved changes will be lost. Press again to confirm.'))
              } else {
                setProject(undefined)
                notify('')
              }
            }}>{discard ? cn('确认关闭', 'Confirm close') : cn('关闭工程', 'Close project')}</button>
            <div className="grow" />
            <button className="pill" disabled={!current || busy} onClick={() => void handle('preview')}>
              {cn('当前歌曲试用', 'Try on current song')}
            </button>
            <button className="pill primary" disabled={busy} onClick={() => void handle('write')}>
              {cn('另存 .fia', 'Save .fia as')}
            </button>
          </div>
        </>}
      </Reveal>
      <Reveal>{message && <p role="status">{message}</p>}</Reveal>
    </section>
  )
}

type EditorProps = {
  en: boolean
  project: Project
  update: (history: CalibrationHistory) => void
  notify: (message: string) => void
}
function Editor({ en, project: { history, duration, title }, update, notify }: EditorProps) {
  const cn = (zh: string, english: string) => en ? english : zh
  const { current } = history
  const { lines, target } = current
  const draft = calibrationDraft(current, duration)
  const [zoom, setZoom] = useState(100)
  const [audio, setAudio] = useState<File>()
  const [loop, setLoop] = useState<number>()
  const picker = useRef<HTMLInputElement>(null)
  const player = useRef<HTMLAudioElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const marker = useRef<HTMLDivElement>(null)
  const anchor = useRef<{ seconds: number; pixel: number } | null>(null)
  const [drag, setDrag] = useState<{ target: CalibrationTarget; x: number; delta: number }>()
  const start = Math.max(0, Math.min(lines.length - 4, target.index - 1))
  const visible = lines.slice(start, start + 4)
  const origin = Math.max(0, lines[start].time - 0.25)
  const until = Math.max(...visible.map((_, i) => calibrationEnd(lines, start + i, duration)))
  const width = Math.min(120000, Math.max(300, Math.ceil((until - origin) * zoom) + 70))
  const scale = Math.min(zoom, (width - 70) / (until - origin || 1))

  useEffect(() => {
    const node = player.current
    if (!audio || !node) return
    const url = URL.createObjectURL(audio)
    node.src = url
    return () => {
      node.pause()
      node.removeAttribute('src')
      node.load()
      URL.revokeObjectURL(url)
    }
  }, [audio])
  useEffect(() => {
    const node = player.current
    if (!audio || !node) return
    let frame = 0
    function draw() {
      if (!node) return
      if (loop !== undefined && !node.paused && node.currentTime >= calibrationEnd(lines, loop, duration))
        node.currentTime = lines[loop].time
      if (marker.current) marker.current.style.left = (node.currentTime - origin) * scale + 'px'
      if (!node.paused) frame = requestAnimationFrame(draw)
    }
    function startClock() { cancelAnimationFrame(frame); draw() }
    node.addEventListener('play', startClock)
    node.addEventListener('seeked', startClock)
    draw()
    return () => {
      cancelAnimationFrame(frame)
      node.removeEventListener('play', startClock)
      node.removeEventListener('seeked', startClock)
    }
  }, [audio, duration, lines, loop, origin, scale])

  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    const x = (draft.start / 1000 - origin) * scale
    const fixed = anchor.current
    anchor.current = null
    if (fixed) el.scrollLeft = (fixed.seconds-origin)*scale-fixed.pixel
    else if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = x - 36
  }, [origin, scale, draft.start, zoom])
  function resize(delta: number, clientX?: number) {
    const el = strip.current
    if (!el || drag || (delta < 0 ? zoom<=50 : zoom>=400)) return
    const left = el.firstElementChild?.getBoundingClientRect().left ?? 0
    const seconds = clientX===undefined ? draft.start/1000 : origin+(clientX-left)/scale
    anchor.current = { seconds, pixel: (seconds-origin)*scale-el.scrollLeft }
    setZoom(value => Math.min(400,Math.max(50,value + delta)))
  }
  useEffect(() => {
    const el = strip.current
    if (!el) return
    function wheel(e: WheelEvent) {
      if ((!e.ctrlKey && !e.metaKey) || !e.deltaY) return
      e.preventDefault()
      e.stopPropagation()
      resize(e.deltaY<0 ? 50 : -50,e.clientX)
    }
    el.addEventListener('wheel',wheel,{passive:false})
    return () => el.removeEventListener('wheel',wheel)
  })
  function apply(value: CalibrationDraft, chosen = target) {
    try {
      update(revise(history, calibrate({ lines, target: chosen }, value, duration)))
    } catch {
      notify(cn('检查起止时间、前后顺序与原文。词时间必须在当前行内。', 'Check text and timing. Keep words ordered and inside the line.'))
    }
  }
  function select(chosen: CalibrationTarget) {
    update({ ...history, current: { lines, target: chosen } })
  }
  function shift(chosen: CalibrationTarget, delta: number) {
    const initial = calibrationDraft({ lines, target: chosen }, duration)
    apply({ ...initial, start: initial.start + delta, end: initial.end + delta }, chosen)
  }
  function preview() {
    const node = player.current
    if (!node || !audio) return
    node.currentTime = lines[loop ?? target.index].time
    void node.play().catch(() => notify(cn('无法播放参考音频。', 'Cannot play reference audio.')))
  }
  function block(chosen: CalibrationTarget, text: string, begin: number, end: number) {
    const selected = chosen.index === target.index && chosen.word === target.word
    const active = drag && drag.target.index === chosen.index && drag.target.word === chosen.word
    const title = text + ' · ' + Math.round(begin * 1000) + '–' + Math.round(end * 1000) + ' ms'
    const delta = (e: PointerEvent) => Math.round((e.clientX - drag!.x) / scale * 1000)
    return (
      <button type="button" key={chosen.word ?? 'lead'} className="fia-span" data-tip={title} aria-label={title}
        aria-pressed={selected}
        style={{ left: (begin - origin) * scale, width: Math.max(5, (end - begin) * scale - 2),
          transform: active ? 'translateX(' + drag.delta * scale / 1000 + 'px)' : undefined }}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return
          event.currentTarget.setPointerCapture(event.pointerId)
          setDrag({ target: chosen, x: event.clientX, delta: 0 })
        }}
        onPointerMove={event => {
          if (active && drag) setDrag({ ...drag, delta: delta(event) })
        }}
        onPointerUp={event => {
          if (!active || !drag) return
          const move = delta(event)
          if (Math.abs(event.clientX - drag.x) > 3) shift(chosen, move)
          else select(chosen)
          setDrag(undefined)
        }}
        onLostPointerCapture={() => setDrag(undefined)}
        onClick={e => { if (e.detail === 0) select(chosen) }}
        onKeyDown={e => {
          if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
          e.preventDefault()
          e.stopPropagation()
          shift(chosen, (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 50 : 1))
        }}>{text}</button>
    )
  }
  return (
    <div className="fia-editor">
      <p><strong>{title}</strong> · {cn('仅在此处编辑草稿，关闭窗口前请另存。', 'Save a copy before closing the window.')}</p>
      <div className="fia-tools">
        <button className="pill" onClick={() => picker.current?.click()}>{cn('参考音频', 'Reference audio')}</button>
        <input hidden type="file" accept="audio/*" ref={picker} onChange={event => {
          const file = event.target.files?.[0]
          if (file) { setAudio(file); setLoop(undefined) }
          event.target.value = ''
        }} />
        <audio hidden ref={player} preload="metadata" />
        <button className="pill" disabled={!audio} onClick={preview}>{cn('试听', 'Listen')}</button>
        <button className="pill" disabled={!audio} onClick={() => player.current?.pause()}>{cn('暂停', 'Pause')}</button>
        <button className="pill" disabled={!audio} aria-pressed={loop !== undefined}
          onClick={() => {
            if (loop !== undefined) setLoop(undefined)
            else { setLoop(target.index); preview() }
          }}>{loop !== undefined ? cn('循环第 ' + (loop + 1) + ' 行', 'Looping line ' + (loop + 1)) : cn('循环本句', 'Loop line')}</button>
        <div className="grow" />
        <button className="pill" disabled={!history.past.length} onClick={() => update(revise(history, 'undo'))}>{cn('撤销', 'Undo')}</button>
        <button className="pill" disabled={!history.future.length} onClick={() => update(revise(history, 'redo'))}>{cn('重做', 'Redo')}</button>
      </div>
      <div className="fia-tools">
        <button className="pill" disabled={!target.index} onClick={() => select({ index: target.index - 1 })}>{cn('上一行', 'Previous line')}</button>
        <span>{target.index + 1} / {lines.length}</span>
        <button className="pill" disabled={target.index + 1 >= lines.length} onClick={() => select({ index: target.index + 1 })}>{cn('下一行', 'Next line')}</button>
        <div className="grow" />
        <button className="pill" disabled={zoom <= 50} onClick={() => resize(-50)}>{cn('缩小', 'Zoom out')}</button>
        <span>{zoom}%</span>
        <button className="pill" disabled={zoom >= 400} onClick={() => resize(50)}>{cn('放大', 'Zoom in')}</button>
      </div>
      <div className="fia-strip" ref={strip}>
        <div style={{ width, position: 'relative' }}>
          <ReferenceWave file={audio} audio={player} viewport={strip} origin={origin} scale={scale} en={en} />
          {visible.map((line, i) => {
            const index = start + i
            const end = calibrationEnd(lines, index, duration)
            return <div key={index} className="fia-lane">
              <div>{block({ index }, line.text, line.time, end)}</div>
              <div>{calibrationWords(line, end).map((w, word) => block({ index, word }, w.text, w.startTime, w.endTime))}</div>
            </div>
          })}
          <div hidden={!audio} className="fia-cursor" ref={marker} />
        </div>
      </div>
      <p>{cn('拖动行或词可平移时间，Ctrl 或 ⌘ 加滚轮围绕指针缩放。无逐词时间的行仅在修改词后写入临时时间。', 'Drag a line or word to move it. Ctrl or ⌘ + wheel zooms around the pointer. Estimated times are saved only after editing a word.')}</p>
      <TimingFields key={JSON.stringify([target, draft])} en={en} draft={draft} submit={apply} />
    </div>
  )
}

function TimingFields({ en, draft, submit }: { en: boolean; draft: CalibrationDraft; submit: (v: CalibrationDraft) => void }) {
  const [start, setStart] = useState(String(draft.start))
  const [end, setEnd] = useState(String(draft.end))
  const fieldId = useId()
  const [text, setText] = useState(draft.text)
  const [sub, setSub] = useState(draft.translation)
  const textLabel = sub === undefined ? en ? 'Word' : '词' : en ? 'Line' : '原文'
  return (
    <ValidatedForm en={en} className="fia-fields" onSubmit={e => {
      e.preventDefault()
      submit({ start: Number(start), end: Number(end), text, translation: sub })
    }}>
      <div className="fia-text-field">
        <label htmlFor={fieldId}>{textLabel}</label>
        <ClearField id={fieldId} required value={text} change={setText}
          clearLabel={en ? 'Clear text' : '清空正文'} />
      </div>
      <Reveal>{sub !== undefined && (
        <div className="fia-text-field">
          <label htmlFor={fieldId + '-translation'}>{en ? 'Translation' : '译文'}</label>
          <ClearField id={fieldId + '-translation'} value={sub} change={setSub}
            clearLabel={en ? 'Clear translation' : '清空译文'} />
        </div>
      )}</Reveal>
      <label>{en ? 'Start (ms)' : '开始（毫秒）'}
        <SpinnerField label={en ? 'Start' : '开始'} min={0} max={604800000} step={1} required value={start} change={setStart} /></label>
      <label>{en ? 'End (ms)' : '结束（毫秒）'}
        <SpinnerField label={en ? 'End' : '结束'} min={0} max={604800000} step={1} required value={end} change={setEnd} /></label>
      <button type="submit" className="pill">{en ? 'Apply changes' : '应用修改'}</button>
    </ValidatedForm>
  )
}
