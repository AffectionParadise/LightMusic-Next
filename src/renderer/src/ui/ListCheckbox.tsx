import { Check, Minus } from 'lucide-react'

type Props = {
  title?: string
  className?: string
  checked: boolean
  mixed?: boolean
  disabled?: boolean
  toggle: (next: boolean, shift: boolean) => void
}

/** Keep the native checkbox as the entire hit target, including inside a text label. */
export function ListCheckbox({ title, className, checked, mixed = false, disabled, toggle }: Props) {
  const Mark = mixed ? Minus : Check
  return (
    <span className={className ? 'list-check ' + className : 'list-check'} data-tip={title}>
      <input
        type="checkbox"
        data-multi=""
        aria-label={title}
        checked={checked}
        disabled={disabled}
        ref={(input) => {
          if (input) input.indeterminate = mixed
        }}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onChange={(e) => toggle(e.currentTarget.checked, (e.nativeEvent as MouseEvent).shiftKey)}
      />
      <span aria-hidden="true">{(checked || mixed) && <Mark size={14} strokeWidth={3} />}</span>
    </span>
  )
}
