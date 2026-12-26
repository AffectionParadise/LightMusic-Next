import type { ComponentPropsWithoutRef } from 'react'

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement

// Chromium also generates validation tooltips for standalone number inputs.
// Give local drafts a non-submitting form owner, retaining native spinbutton
// semantics, valueAsNumber and validity without joining a surrounding form.
export const numberDraftForm = 'lm-number-drafts'

// Keep Chromium's constraint checks, but use the app language and never
// include the field value (which may be a password or token) in a hint.
export function validationHint(field: Element) {
  const view = field.ownerDocument.defaultView
  if (!view) return
  const { HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement } = view
  if (
    !(field instanceof HTMLInputElement) &&
    !(field instanceof HTMLTextAreaElement) &&
    !(field instanceof HTMLSelectElement)
  )
    return
  if (!field.willValidate || field.validity.valid) return
  const form = field.form
  // Leave inline validation to forms that explicitly opted out. Controls
  // supplied by extensions can live outside our form or in a PiP document.
  if (form?.noValidate && form.id !== numberDraftForm && !form.dataset.validation) return
  const language = form?.dataset.validation || field.closest<HTMLElement>('[lang]')?.lang
  const en = language?.startsWith('en')
  const v = field.validity
  if (v.badInput) return en ? 'Enter a number.' : '请输入数字。'
  if (v.valueMissing) return en ? 'Please fill out this field.' : '请填写此字段。'
  if (v.typeMismatch && field.type === 'email') return en ? 'Enter a valid email address.' : '请输入有效的邮箱地址。'
  if (v.typeMismatch && field.type === 'url') return en ? 'Enter a valid URL.' : '请输入有效的网址。'
  if (field instanceof HTMLInputElement) {
    if (v.rangeUnderflow) return en ? `Enter ${field.min} or more.` : `请输入不小于 ${field.min} 的数值。`
    if (v.rangeOverflow) return en ? `Enter ${field.max} or less.` : `请输入不大于 ${field.max} 的数值。`
    if (v.stepMismatch) {
      const step = field.step || '1'
      const start = field.min || '0'
      return en ? `Use steps of ${step} starting at ${start}.` : `请从 ${start} 起按 ${step} 的步长输入。`
    }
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
