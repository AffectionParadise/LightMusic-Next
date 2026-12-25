import { useEffect, useMemo, useState } from 'react'
import type { Shared } from '../../App'
import { active, type Command } from '../../../../shared/model'
import { lyricSegmentEntries, lyricTextDigest, localSegmentParts, parseSegmentationJson, partsFromCuts, segmentCuts } from '../../../../core/lyricSegmentation'
import { Icon } from '../../ui/Controls'
import { useDialogFocus } from '../../ui/Popups'
import { FoliaAiConnection } from './FoliaAiConnection'
import type { FoliaAiReply } from '../../../../shared/foliaAi'
import './foliaSegmentation.css'

type Props = Pick<Shared, 's' | 'en' | 'send'> & { close: () => void }

export function FoliaSegmentation({ s, en, send, close }: Props) {
  const track = active(s)
  const entries = useMemo(() => lyricSegmentEntries(s.lines), [s.lines])
  const existing = track?.id ? s.prefs.lyricSegments?.[track.id] ?? [] : []
  const initial = useMemo(() => Object.fromEntries(entries.map((entry) => {
    const row = existing.find((item) => item.startMs === Math.round(entry.line.time * 1000) &&
      item.textDigest === lyricTextDigest(entry.line.text) && item.occurrence === entry.occurrence)
    return [entry.key, row ? (partsFromCuts(entry.line.text, row.cuts) ?? [entry.line.text]) : localSegmentParts(entry.line.text)]
  })), [entries, existing])
  const [draft, setDraft] = useState<Record<string, string[] | undefined>>(initial)
  const [selected, setSelected] = useState(0)
  const [json, setJson] = useState('')
  const [message, setMessage] = useState('')
  const dialog = useDialogFocus<HTMLElement>('foliaSegmentation', '.folia-segmentation-launch')
  useEffect(() => {
    setDraft(initial)
    setSelected(0)
    setMessage('')
  }, [initial])
  const current = entries[selected]
  const currentParts = current ? draft[current.key] ?? localSegmentParts(current.line.text) : []
  const cn = (zh: string, english: string) => (en ? english : zh)
  function updateCurrent(value: string) {
    const parts = value.split('/').map((part) => part.trim())
    if (!current || !segmentCuts(current.line.text, parts)) {
      setMessage(cn('分段拼接后必须与原文完全一致。含有斜杠的歌词请使用 JSON 导入。', 'Segments must reproduce the original text exactly. Use JSON when the lyric contains a slash.'))
      return
    }
    setDraft((old) => ({ ...old, [current.key]: parts }))
    setMessage('')
  }
  function importJson() {
    try {
      const rows = parseSegmentationJson(json, entries.map((entry) => entry.line.text))
      setDraft(Object.fromEntries(entries.map((entry, index) => [entry.key, rows[index]])))
      setJson('')
      setMessage(cn('已导入分词草稿。', 'Segmentation draft imported.'))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : cn('JSON 无效。', 'Invalid JSON.'))
    }
  }
  function save() {
    if (!track || !entries.length) return
    const rows = entries.flatMap((entry) => {
      const parts = draft[entry.key] ?? localSegmentParts(entry.line.text)
      const cuts = segmentCuts(entry.line.text, parts)
      return cuts ? [{
        startMs: Math.round(entry.line.time * 1000),
        textDigest: lyricTextDigest(entry.line.text),
        occurrence: entry.occurrence,
        voice: 'lead' as const,
        cuts,
        source: 'manual' as const
      }] : []
    })
    const patch: Command = { type: 'settings', patch: { lyricSegments: { ...s.prefs.lyricSegments, [track.id]: rows } } }
    send(patch)
    close()
  }
  function reset() {
    if (!track) return
    const next = { ...s.prefs.lyricSegments }
    delete next[track.id]
    send({ type: 'settings', patch: { lyricSegments: next } })
    close()
  }
  function acceptRemote(reply: FoliaAiReply) {
    if (!reply.ok || !reply.lines) return
    setDraft((old) => {
      const next = { ...old }
      reply.lines!.forEach((parts, index) => {
        const entry = entries[index]
        if (entry && segmentCuts(entry.line.text, parts)) next[entry.key] = parts
      })
      return next
    })
  }
  return (
    <div className="backdrop folia-segmentation" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <section className="dialog" ref={dialog} role="dialog" aria-modal="true" tabIndex={-1}
        aria-label={cn('Folia 歌词分词', 'Folia lyric segmentation')}>
        <div className="row">
          <div>
            <h2>{cn('Folia 歌词分词', 'Folia lyric segmentation')}</h2>
            <p className="folia-segmentation-intro">
              {cn('本地建议不会上传歌词。分词只改变词组边界，原有逐字时间保持不变。', 'Local suggestions never upload lyrics. Segmentation changes group boundaries while keeping word timing.')}
            </p>
          </div>
          <div className="grow" />
          <button className="pill" type="button" onClick={reset} disabled={!track || !existing.length}>
            <Icon name="resetPage" size={16} />{cn('恢复默认', 'Reset')}
          </button>
          <button className="pill" type="button" onClick={close}>
            <Icon name="close" size={16} />{cn('关闭', 'Close')}
          </button>
        </div>
        {!track || !entries.length ? (
          <div className="folia-segmentation-empty" role="status">
            {cn('当前歌曲没有可调整的同步歌词。', 'The current track has no timed lyrics to adjust.')}
          </div>
        ) : (
          <>
            <FoliaAiConnection en={en} task="segmentation" track={track.id} onGenerated={acceptRemote} />
            <div className="folia-segmentation-grid">
              <div className="folia-segmentation-list" role="listbox" aria-label={cn('歌词行', 'Lyric lines')}>
                {entries.map((entry, index) => (
                  <button key={entry.key} type="button" role="option" aria-selected={index === selected}
                    className={index === selected ? 'selected' : ''} onClick={() => setSelected(index)}>
                    <small>{index + 1}</small><span>{entry.line.text}</span>
                  </button>
                ))}
              </div>
              <div className="folia-segmentation-editor">
                <label>
                  <span>{cn('当前原文', 'Original line')}</span>
                  <strong>{current?.line.text}</strong>
                </label>
                <label>
                  <span>{cn('分词结果，用 / 分隔', 'Segments, separated with /')}</span>
                  <input
                    aria-label={cn('分词结果，用 / 分隔', 'Segmentation result, separated with /')}
                    value={currentParts.join('/')} onChange={(event) => updateCurrent(event.target.value)} />
                </label>
                <div className="folia-segmentation-chips" aria-label={cn('词组预览', 'Segment preview')}>
                  {currentParts.map((part, index) => <span key={index}>{part || '·'}</span>)}
                </div>
                <p className="folia-segmentation-hint">
                  {cn('保存后仅影响当前歌曲的歌词舞台和逐字视图。', 'Saving affects the current song’s lyric stage and word view only.')}
                </p>
              </div>
            </div>
            <div className="folia-segmentation-import">
              <label>
                <span>{cn('批量导入 JSON', 'Import JSON')}</span>
                <textarea value={json} onChange={(event) => setJson(event.target.value)} placeholder='{"lines":[["夜色","刚好"]]}' />
              </label>
              <button className="pill" type="button" onClick={importJson} disabled={!json.trim()}>
                <Icon name="importTheme" size={16} />{cn('导入草稿', 'Import draft')}
              </button>
            </div>
            {message && <p className="folia-segmentation-message" role="status">{message}</p>}
            <div className="row folia-segmentation-actions">
              <span className="folia-segmentation-count">{entries.length}{cn(' 行同步歌词', ' timed lines')}</span>
              <div className="grow" />
              <button className="pill primary" type="button" onClick={save}>
                <Icon name="applyTheme" size={16} />{cn('保存分词', 'Save segmentation')}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
