import { createIcon } from './createIcon'
import { clearFilters, clearInput } from './icons/interfaceIcons'

const Icon = createIcon({ clearInput, clearFilters })

// 保留占位，避免首次输入时宽度和光标跳动，键盘激活后也将焦点还给相邻输入框。
export function FieldClear({
  visible,
  label,
  onClear,
  size = 15,
  icon = 'clearInput'
}: {
  visible: boolean
  label: string
  onClear: () => void
  size?: number
  icon?: 'clearInput' | 'clearFilters'
}) {
  return (
    <button
      type="button"
      className="field-clear"
      aria-label={label}
      data-tip={label}
      disabled={!visible}
      aria-hidden={!visible}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.currentTarget.parentElement?.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true })
        onClear()
      }}
    >
      <Icon name={icon} size={size} />
    </button>
  )
}
