import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { Eraser as ActionEraser, X as ActionX } from 'lucide-react'
import { ImagePlus, ImageMinus, Save, FolderOpen, Disc3 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { duration, type TagPatch, type Track } from '../../../../shared/model'
import { tagFields, maxArt, numericTags, tagLength, validNumber, type TagDetails } from '../../../../shared/tags'
import { api } from '../../audio/audio'
import type { Send } from '../../App'
import { useDialogFocus } from '../../ui/Popups'
import './tags.css'
export function Tags({
  tracks,
  send,
  close,
  en
}: {
  tracks: Track[]
  send: Send
  close: () => void
  en: boolean
}) {
  const [patch, setPatch] = useState<TagPatch>({})
  const [tab, setTab] = useState(0)
  const [info, loaded] = useState<TagDetails>()
  const [error, report] = useState('')
  const dialog = useDialogFocus<HTMLElement>('tags')
  const picker = useRef<HTMLInputElement>(null)
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const t = tracks[0]
  const one = tracks.length === 1
  const cover = patch.cover ?? (one ? t.cover : '')
  const invalid = tagFields.some(([key]) => !validNumber(key, patch[key] || ''))
  useEffect(() => {
    let alive = true
    api
      .readTags(tracks.map((t) => t.id))
      .then((value) => {
        if (alive) loaded(value)
      })
      .catch(() => {
        if (alive) loaded({ values: {}, read: 0, total: tracks.length })
      })
    return () => {
      alive = false
    }
  }, [tracks])
  function change(field: keyof TagPatch, value?: string) {
    setPatch((old) => {
      const next = { ...old }
      if (value === undefined || (field !== 'cover' && info?.values[field] === value)) delete next[field]
      else next[field] = value
      return next
    })
  }
  function image(file?: File) {
    if (!file) return
    const warning = cn('请选择 5 MB 以内的 JPG 或 PNG 图片', 'Choose a JPG or PNG up to 5 MB')
    if (file.size > maxArt || !['image/png', 'image/jpeg'].includes(file.type)) return report(warning)
    const reader = new FileReader()
    reader.onload = () => {
      report('')
      change('cover', String(reader.result))
    }
    reader.onerror = () => report(warning)
    reader.readAsDataURL(file)
  }
  return (
    <div
      className="backdrop"
      onClick={(e) => {
        if (e.currentTarget === e.target) close()
      }}
    >
      <section
        ref={dialog}
        tabIndex={-1}
        aria-modal="true"
        role="dialog"
        aria-labelledby="tag-title"
        className="dialog tag-editor"
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
        }}
      >
        <div className="row">
          <h2 id="tag-title">{cn('编辑文件标签', 'Edit file tags')}</h2>
          <span className="tag-subject" data-tip={one ? t.filename : undefined}>
            {one ? t.title : cn('已选 ', 'Selected ') + tracks.length}
          </span>
        </div>
        <div className="row tag-tabs" role="tablist">
          {[
            cn('基本信息', 'Basic'),
            cn('详细信息', 'Details'),
            cn('歌词与注释', 'Lyrics & notes'),
            cn('文件信息', 'Files')
          ].map((name, i) => (
            <button
              key={name}
              role="tab"
              aria-selected={i === tab}
              className={'pill ' + (i === tab ? 'primary' : '')}
              onClick={() => setTab(i)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="body" role="tabpanel" key={tab}>
          {tab === 3 ? (
            <div className="tag-files">
              {tracks.slice(0, 100).map((track, i) => (
                <div key={i}>
                  <strong>{track.filename || track.title}</strong>
                  <small>
                    {[
                      track.format,
                      duration(track.duration),
                      track.bytes !== undefined ? (track.bytes / 1048576).toFixed(2) + ' MB' : '',
                      track.sampleRate ? track.sampleRate + ' Hz' : '',
                      track.bitrate ? Math.round(track.bitrate / 1000) + ' kbps' : '',
                      track.channels ? track.channels + ' ch' : '',
                      track.bitDepth ? track.bitDepth + ' bit' : ''
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  {track.modified && (
                    <small>
                      {cn('修改时间 ', 'Modified ') +
                        new Date(track.modified).toLocaleString(en ? 'en' : 'zh-CN')}
                    </small>
                  )}
                  <button className="pill" onClick={() => send({ type: 'reveal', id: track.id })}>
                    <FolderOpen size={16} aria-hidden />
                    {cn('打开所在位置', 'Show in folder')}
                  </button>
                </div>
              ))}
              {tracks.length > 100 && <p>{cn('仅预览前 100 个文件', 'Showing the first 100 files')}</p>}
            </div>
          ) : !info ? (
            <p role="status"><BusyIcon />{cn('正在读取标签…', 'Reading tags…')}</p>
          ) : !info.read ? (
            <p role="alert">{cn('无法读取所选文件的标签', 'Unable to read tags')}</p>
          ) : (
            <>
              {tab === 0 && (
                <div className="row tag-cover">
                  {cover ? (
                    <img alt={cn('封面', 'Cover')} src={cover} />
                  ) : (
                    <div>
                      {one || patch.cover === '' ? <Disc3 size={32} aria-hidden /> : cn('多首', 'Batch')}
                    </div>
                  )}
                  <input
                    ref={picker}
                    aria-label={cn('选择封面', 'Choose cover')}
                    type="file"
                    hidden
                    accept="image/png,image/jpeg"
                    onChange={(e) => {
                      image(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                  <button className="pill" onClick={() => picker.current?.click()}>
                    <ImagePlus size={16} aria-hidden />
                    {cn('更换封面', 'Choose image')}
                  </button>
                  <button
                    className="pill"
                    disabled={one && !cover}
                    onClick={() => change('cover', one && !t.cover ? undefined : '')}
                  >
                    <ImageMinus size={16} aria-hidden />
                    {cn('移除封面', 'Remove cover')}
                  </button>
                  {patch.cover !== undefined && (
                    <button className="pill" onClick={() => change('cover')}>
                      <Icon name="coverRestore" size={16} />
                      {cn('还原', 'Reset')}
                    </button>
                  )}
                </div>
              )}
              <Reveal>{error && <p role="alert">{error}</p>}</Reveal>
              <div className={'tag-grid ' + (tab === 2 ? 'long' : '')}>
                {tagFields
                  .filter(([key, , , group]) => group === tab && (one || key !== 'title'))
                  .map(([key, zh, eng]) => {
                    const value = patch[key] ?? info.values[key] ?? ''
                    const mixed = info.values[key] === undefined
                    const max = numericTags[key]
                    const props = {
                      'aria-label': key,
                      'aria-invalid': !validNumber(key, value),
                      value,
                      maxLength: tagLength(key),
                      placeholder:
                        mixed && patch[key] === undefined
                          ? cn('多种值', 'Mixed values')
                          : max
                            ? (key === 'rating' ? '0' : '1') + ' – ' + max
                            : '',
                      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                        change(key, e.target.value)
                    }
                    return (
                      <div key={key} className="tag-field">
                        <div className="row">
                          <span>
                            {cn(zh, eng)}
                            {patch[key] !== undefined ? ' •' : ''}
                          </span>
                          {patch[key] !== undefined ? (
                            <button onClick={() => change(key)}>
                              <Icon name="fieldRestore" size={15} cls="action-symbol" />
                              {cn('还原', 'Reset')}
                            </button>
                          ) : (
                            mixed && <button onClick={() => change(key, '')}><ActionEraser size={15} aria-hidden="true" className="action-symbol" />{cn('清空', 'Clear')}</button>
                          )}
                        </div>
                        {tab === 2 ? (
                          <textarea rows={key === 'lyrics' ? 7 : 3} {...props} />
                        ) : (
                          <input {...props} inputMode={max ? 'numeric' : 'text'} />
                        )}
                      </div>
                    )
                  })}
              </div>
            </>
          )}
        </div>
        <div className="end">
          <small>
            {invalid
              ? cn('请检查数字范围', 'Check numeric ranges')
              : info && info.read !== info.total
                ? cn('可读文件 ', 'Readable files ') + info.read + ' / ' + info.total
                : cn(
                    '仅写入有改动的字段，保留原文件备份。',
                    'Only edited fields are saved. Originals are backed up.'
                  )}
          </small>
          <button className="pill" onClick={close}><ActionX size={15} aria-hidden="true" className="action-symbol" />
            {cn('取消', 'Cancel')}
          </button>
          <button
            className="pill primary"
            disabled={!info?.read || invalid || !Object.keys(patch).length}
            onClick={() => {
              send({ type: 'tags', ids: tracks.map((x) => x.id), patch })
              close()
            }}
          >
            <Save size={16} aria-hidden />
            {cn('保存标签', 'Save')}
          </button>
        </div>
      </section>
    </div>
  )
}
