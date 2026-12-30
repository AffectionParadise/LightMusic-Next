import React from 'react'
import { useTranslation } from 'react-i18next'
import { useSettingInfo } from '../renderer/src/ui/SettingInfo'
import { Reveal } from '../renderer/src/ui/Disclosure'
import { explainParameter } from './parameterHelp'
import './inspectorHelp.css'

function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (React.isValidElement(node)) return textOf(node.props.children)
  return typeof node === 'string' ? node : ''
}

// 说明与设置页共用信息按钮。独立帧的折叠沿用参数列表的位置保持和减少动效逻辑。
export function useInspectorHelp(label, note, param) {
  const { i18n } = useTranslation()
  const en = i18n.language === 'en'
  const name = textOf(label).trim()
  const { button, id, expanded } = useSettingInfo(name, en)
  if (!name) return {}
  const message = explainParameter(name, note, param, en)
  const details = (
    <div className="lm-row-help" id={id} aria-hidden={!expanded}>
      <Reveal keepTriggerVisible>
        {expanded && <div><p>{message}</p></div>}
      </Reveal>
    </div>
  )
  return { button, details }
}

// 开关和颜色标签仍可直接点击。说明按钮是同级元素，不会把点击转发给输入控件。
export function InspectorField({ label, labelId, description, param, children }) {
  const help = useInspectorHelp(label, description, param)
  const stacked = param.type === 'number' || param.type === 'select'
  return (
    <div className="st-row relative lm-field" data-field={param.key} data-kind={param.type}>
      {stacked
        ? <span className="truncate" id={labelId}>{label}</span>
        : <label className="truncate" htmlFor={labelId}>{label}</label>}
      {help.button}
      {children}
      {help.details}
    </div>
  )
}
