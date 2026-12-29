import { ListViewport } from '../../ui/ListViewport'
import { useEffect, useId, useMemo, useState } from 'react'
import type { Shared } from '../../lib/appContract'
import { aiFeedback, decode } from './foliaAiFeedback'
import { FoliaExchange, FoliaExchangeRow } from './FoliaExchange'
import { recoverSegmentRows } from '../../../../core/foliaProject'
import { foliaPrompt } from '../../../../core/foliaAiInput'
import { Reveal } from '../../ui/Disclosure'
import { privateMode } from '../../../../shared/playHistory'
import { FoliaTimeline } from './FoliaTimeline'
import { active } from '../../../../shared/model'
import {
  lyricSegmentEntries,
  segmentationRows,
  segmentRowKey,
  localSegmentParts,
  parseSegmentationJson,
  partsFromCuts,
  graphemeParts,
  segmentCuts
} from '../../../../core/lyricSegmentation'
import { Icon } from '../../ui/Controls'
import { ClearTextArea } from '../../ui/Inputs'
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
  const fieldId = useId()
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
  }, [signature, track?.id, s.session])
  const current = entries[selected]
  const partsFor = (entry: (typeof entries)[number]) => {
    const row = existingRows.get(entry.key)
    return draft[entry.key] ?? (row && partsFromCuts(entry.line.text, row.cuts)) ?? entry.line.wordSegments ?? localSegmentParts(entry.line.text)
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
  const letters = current ? graphemeParts(current.line.text) : []
  const cuts = current && segmentCuts(current.line.text, currentParts)
  function toggle(cut: number) {
    if (!current) return
    const next = new Set(cuts)
    if (!next.delete(cut)) next.add(cut)
    const parts = partsFromCuts(current.line.text, [...next].sort((a, b) => a - b))
    if (!parts) return
    setDraft(old => ({ ...old, [current.key]: parts }))
    setRemote(false)
    setMessage('')
  }
  const texts = entries.map(entry => entry.line.text)
  const draftJson = JSON.stringify({ lines: entries.map(partsFor) })
  const recovered = useMemo(() => {
    try { return recoverSegmentRows(json, entries.map(entry => entry.line.text)) } catch { return [] }
  }, [json, entries])
  const partial = recovered.filter(Boolean).length
  function importPartial() {
    setDraft(old => ({ ...old, ...Object.fromEntries(entries.flatMap((entry, i) =>
      recovered[i] ? [[entry.key, recovered[i]]] : [])) }))
    setRemote(false)
    setJson('')
    setMessage(cn(`已替换 ${partial} 行，其他行保留原草稿。`, `Updated ${partial} lines. Other lines kept.`))
  }
  async function project(output: boolean) {
    if (!track || saving) return
    setSaving(true)
    try {
      const raw = await window.light.send({ type: 'foliaProject', session: s.session, track: track.id,
        draft: output ? draftJson : undefined })
      if (!raw) return
      const result = decode<{ok: boolean; lines?: string[][]}>(raw)
      if (!result?.ok) throw Error()
      if (result.lines) {
        const rows = parseSegmentationJson(JSON.stringify(result.lines), texts)
        setDraft(Object.fromEntries(entries.map((entry, index) => [entry.key, rows[index]])))
        setRemote(false)
      }
      setMessage(output ? cn('已导出工程。', 'Project exported.') : cn('已载入词界，保留当前时间轴。', 'Boundaries loaded. Timing unchanged.'))
    } catch {
      setMessage(cn('工程读写失败，请检查格式、歌词和行时间。', 'Project failed. Check the format, text and line times.'))
    } finally { setSaving(false) }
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
    if (!reply.ok) return
    if (reply.partial) {
      setJson(JSON.stringify({ lines: reply.partial }))
      setMessage(cn('部分分词未通过校验。请在批量导入区确认匹配行。', 'Some lines failed validation. Review matching lines below.'))
      return
    }
    if (reply.lines?.length !== entries.length) return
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
          <FoliaTimeline en={en} current={track && !track.video && !s.privateTrack && !privateMode(s) ? {
            id: track.id, session: s.session, duration: track.duration || 0,
            song: { title: track.title, artist: track.artist, album: track.album },
            lines: !entries.length ? undefined : () => entries.map(entry => draft[entry.key] || existingRows.has(entry.key)
              ? { ...entry.line, wordSegments: partsFor(entry) } : entry.line)
          } : undefined} />
        {!track || !entries.length ? (
          <div className="folia-segmentation-empty" role="status">
            {cn('当前歌曲没有可调整的同步歌词。', 'The current track has no timed lyrics to adjust.')}
          </div>
        ) : (
          <>
            <FoliaAiConnection en={en} session={s.session} task="segmentation" track={track.id} onGenerated={acceptRemote} />
            <div className="folia-segmentation-grid">
              <ListViewport en={en} className="folia-segmentation-list" role="listbox" aria-label={cn('歌词行', 'Lyric lines')}>
                {entries.map((entry, index) => (
                  <button key={entry.key} type="button" role="option" aria-selected={index === selected}
                    className={index === selected ? 'selected' : ''} onClick={() => choose(index)}>
                    <small>{index + 1}</small><span>{entry.line.text}</span>
                  </button>
                ))}
              </ListViewport>
              <div className="folia-segmentation-editor">
                <label>
                  <span>{cn('当前原文', 'Original line')}</span>
                  <strong>{current?.line.text}</strong>
                </label>
                <div className="folia-segmentation-field">
                  <label htmlFor={fieldId + '-parts'}>{cn('分词结果，用 / 分隔', 'Segments, separated with /')}</label>
                  <ClearTextArea
                    id={fieldId + '-parts'}
                    aria-label={cn('分词结果，用 / 分隔', 'Segmentation result, separated with /')}
                    clearLabel={cn('清空本行分词', 'Clear current line segments')}
                    rows={2}
                    value={currentParts.join('/')}
                    change={(value) => updateCurrent(value.replace(/[\r\n]/g, ''))}
                  />
                </div>
                <div className="folia-segmentation-chips" aria-label={cn('词组预览', 'Segment preview')}>
                  {currentParts.map((part, index) => <span key={index}>{part || '·'}</span>)}
                </div>
                  <div className="folia-boundaries" role="group" aria-label={cn('逐字校对，按方向键定位，空格切换词界', 'Use arrows to move, Space to toggle a break')}>
                    {letters.slice(0, -1).map((letter, i) => (
                      <button key={i} type="button" className="pill" aria-pressed={!!cuts?.includes(i + 1)}
                        aria-label={cn(`第 ${i + 1} 字「${letter}」后分词`, `Break after ${i + 1} “${letter}”`)}
                        tabIndex={i === 0 ? 0 : -1}
                        onKeyDown={event => {
                          const el = event.currentTarget
                          const target = event.key === 'ArrowLeft' ? el.previousElementSibling :
                            event.key === 'ArrowRight' ? el.nextElementSibling : null
                          if (target instanceof HTMLButtonElement) { event.preventDefault(); target.focus() }
                        }}
                        onClick={() => toggle(i + 1)}>
                        {letter}{cuts?.includes(i + 1) ? ' |' : ' ·'}
                      </button>
                    ))}
                    <span>{letters.at(-1)}</span>
                  </div>
                <p className="folia-segmentation-hint">
                  {cn('保存后仅影响当前歌曲的歌词舞台和逐字视图。', 'Saving affects the current song’s lyric stage and word view only.')}
                </p>
              </div>
            </div>
            <div className="folia-segmentation-import">
              <div className="folia-segmentation-field">
                <label htmlFor={fieldId + '-import'}>{cn('批量导入 JSON', 'Import JSON')}</label>
                <ClearTextArea
                  id={fieldId + '-import'}
                  aria-label={cn('批量导入 JSON', 'Import JSON')}
                  clearLabel={cn('清空分词 JSON', 'Clear segmentation JSON')}
                  value={json}
                  change={setJson}
                  placeholder='{"lines":[["夜色","刚好"]]}'
                />
              </div>
              <button className="pill" type="button" onClick={importJson} disabled={!json.trim()}>
                <Icon name="importTheme" size={16} />{cn('导入草稿', 'Import draft')}
              </button>
            </div>
              <Reveal>{!!partial && partial < entries.length && (
                <button type="button" className="pill" onClick={importPartial}>
                  {cn(`仅导入匹配的 ${partial} 行，其余保留`, `Import ${partial} matching lines only`)}
                </button>
              )}</Reveal>
              <FoliaExchange en={en} prompt={foliaPrompt('segmentation', { lines: texts })} draft={draftJson} notify={setMessage}>
                <FoliaExchangeRow
                  label={cn('分词工程', 'Segmentation project')}
                  description={cn(
                    '含原文、译文、音译、时间轴与草稿词界。载入仅替换词界。',
                    'Includes text, translations, readings, timing and breaks. Only breaks are imported.'
                  )}
                >
                  <button type="button" className="pill" disabled={saving} onClick={() => void project(false)}>
                    {cn('载入 .fia', 'Load .fia')}
                  </button>
                  <button type="button" className="pill" disabled={saving} onClick={() => void project(true)}>
                    {cn('导出 .fia', 'Export .fia')}
                  </button>
                </FoliaExchangeRow>
              </FoliaExchange>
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
