import React, { createContext, useContext, useEffect, useId, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useRowAria } from '@/components/modal/settings/kit/Row'
import { Segments } from '../renderer/src/ui/Segments'
import { useRangeField } from '../renderer/src/ui/RangeField'

export function InspectorRange({ aria, ...props }) {
  return useRangeField({
    ...props,
    labelledBy: aria?.['aria-labelledby'],
    describedBy: aria?.['aria-describedby']
  }).field
}

// 完整选色框超出内嵌区域，只通过面板专用端口传递字段说明和校验后的颜色。
export const ColorChannel = createContext(null)
export function ColorField({ value, label, swatches, onChange, fieldId }) {
  const port = useContext(ColorChannel)
  const id = useId()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const receive = ({ data }) => {
      if (data?.colorField !== id) return
      setOpen(false)
      if (data.color) onChange(data.color)
    }
    port.addEventListener('message', receive)
    return () => port.removeEventListener('message', receive)
  }, [id, open, onChange, port])
  const hex = value.slice(0, 7).toUpperCase()
  return (
    <button type="button" id={fieldId} className="color-trigger" aria-label={label + ' ' + hex}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => {
        setOpen(true)
        port.postMessage({ pickColor: { id, value: hex, label, swatches } })
      }}>
      <span style={{ backgroundColor: hex }} />{hex}<ChevronRight aria-hidden />
    </button>
  )
}

export function Toggle({ checked, onChange, disabled, labelledBy, label, fieldId }) {
  const aria = useRowAria()
  return (
    <input type="checkbox" id={fieldId} role="switch" checked={checked} disabled={disabled}
      aria-label={label} aria-labelledby={labelledBy ?? aria['aria-labelledby']}
      aria-describedby={aria['aria-describedby']} onChange={(e) => onChange(e.target.checked)} />
  )
}

export function Segmented({ options, value, onChange, disabled, fill }) {
  const aria = useRowAria()
  return (
    <Segments label="" labelledBy={aria['aria-labelledby']} describedBy={aria['aria-describedby']}
      className={fill ? 'fill' : undefined}
      items={options.map((o) => o.label)} keys={options.map((o) => o.value)}
      icons={options.map((o) => o.icon)} disabled={options.map((o) => disabled || o.disabled)}
      value={options.findIndex((o) => o.value === value)}
      change={(i) => { if (value !== options[i].value) onChange(options[i].value) }} />
  )
}

export function CustomSelect({ value, options, onChange, onOpen, disabled, ariaLabel, ariaLabelledBy }) {
  return (
    <select aria-label={ariaLabel} aria-labelledby={ariaLabelledBy} disabled={disabled} value={value}
      onPointerDown={() => onOpen?.()}
      onKeyDown={(e) => {
        if (!e.repeat && [' ', 'Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) onOpen?.()
      }}
      onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option value={o.value} key={o.value} disabled={o.disabled}>{o.label}</option>)}
    </select>
  )
}
