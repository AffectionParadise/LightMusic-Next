import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { settingHelp, type SettingKey } from './settingHelp'
import { ColorButton } from '../../ui/ColorPicker'

type HelpProps = {
  pref: SettingKey
  title: string
  en: boolean
  children?: ReactNode
}

export function ColorSetting({
  pref,
  ...props
}: HelpProps & { value: string; change: (color: string) => void }) {
  return (
    <SettingExplanation
      pref={pref}
      en={props.en}
      title={props.title}
      action={<ColorButton field={pref} {...props} />}
    />
  )
}

export function SettingRow({ children, ...props }: HelpProps) {
  return (
    <SettingExplanation {...props}>
      <label>
        <span>{props.title}</span>
        {children}
      </label>
    </SettingExplanation>
  )
}

export function SettingExplanation({
  pref,
  title,
  en,
  children,
  action
}: HelpProps & { action?: ReactNode }) {
  const [expanded, toggle] = useState(false)
  const id = useId()
  const description = useRef<HTMLDivElement>(null)
  // At the bottom of a scrollable card the text can otherwise open below
  // the viewport. With reduced motion the list of animations is empty.
  useEffect(() => {
    const text = description.current
    if (!expanded || !text) return
    let active = true
    void Promise.allSettled(text.getAnimations().map((a) => a.finished)).then(() => {
      const row = text.parentElement
      if (active && row?.querySelector('.setting-info') === document.activeElement)
        row.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
    return () => {
      active = false
    }
  }, [expanded])
  const label = en
    ? (expanded ? 'Hide help for ' : 'Show help for ') + title
    : (expanded ? '收起' : '展开') + '「' + title + '」说明'
  return (
    <div className="explained-setting" data-pref={pref}>
      <div className="setting-line">
        {children ?? <span>{title}</span>}
        <button
          type="button"
          className="setting-info"
          aria-label={label}
          aria-expanded={expanded}
          aria-controls={id}
          aria-describedby={id}
          onClick={() => toggle(!expanded)}
        >
          <Info aria-hidden />
        </button>
        {action}
      </div>
      <div ref={description} id={id} className="setting-description" aria-hidden={!expanded}>
        <div>
          <p>{settingHelp(pref, en)}</p>
        </div>
      </div>
    </div>
  )
}
