import { useState, type ReactNode } from 'react'
import { Reveal } from '../../ui/Disclosure'
import './foliaExchange.css'

type Props = { en: boolean; prompt: string; draft: string; notify: (message: string) => void; children?: ReactNode }

export function FoliaExchangeRow({ label, description, children }: {
  label: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="folia-exchange-row" role="group" aria-label={label}>
      <div className="folia-exchange-copy">
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </div>
      <div className="folia-exchange-actions">{children}</div>
    </div>
  )
}

export function FoliaExchange({ en, prompt, draft, notify, children }: Props) {
  const [preview, show] = useState<'prompt' | 'draft'>()
  const content = preview === 'draft' ? draft : prompt
  const cn = (zh: string, english: string) => en ? english : zh
  async function copy() {
    try {
      await navigator.clipboard.writeText(content)
      notify(cn('已复制预览内容。', 'Preview copied.'))
    } catch {
      notify(cn('无法访问剪贴板，请在预览中手动复制。', 'Select and copy the preview manually.'))
    }
  }
  return <div className="folia-exchange-panel">
    <FoliaExchangeRow label={cn('预览与复制', 'Preview and copy')}>
      {(['prompt', 'draft'] as const).map(kind => (
        <button key={kind} type="button" className="pill" aria-expanded={preview === kind}
          onClick={() => show(preview === kind ? undefined : kind)}>
          {kind === 'prompt' ? cn('预览提示词', 'Preview prompt') : cn('预览草稿 JSON', 'Preview draft JSON')}
        </button>
      ))}
    </FoliaExchangeRow>
    <Reveal>{preview && <div className="folia-exchange-preview">
      <textarea readOnly rows={4} aria-label={cn('复制内容预览', 'Clipboard preview')} value={content} />
      <div className="folia-exchange-actions">
        <small>{cn('内容可能包含歌词，复制前请确认范围。', 'May contain lyrics. Review before copying.')}</small>
        <button type="button" className="pill" onClick={() => void copy()}>{cn('复制内容', 'Copy preview')}</button>
      </div>
    </div>}</Reveal>
    {children}
  </div>
}
