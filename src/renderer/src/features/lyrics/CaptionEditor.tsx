import { Undo2 as ActionUndo2, LocateFixed as ActionLocateFixed, Check as ActionCheck } from 'lucide-react'
import { Segments } from '../../ui/Controls'
import { useEffect, useState, useMemo } from 'react'
import type { SubtitleRow } from '../../../../shared/playbackTools'
import type { Shared } from '../../lib/appContract'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { ClearField, ClearTextArea, SpinnerField } from '../../ui/Inputs'
import { ValidatedForm } from '../../ui/ValidatedForm'
import { ToolHeading } from '../player/ToolHeading'
import { helpTip } from '../settings/settingHelp'

function CueTime({
  label,
  name,
  time,
  en
}: {
  label: string
  name: 'start' | 'end'
  time: number
  en: boolean
}) {
  const [value, update] = useState(String(time))
  return (
    <SpinnerField
      {...helpTip(name === 'start' ? 'cueStart' : 'cueEnd', en)}
      label={label}
      name={name}
      min={0}
      max={604800}
      step={0.1}
      required
      value={value}
      change={update}
    />
  )
}

function CueText({ text, en }: { text: string; en: boolean }) {
  const [value, update] = useState(text)
  return (
    <ClearTextArea
      name="text"
      required
      maxLength={2048}
      aria-label={en ? 'Text' : '正文'}
      clearLabel={en ? 'Clear cue text' : '清空字幕正文'}
      value={value}
      change={update}
    />
  )
}

export function CaptionEditor({ s, send, en }: Pick<Shared, 's' | 'send' | 'en'>) {
  const tools = s.tools!
  const n = tools.notes
  const cn = (a: string, b: string) => (en ? b : a)
  const [data, setData] = useState<{ revision: number; rows: SubtitleRow[][] }>()
  const [query, search] = useState('')
  const [secondary, select] = useState(tools.primary < 0)
  const [limit, setLimit] = useState(10)
  const revision = tools.revision
  useEffect(() => {
    let live = true
    void window.light.captions(revision).then((rows) => {
      if (live) setData({ revision, rows })
    })
    return () => {
      live = false
    }
  }, [revision])
  const list = useMemo(() => {
    const filter = query.trim().toLowerCase()
    return (
      data?.rows[Number(secondary)]?.flatMap((cue, index) =>
        !cue.image && cue.text.toLowerCase().includes(filter) ? [{ cue, index }] : []
      ) || []
    )
  }, [data, query, secondary])
  return (
    <>
      <section className="tool-section">
        <ToolHeading pref="captionReview" title={cn('校对轨道', 'Review track')} en={en} />
        <div className="media-actions">
          <Segments
            label={cn('校对轨道', 'Review track')}
            items={[cn('主字幕', 'Primary'), cn('副字幕', 'Secondary')]}
            value={Number(secondary)}
            disabled={[tools.primary < 0, tools.secondary < 0]}
            change={(index) => {
              select(!!index)
              setLimit(10)
            }}
          />
          <ClearField
            aria-label={cn('查找字幕', 'Find cues')}
            clearLabel={cn('清除搜索', 'Clear search')}
            placeholder={cn('查找字幕', 'Find cues')}
            value={query}
            change={(value) => {
              search(value)
              setLimit(10)
            }}
          />
          <button
            disabled={!tools.undoCount}
            onClick={() => send({ type: 'playbackTools', session: s.session, action: 'undoCaption' })}
          >
            <ActionUndo2 size={15} aria-hidden="true" className="action-symbol" />
            {cn('撤销', 'Undo')} · {tools.undoCount || 0}
          </button>
        </div>
        <ToolHeading pref="captionEdit" title={cn('逐句校对', 'Edit cues')} en={en}>
          <span>{list.length}</span>
        </ToolHeading>
        <p>
          {!list.length && data?.revision === revision
            ? cn(
                '没有匹配的文字字幕，请检查所选轨道和搜索内容。',
                'No text cues found. Check the selected track and search terms.'
              )
            : cn(
                '按原轨道秒数编辑，仅本次加载生效。请从字幕页另存。',
                'Edit source times in seconds. Export from Subtitles to keep your changes.'
              )}
        </p>
      </section>
      {data?.revision === revision &&
        list.slice(0, limit).map(({ cue, index }) => (
          <ValidatedForm
            en={en}
            className="caption-edit"
            key={[revision, secondary, index].join('-')}
            onSubmit={(e) => {
              e.preventDefault()
              const fields = new FormData(e.currentTarget)
              send({
                type: 'captionCorrection',
                revision,
                index,
                secondary,
                start: Number(fields.get('start')),
                end: Number(fields.get('end')),
                text: String(fields.get('text'))
              })
            }}
          >
            {cue.speaker && <strong dir="auto">{cue.speaker}</strong>}
            {!!cue.tokens?.length && (
              <details>
                <summary>
                  {cn('识别置信度', 'Token confidence')} ·{' '}
                  {Math.round((100 * cue.tokens.reduce((total, t) => total + t.p, 0)) / cue.tokens.length)}%
                </summary>
                {cue.tokens.map(({ word, p }, i) => (
                  <span key={i}>
                    {word} ({Math.round(p * 100)}%){' '}
                  </span>
                ))}
              </details>
            )}
            <CueText text={cue.text} en={en} />
            <div className="media-actions">
              <span>{cn('开始（秒）', 'Start (s)')}</span>
              <CueTime label={cn('开始秒数', 'Start')} name="start" time={cue.start} en={en} />
              <span>{cn('结束（秒）', 'End (s)')}</span>
              <CueTime label={cn('结束秒数', 'End')} name="end" time={cue.end} en={en} />
              <button
                type="button"
                onClick={() => {
                  const time =
                    (cue.start -
                      s.prefs.subtitleOffset -
                      (n.offset || 0) -
                      (secondary ? n.secondaryOffset || 0 : 0)) /
                    (n.scale || 1)
                  send({ type: 'seek', time: Math.max(0, time), session: s.session })
                }}
              >
                <ActionLocateFixed size={15} aria-hidden="true" className="action-symbol" />
                {cn('跳转', 'Seek')}
              </button>
              <button type="submit" className="tool-primary">
                <ActionCheck size={15} aria-hidden="true" className="action-symbol" />
                {cn('应用', 'Apply')}
              </button>
            </div>
          </ValidatedForm>
        ))}
      {data?.revision === revision && (list.length > limit ? (
        <LazyTail key={limit} en={en} load={async () => setLimit((count) => count + 10)} />
      ) : list.length > 0 ? (
        <ListEnd en={en} kind="captions" />
      ) : null)}
    </>
  )
}
