import { useEffect, useMemo, useState } from 'react'
import type { Shared } from '../../App'
import { aiFeedback, decode } from './foliaAiFeedback'
import { active } from '../../../../shared/model'
import {
  lyricSegmentEntries,
  segmentationRows,
  segmentRowKey,
  localSegmentParts,
  parseSegmentationJson,
  partsFromCuts,
  segmentCuts
} from '../../../../core/lyricSegmentation'
import { Icon } from '../../ui/Controls'
import { useDialogFocus } from '../../ui/Popups'
import { FoliaAiConnection } from './FoliaAiConnection'
import type { FoliaAiReply } from '../../../../shared/foliaAi'
import './foliaSegmentation.css'

type Props = Pick<Shared, 's' | 'en' | 'send'> & { close: () => void }

export function FoliaSegmentation({ s, en, close }: Props) {
  const track = active(s)
  const entries = useMemo(() => lyricSegmentEntries(s.lines), [s.lines])
  const existing = useMemo(
    () => (track?.id ? (s.prefs.lyricSegments?.[track.id] ?? []) : []),
    [s.prefs.lyricSegments, track?.id]
  )
  const signature = entries.map(entry => entry.key).join('|')
  const existingRows = useMemo(() => new Map(existing.map(row => [segmentRowKey(row), row])), [existing])
  const [draft, setDraft] = useState<Record<string, string[]>>({})
  const [selected, setSelected] = useState(0)
  const [json, setJson] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [remote, setRemote] = useState(false)
  const dialog = useDialogFocus<HTMLElement>('foliaSegmentation', '.folia-segmentation-launch')
  useEffect(() => {
    setDraft({})
    setSelected(0)
    setJson('')
    setMessage('')
    setRemote(false)
  }, [signature])
  const current = entries[selected]
  const partsFor = (entry: (typeof entries)[number]) => {
    const row = existingRows.get(entry.key)
    return draft[entry.key] ?? (row && partsFromCuts(entry.line.text, row.cuts)) ?? localSegmentParts(entry.line.text)
  }
  const currentParts = current ? partsFor(current) : []
  const cn = (zh: string, english: string) => (en ? english : zh)
  const choose = (index: number) => setSelected(Math.max(0, Math.min(entries.length - 1, index)))
  function updateCurrent(value: string) {
    if (!current) return
    const parts = value.split('/')
    setDraft((old) => ({ ...old, [current.key]: parts }))
    setRemote(false)
    setMessage(segmentCuts(current.line.text, parts) ? '' : cn(
      '分词须保留所有文字、空格和标点。原文包含斜杠时请使用 JSON 导入。',
      'Keep all text, spaces and punctuation. Import JSON for lines containing slashes.'
    ))
  }
  function importJson() {
    try {
      const rows = parseSegmentationJson(
        json,
        entries.map((entry) => entry.line.text)
      )
      setDraft(Object.fromEntries(entries.map((entry, index) => [entry.key, rows[index]])))
      setRemote(false)
      setJson('')
      setMessage(cn('已导入分词草稿。', 'Segmentation draft imported.'))
    } catch {
      setMessage(cn('请检查 JSON 的行数、格式和原文。', 'Check the JSON format, line count and original text.'))
    }
  }
  async function save(reset = false) {
    if (!track || !entries.length || saving) return
    const parts = entries.map(partsFor)
    const rows = reset ? [] : segmentationRows(entries, parts, remote ? 'accepted-ai' : 'manual')
    if (!rows) {
      const index = entries.findIndex((entry, i) => !segmentCuts(entry.line.text, parts[i]))
      choose(index)
      setMessage(cn(`第 ${index + 1} 行与原文不符，未保存。`, `Line ${index + 1} does not match. Nothing was saved.`))
      return
    }
    setSaving(true)
    try {
      const result = decode<{ ok: boolean; code?: string }>(await window.light.send({
        type: 'saveLyricSegments', track: track.id, session: s.session, rows
      }))
      if (result?.ok) close()
      else setMessage(aiFeedback(en, result?.code))
    } catch {
      setMessage(cn('保存失败，请检查记录容量。', 'Could not save. Check storage limits.'))
    } finally {
      setSaving(false)
    }
  }
  function acceptRemote(reply: FoliaAiReply) {
    if (!reply.ok || reply.lines?.length !== entries.length) return
    setDraft(Object.fromEntries(entries.map((entry, index) => [entry.key, reply.lines![index]])))
    setRemote(true)
    setMessage('')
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
          <button className="pill" type="button" onClick={() => void save(true)} disabled={saving || !track || !existing.length}>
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
            <FoliaAiConnection en={en} session={s.session} task="segmentation" track={track.id} onGenerated={acceptRemote} />
            <div className="folia-segmentation-grid">
              <div className="folia-segmentation-list" role="listbox" aria-label={cn('歌词行', 'Lyric lines')}>
                {entries.map((entry, index) => (
                  <button key={entry.key} type="button" role="option" aria-selected={index === selected}
                    className={index === selected ? 'selected' : ''} onClick={() => choose(index)}>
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
              <button className="pill primary" type="button" onClick={() => void save()} disabled={saving}>
                <Icon name="applyTheme" size={16} />{cn('保存分词', 'Save segmentation')}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
