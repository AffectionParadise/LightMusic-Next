import { BusyIcon } from '../../ui/BusyIcon'
import { ClearField, ClearTextArea } from '../../ui/Inputs'
import type { DisplayFields } from '../../../../shared/tags'
import { tileCover } from '../../../../shared/picture'
import { Reveal } from '../../ui/Disclosure'
import { SlidingMark } from '../../ui/SlidingMark'
import { Eraser as ActionEraser } from 'lucide-react'
import { ImagePlus, ImageMinus, Disc3, MicVocal, Hash } from 'lucide-react'
import { useEffect, useRef, useState, type CompositionEvent } from 'react'
import { duration, type TagPatch, type Track } from '../../../../shared/model'
import { tagFields, maxArt, numericTags, tagLength, validNumber, type TagDetails } from '../../../../shared/tags'
import { api } from '../../audio/audio'
import type { Send } from '../../lib/appContract'
import { MenuButton, useDialogFocus } from '../../ui/Popups'
import { Icon } from '../../ui/Controls'
import './tags.css'

function revealRangeIssue(message: HTMLElement | null) {
  const field = message?.closest('.tag-field')
  if (!field?.contains(document.activeElement)) return
  // 清空键按下时输入法可能先提交拼音。此时滚动错误提示会把按钮移出鼠标松开的位置。
  if (field.querySelector('.field-clear:is(:hover, :active)')) {
    requestAnimationFrame(() => {
      if (message?.isConnected && field.querySelector('input:focus')) field.scrollIntoView({ block: 'nearest' })
    })
  } else field.scrollIntoView({ block: 'nearest' })
}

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
  // 多种值显示为空白，但写入空串意味着批量删除。组字草稿不能提前进入待保存的修改。
  const [draft, setDraft] = useState<{ key: keyof TagPatch; text: string }>()
  const [tab, setTab] = useState(0)
  const [info, loaded] = useState<TagDetails>()
  const [error, report] = useState('')
  const [saving,setSaving]=useState(false)
  const dialog = useDialogFocus<HTMLElement>('tags')
  const picker = useRef<HTMLInputElement>(null)
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const t = tracks[0]
  const one = tracks.length === 1
  const display=tab===4
  const canDisplay=one&&!t.video&&!t.source&&!t.missing&&t.modified!==undefined
  const [fields,edit]=useState<DisplayFields>(()=>({
    title:t.displayFields?.title,artist:t.displayFields?.artist,album:t.displayFields?.album
  }))
  const dirty=fields.cover!==undefined||(['title','artist','album'] as const).some(
    key=>(fields[key]??'').trim()!==(t.displayFields?.[key]??''))
  const blocked=display?!!Object.keys(patch).length:tab!==3&&dirty
  const fileCover=t.displayBase?t.displayBase.cover:t.cover
  const cover=display?fields.cover===''?fileCover:fields.cover??t.cover:patch.cover??(one?fileCover:'')
  const invalid = tagFields.find(([key]) => !validNumber(key, patch[key] || ''))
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
  function restore(field: keyof TagPatch) {
    // 重置按钮下帧可能消失，先回到输入框，让 Esc 和键盘导航留在编辑器内。
    const target = field === 'cover' ? '.tag-cover button' : '#tag-input-' + field
    dialog.current?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true })
    change(field)
  }
  function parseName(mode: 'artist' | 'album' | 'number') {
    const name = (t.filename || '').replace(/\.[^.]+$/, '')
    const parts = mode === 'number'
      ? name.match(/^(\d{1,4})[.、 _-]+(.+)$/)?.slice(1)
      : name.split(/\s+-\s+/)
    if (!parts || parts.length !== (mode === 'album' ? 3 : 2) || parts.some((v) => !v.trim())) {
      return report(cn('文件名不符合所选格式', 'The file name does not match this pattern'))
    }
    report('')
    if (mode === 'number') change('track', String(Number(parts[0])))
    else change('artist', parts[0].trim())
    if (mode === 'album') change('album', parts[1].trim())
    change('title', parts.at(-1)!.trim())
  }
  async function saveDisplay() {
    if(saving)return
    setSaving(true)
    const message=await api.send({type:'localDisplay',id:t.id,revision:t.displayRevision,
      modified:t.modified!,fields}).catch(()=>cn('保存失败，请重试。','Unable to save. Try again.'))
    if(!message)return close()
    setSaving(false)
    report(message)
    requestAnimationFrame(()=>dialog.current?.querySelector('[role=alert]')?.scrollIntoView({block:'nearest'}))
  }
  function image(file?: File) {
    if (!file) return
    const warning = cn('请选择 5 MB 以内的 JPG 或 PNG 图片', 'Choose a JPG or PNG up to 5 MB')
    if (file.size > maxArt || !['image/png', 'image/jpeg'].includes(file.type)) return report(warning)
    const reader = new FileReader()
    reader.onload = () => {
      report('')
      if(display)edit(old=>({...old,cover:String(reader.result)}))
      else change('cover', String(reader.result))
    }
    reader.onerror = () => report(warning)
    reader.readAsDataURL(file)
  }
  return (
    <div
      className="backdrop"
      onClick={(e) => {
        if (!saving && e.currentTarget === e.target) close()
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
          if (
            !saving && e.key === 'Escape' &&
            !e.defaultPrevented &&
            !e.nativeEvent.isComposing &&
            !e.currentTarget.querySelector('select:open')
          ) {
            e.stopPropagation()
            close()
          }
        }}
      >
        <div className="row">
          <h2 id="tag-title">{cn('编辑文件标签', 'Edit file tags')}</h2>
          <span className="tag-subject" data-tip={one ? t.filename : undefined}>
            {one ? t.title : cn('已选 ', 'Selected ') + tracks.length}
          </span>
        </div>
        <div
          className="page-tabs tag-tabs"
          inert={saving}
          role="tablist"
          aria-labelledby="tag-title"
          onKeyDown={(e) => {
            const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')]
            const offset = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
            if (!offset && e.key !== 'Home' && e.key !== 'End') return
            e.preventDefault()
            const index = offset
              ? (tab + offset + tabs.length) % tabs.length
              : e.key === 'Home'
                ? 0
                : tabs.length - 1
            setTab(index)
            tabs[index].focus()
          }}
        >
          <SlidingMark />
          {[
            cn('基本信息', 'Basic'),
            cn('详细信息', 'Details'),
            cn('歌词与注释', 'Lyrics & notes'),
            cn('文件信息', 'Files'),
            ...(canDisplay?[cn('曲库显示','Library display')]:[])
          ].map((name, i) => (
            <button
              key={name}
              role="tab"
              aria-selected={i === tab}
              tabIndex={i === tab ? 0 : -1}
              id={'tag-tab-' + i}
              aria-controls="tag-panel"
              onClick={() => setTab(i)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="body" role="tabpanel" inert={saving} id="tag-panel" aria-labelledby={'tag-tab-' + tab} key={tab}>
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
                    <Icon name="locateFile" size={16} />
                    {cn('打开所在位置', 'Show in folder')}
                  </button>
                </div>
              ))}
              {tracks.length > 100 && <p>{cn('仅预览前 100 个文件', 'Showing the first 100 files')}</p>}
            </div>
          ) : blocked ? (
            <p role="status">{display?cn('请先保存或还原文件标签的修改。','Save or reset the file tag edits first.'):
              cn('请先保存或还原曲库显示的修改。','Save or reset the library display edits first.')}</p>
          ) : !info && !display ? (
            <p role="status"><BusyIcon />{cn('正在读取标签…', 'Reading tags…')}</p>
          ) : !info?.read && !display ? (
            <p role="alert">{cn('无法读取所选文件的标签', 'Unable to read tags')}</p>
          ) : (
            <>
              {display&&<p className="tag-display-tip">{cn('只影响本机曲库，不修改音频文件。留空时优先显示文件标签，再使用在线补全或文件名。',
                'Only this library changes. Leave a field blank to use file tags, then matched details or the filename.')}</p>}
              {(tab === 0||display) && (
                <div className="row tag-cover">
                  {cover ? (
                    <img alt={cn('封面', 'Cover')} src={tileCover(cover)} />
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
                    disabled={display?!fields.cover&&!t.displayFields?.cover||fields.cover==='':one && !cover}
                    onClick={() => display?edit(old=>({...old,cover:t.displayFields?.cover?'':undefined})):
                      change('cover', one && !fileCover ? undefined : '')}
                  >
                    <ImageMinus size={16} aria-hidden />
                    {display?cn('清除指定封面','Clear override'):cn('移除封面', 'Remove cover')}
                  </button>
                  {(display?fields.cover:patch.cover) !== undefined && (
                    <button className="pill" onClick={() => display?edit(old=>({...old,cover:undefined})):restore('cover')}>
                      <Icon name="coverRestore" size={16} />
                      {cn('还原', 'Reset')}
                    </button>
                  )}
                </div>
              )}
              {one && tab === 0 && t.filename && (
                <div className="tag-pattern">
                  <MenuButton
                    title={cn('从文件名提取标签', 'Parse file name')}
                    menuClass="library-actions"
                    align="start"
                    content={
                      <>
                        <button role="menuitem" onClick={() => parseName('artist')}>
                          <MicVocal aria-hidden="true" />
                          <span>{cn('歌手 - 歌名', 'Artist - Title')}</span>
                        </button>
                        <button role="menuitem" onClick={() => parseName('album')}>
                          <Disc3 aria-hidden="true" />
                          <span>{cn('歌手 - 专辑 - 歌名', 'Artist - Album - Title')}</span>
                        </button>
                        <button role="menuitem" onClick={() => parseName('number')}>
                          <Hash aria-hidden="true" />
                          <span>{cn('音轨号. 歌名', 'Number. Title')}</span>
                        </button>
                      </>
                    }
                  >
                    <Icon name="parseTags" size={16} />
                    {cn('从文件名提取标签', 'Parse file name')}
                    <Icon name="down" size={14} />
                  </MenuButton>
                  <small>{cn('先预览，再确认写入', 'Review before writing')}</small>
                </div>
              )}
              <Reveal>{error && <p role="alert">{error}</p>}</Reveal>
              {display&&<div className="tag-grid long tag-display">
                {(['title','artist','album'] as const).map((key,i)=>{
                  const name=cn(tagFields[i][1],tagFields[i][2])
                  const base=(t.displayBase??t)[key]
                  const source=t.matchedFields?.includes(key)&&!(key==='title'?t.tagTitle:info?.values[key])
                    ?cn('在线补全','Matched'):key==='title'&&!t.tagTitle?cn('文件名','Filename'):cn('文件','File')
                  return <div className="tag-field" key={key}>
                    <label htmlFor={'display-'+key}>{name}</label>
                    <ClearField id={'display-'+key} maxLength={512} value={fields[key]??''}
                      clearLabel={cn('清除指定','Clear ')+name} placeholder={base}
                      change={v=>edit(old=>({...old,[key]:v}))}/>
                    <small>{base?source+' · '+base:cn('尚无其他信息','No fallback value')}</small>
                  </div>
                })}
              </div>}
              <div className={'tag-grid ' + (tab === 2 ? 'long' : '')}>
                {tagFields
                  .filter(([key, , , group]) => group === tab && (one || key !== 'title'))
                  .map(([key, zh, eng]) => {
                    const value = patch[key] ?? info?.values[key] ?? ''
                    const mixed = info?.values[key] === undefined
                    const max = numericTags[key]
                    const props = {
                      id: 'tag-input-' + key,
                      'aria-invalid': !validNumber(key, value),
                      'aria-describedby': max && !validNumber(key, value) ? 'tag-range-' + key : undefined,
                      value: draft?.key === key ? draft.text : value,
                      maxLength: tagLength(key),
                      placeholder:
                        mixed && patch[key] === undefined
                          ? cn('多种值', 'Mixed values')
                          : max
                            ? (key === 'rating' ? '0' : '1') + ' – ' + max
                            : '',
                      clearLabel: cn('清空' + zh, 'Clear ' + eng),
                      onCompositionStart: () => setDraft({ key, text: value }),
                      onCompositionEnd: (e: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                        setDraft(undefined)
                        if (e.data && e.currentTarget.value !== value) change(key, e.currentTarget.value)
                      },
                      change: (text: string) => {
                        if (draft?.key === key) setDraft({ key, text })
                        else change(key, text)
                      }
                    }
                    return (
                      <div key={key} className="tag-field">
                        <div className="row">
                          <label htmlFor={'tag-input-' + key}>
                            {cn(zh, eng)}
                            {patch[key] !== undefined && <span aria-hidden="true"> •</span>}
                          </label>
                          {patch[key] !== undefined ? (
                            <button onClick={() => restore(key)}>
                              <Icon name="fieldRestore" size={15} cls="action-symbol" />
                              {cn('还原', 'Reset')}
                            </button>
                          ) : (
                            mixed && (
                              <button onClick={() => change(key, '')}>
                                <ActionEraser size={15} aria-hidden="true" className="action-symbol" />
                                {cn('清空', 'Clear')}
                              </button>
                            )
                          )}
                        </div>
                        {tab === 2 ? (
                          <ClearTextArea rows={key === 'lyrics' ? 7 : 3} {...props} />
                        ) : (
                          <ClearField {...props} inputMode={max ? 'numeric' : 'text'} />
                        )}
                        {max && !validNumber(key, value) && (
                          <small ref={revealRangeIssue} role="alert" id={'tag-range-' + key}>
                            {cn('请输入范围内的整数', 'Enter a whole number in range')} ·{' '}
                            {key === 'rating' ? 0 : 1} – {max}
                          </small>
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
            {display ? cn('仅保存到曲库','Library only') : invalid ? (
              <button
                className="tag-issue-link"
                onClick={() => {
                  setTab(invalid[3])
                  requestAnimationFrame(() => {
                    const field = dialog.current?.querySelector<HTMLInputElement>(
                      '#tag-input-' + invalid[0]
                    )
                    field?.focus({ preventScroll: true })
                    field?.closest('.tag-field')?.scrollIntoView({ block: 'nearest' })
                  })
                }}
              >
                <Icon name="tagCheck" size={15} />
                {cn('检查', 'Check ')}
                {cn(invalid[1], invalid[2])}
              </button>
            ) : info && info.read !== info.total ? (
              cn('可读文件 ', 'Readable files ') + info.read + ' / ' + info.total
            ) : (
              cn(
                '仅写入有改动的字段，保留原文件备份。',
                'Only edited fields are saved. Originals are backed up.'
              )
            )}
          </small>
          <button className="pill" disabled={saving} onClick={close}>
            <Icon name="cancelEdit" size={15} cls="action-symbol" />
            {cn('取消', 'Cancel')}
          </button>
          <button
            className="pill primary"
            disabled={saving || blocked || (display?!dirty:!info?.read || !!invalid || !Object.keys(patch).length)}
            onClick={() => {
              if(display)return void saveDisplay()
              send({ type: 'tags', ids: tracks.map((x) => x.id), patch })
              close()
            }}
          >
            <Icon name="tagSave" size={16} />
            {display?cn('保存显示','Save display'):cn('保存标签', 'Save')}
          </button>
        </div>
      </section>
    </div>
  )
}
