import type { ComponentPropsWithoutRef } from 'react'

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement

// Chromium 对独立数字输入也生成原生提示。给本地草稿单独分配不提交的表单，保留数字框语义、
// 数值读取和有效性，避免加入外层表单。
export const numberDraftForm = 'lm-number-drafts'

// 沿用原生约束检查，提示使用应用语言，绝不包含可能为密码或令牌的字段值。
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
  // 显式退出共享校验的表单自行处理行内错误，扩展控件可能位于表单外或画中画文档中。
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
        // 仅首个错误派发无效事件给共享提示，不显示原生气泡。
        field.checkValidity()
      }}
    />
  )
}
