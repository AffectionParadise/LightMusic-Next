import { ChevronRight } from 'lucide-react'
import { Icon, type IconName } from './Controls'

type Props = {
  icon?: IconName
  label: string
  detail?: string
  compact?: boolean
  className?: string
  onClick: () => void
}

/** 应用内跳转共用一个焦点，说明与标题一起换行，箭头始终留在行尾。 */
export function NavigationRow({ icon, label, detail, compact, className, onClick }: Props) {
  return (
    <button
      type="button"
      className={className ? 'link navigation-row ' + className : 'link navigation-row'}
      data-compact={compact || undefined}
      onClick={onClick}
    >
      {icon && <Icon name={icon} size={18} />}
      <span>
        {label}
        {detail && <small>{detail}</small>}
      </span>
      <ChevronRight size={16} aria-hidden />
    </button>
  )
}
