import { CloudOff, SearchX } from 'lucide-react'
import { sourceName } from '../../../../shared/catalogue'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { BusyIcon } from '../../ui/BusyIcon'
import type { CatalogueRequest } from './SearchTypes'
import './idFeedback.css'

export function IdFeedback({ request, en, loading, message, retry, inspect, back }: {
  request: CatalogueRequest
  en: boolean
  loading: boolean
  message: string
  retry?: () => void
  inspect?: () => void
  back: () => void
}) {
  const text = (zh: string, english: string) => en ? english : zh
  const title = loading ? text('正在加载详情', 'Loading details')
    : message ? text('暂时无法打开', 'Could not open this item')
    : text('没有可显示的内容', 'No content to show')
  return (
    <section className="lookup-id-card">
      <div className="lookup-id-status" role="status" aria-atomic="true">
        <div className="lookup-id-icon" aria-hidden="true">
          {loading ? <BusyIcon size={27} inline={false} /> : message ? <CloudOff size={27} /> : <SearchX size={27} />}
        </div>
        <h2>{title}</h2>
        <div className="lookup-id-target">{sourceName(request.source)} · <bdi dir="ltr">{request.term}</bdi></div>
        <Reveal>
          {!loading && <div className="lookup-id-reason">{message || text(
            '音源没有返回公开内容。请核对音源和编号，或稍后再试。',
            'No public content was returned. Check the source and ID or try again later.'
          )}</div>}
        </Reveal>
      </div>
      <div className="lookup-id-actions">
        <button type="button" className="pill" onClick={back}>{text('修改 ID', 'Edit ID')}</button>
        <Reveal mode="inline">
          {!loading && !message && inspect && (
            <button type="button" className="pill" onClick={inspect}>{text('其他分类', 'Other tabs')}</button>
          )}
        </Reveal>
        <Reveal mode="inline">
          {!loading && retry && (
            <button type="button" className="pill primary" onClick={(event) => {
              event.currentTarget.closest('.search-page')?.querySelector<HTMLButtonElement>('.result-back')?.focus({ preventScroll: true })
              retry()
            }}>
              <Icon name="refresh" size={16} />{text('重试', 'Retry')}
            </button>
          )}
        </Reveal>
      </div>
    </section>
  )
}
