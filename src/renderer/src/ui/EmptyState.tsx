import type { LucideIcon } from 'lucide-react'
import { Inbox } from 'lucide-react'
import type { ReactNode } from 'react'

export function EmptyState({
  icon: Symbol = Inbox,
  title,
  description,
  action,
  compact = false,
  className = ''
}: {
  icon?: LucideIcon
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  compact?: boolean
  className?: string
}) {
  return (
    <section className={'empty-state' + (compact ? ' compact' : '') + (className ? ' ' + className : '')} role="status">
      <div className="empty-state-card">
        <div className="empty-state-icon" aria-hidden="true">
          <Symbol size={30} strokeWidth={1.55} />
        </div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
        {action && <div className="empty-state-actions">{action}</div>}
      </div>
    </section>
  )
}
