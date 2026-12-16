import { useId, useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { settingHelp, type SettingKey } from './settingHelp'

type HelpProps = {
  pref: SettingKey
  title: string
  en: boolean
  children?: ReactNode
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

export function SettingExplanation({ pref, title, en, children }: HelpProps) {
  const [expanded, toggle] = useState(false)
  const id = useId()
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
      </div>
      <div id={id} className="setting-description" aria-hidden={!expanded}>
        <div>
          <p>{settingHelp(pref, en)}</p>
        </div>
      </div>
    </div>
  )
}
