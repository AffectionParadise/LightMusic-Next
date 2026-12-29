import { createIcon } from './createIcon'
import { clearFilters, clearInput } from './icons/interfaceIcons'

const Icon = createIcon({ clearInput, clearFilters })

// 保留占位，避免首次输入时宽度和光标跳动。按下时允许按钮接管焦点，
// 让不派发组字事件的 Windows 输入法收起候选，点击完成时再把焦点还给输入框。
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
      onClick={(e) => {
        e.currentTarget.parentElement?.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true })
        onClear()
      }}
    >
      <Icon name={icon} size={size} />
    </button>
  )
}
