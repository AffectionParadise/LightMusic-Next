import type { ComponentPropsWithoutRef } from 'react'

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement

// Keep Chromium's constraint checks, but use the app language and never
// include the field value (which may be a password or token) in a hint.
export function validationHint(field: Element) {
  if (
    !(field instanceof HTMLInputElement) &&
    !(field instanceof HTMLTextAreaElement) &&
    !(field instanceof HTMLSelectElement)
  )
    return
  const language = field.form?.dataset.validation
  if (!language || !field.willValidate || field.validity.valid) return
  const en = language === 'en'
  const v = field.validity
  if (v.badInput) return en ? 'Enter a number.' : '请输入数字。'
  if (v.valueMissing) return en ? 'Please fill out this field.' : '请填写此字段。'
  if (v.typeMismatch && field.type === 'url') return en ? 'Enter a valid URL.' : '请输入有效的网址。'
  if (field instanceof HTMLInputElement) {
    if (v.rangeUnderflow) return en ? `Enter ${field.min} or more.` : `请输入不小于 ${field.min} 的数值。`
    if (v.rangeOverflow) return en ? `Enter ${field.max} or less.` : `请输入不大于 ${field.max} 的数值。`
  }
  return en ? 'Check the format of this field.' : '请检查此字段的格式。'
}

type Props = Omit<ComponentPropsWithoutRef<'form'>, 'noValidate'> & { en: boolean }

export function ValidatedForm({ en, onSubmit, ...props }: Props) {
  return (
    <form
      {...props}
      noValidate
      data-validation={en ? 'en' : 'zh'}
      onSubmit={(event) => {
        const field = event.currentTarget.querySelector<Field>('input:invalid, textarea:invalid, select:invalid')
        if (!field) return onSubmit?.(event)
        event.preventDefault()
        field.focus()
        // Dispatch invalid for Hints on the first error only, without a native bubble.
        field.checkValidity()
      }}
    />
  )
}
