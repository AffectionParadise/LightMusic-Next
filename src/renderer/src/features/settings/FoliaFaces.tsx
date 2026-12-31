import { useEffect, useId, useState } from 'react'
import { compositionKey } from '../../../../shared/keys'
import { validFoliaFonts, type FoliaFonts } from '../../../../shared/foliaFonts'
import { SegmentSetting } from '../../ui/Controls'
import { ClearField, Slider } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'

type Props = { fonts: FoliaFonts; en: boolean; save: (fonts: FoliaFonts) => void }

function FaceList({ fonts, sub, en, save }: Props & { sub: boolean }) {
  const first = sub ? 'subtitleFontFamily' : 'lyricsCustomFontFamily'
  const fallbacks = sub ? 'subtitleFontFallbackFamilies' : 'lyricsFontFallbackFamilies'
  const initial = [fonts[first], ...fonts[fallbacks] ?? []].filter(Boolean).join(', ')
  const [value, change] = useState(initial)
  const problem = useId()
  useEffect(() => change(initial), [initial])
  const [family, ...other] = value.split(/[,，]/).map(v=>v.trim()).filter(Boolean)
  const next = {...fonts}
  if (family) next[first] = family
  else delete next[first]
  if (other.length) next[fallbacks] = other
  else delete next[fallbacks]
  const valid = validFoliaFonts(next) && !other.includes(family)
  const title = sub ? (en ? 'Subtitle faces' : '副轨字体') : (en ? 'Lyric faces' : '主词字体')
  return <div className="folia-faces">
    <span>{title}</span>
    <ClearField aria-label={title} clearLabel={en ? 'Clear names' : '清空名称'} value={value}
      maxLength={736} change={change} aria-invalid={!valid}
      aria-describedby={valid ? undefined : problem}
      placeholder={en ? 'Font, fallback' : '首选字体，备用字体'}
      onKeyDownCapture={e=>{
        if (e.key !== 'Escape' || compositionKey(e.nativeEvent) || value === initial) return
        e.preventDefault()
        e.stopPropagation()
        change(initial)
      }}
      onKeyDown={e=>{
        if (compositionKey(e.nativeEvent)) return
        if(e.key==='Enter') {
          e.preventDefault()
          if(valid && value !== initial) save(next)
        }
      }} />
    <button className="pill" type="button" disabled={value===initial || !valid}
      onClick={()=>save(next)}>{en ? 'Apply names' : '应用名称'}</button>
    <Reveal>{!valid && <small role="alert" id={problem}>{en ?
      'Use up to nine distinct names of up to 80 characters each. Remove paths, URLs or punctuation.' :
      '最多填写九个不同的字体名称，每个不超过 80 个字符。请移除路径、网址和特殊符号。'}</small>}</Reveal>
  </div>
}

export function FoliaFaces({fonts, en, save}: Props) {
  const t = (zh:string,english:string) => en ? english : zh
  const [revision, reset] = useState(0)
  const inherits = fonts.subtitleFontInheritsLyrics !== false
  const face = (sub:boolean) => {
    const style = sub ? 'subtitleFontStyle' : 'lyricsFontStyle'
    const weight = sub ? 'subtitleFontWeight' : 'lyricsFontWeight'
    const label = sub ? t('副轨字重','Subtitle weight') : t('主词字重','Lyric weight')
    const set = (key: keyof FoliaFonts, value?: string|number) => {
      const next = {...fonts}
      if (!value) delete next[key]
      else Object.assign(next,{[key]:value})
      save(next)
    }
    return <>
      <SegmentSetting title={sub ? t('副轨字形','Subtitle style') : t('主词字形','Lyric style')}
        options={[['auto',t('默认','Default')],['sans',t('无衬线','Sans')],['serif',t('衬线','Serif')],['mono',t('等宽','Mono')]]}
        value={fonts[style] ?? 'auto'} change={value=>set(style,value==='auto' ? undefined : value)} />
      <FaceList key={revision} sub={sub} fonts={fonts} en={en} save={save}/>
      <div className="folia-weight">
        <Slider label={label} min={100} max={900} step={10} value={fonts[weight] ?? 500} change={v=>set(weight,v)}/>
        <button className="pill" type="button" disabled={fonts[weight] === undefined} onClick={() => set(weight)}
          aria-label={sub ? t('还原副轨字重', 'Reset subtitle weight') : t('还原主词字重', 'Reset lyric weight')}>
          {fonts[weight] === undefined ? t('自动', 'Auto') : t('还原', 'Reset')}
        </button>
      </div>
    </>
  }
  return <>
    <p>{t('按优先顺序填写本机字体，用逗号分隔。回车应用，Esc 撤销编辑。舞台、OBS 与视觉同步只传递名称。部分样式会指定字形。',
        'List installed fonts in order, separated by commas. Enter applies names and Esc discards edits. The stage, OBS and sync share names only. Some styles specify their own faces.')}</p>
      {face(false)}
      <label><span>{t('副轨跟随主词字体','Use lyric fonts for subtitles')}</span>
        <input type="checkbox" checked={inherits} onChange={()=>save({...fonts,subtitleFontInheritsLyrics:!inherits})}/>
      </label>
      <Reveal>{!inherits && <div>{face(true)}</div>}</Reveal>
      <button className="pill" type="button" onClick={() => { reset(n => n + 1); save({}) }}>{t('还原舞台字体','Reset stage fonts')}</button>
  </>
}
