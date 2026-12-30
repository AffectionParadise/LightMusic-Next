import React, { createContext, useContext, useId } from 'react'
import { GROUP_CARD_CLASS } from '@/components/modal/settings/kit/Group'

const UnnamedGroup = createContext(null)

// 模组的组名已经按界面语言解析，直接显示，避免再把含冒号或点号的标题当成翻译键。
export function ParameterGroup({ title, children, className }) {
  const id = useId()
  const fallback = useContext(UnnamedGroup)
  // 个别模组也把自身的滤镜和排版命名为“画面”，与通用的不透明度和缩放分开标识。
  const heading = fallback && title === '画面' ? '画面效果' : title || fallback
  return (
    <section className={className} aria-labelledby={id}>
      <h3 id={id}>{heading}</h3>
      <div className={GROUP_CARD_CLASS}>{children}</div>
    </section>
  )
}

// 一个设置入口可以声明多组字段。重置仍归入口所有，不能放在最后一张卡里或重复到每组。
export function ParameterPanel({ title, description, custom, reset, en, children, ...entry }) {
  const main = entry['data-folium-kind'] === 'visualizer-settings'
  const scope = main ? (en ? 'Effect parameters' : '效果参数') : title
  const action = en ? (main ? 'Reset effect parameters' : 'Reset ' + title) : '重置' + scope
  return (
    <div className="lm-param-panel" {...entry} role="group" aria-label={scope}>
      {description && <p>{description}</p>}
      <UnnamedGroup.Provider value={scope}>
        {custom ? <ParameterGroup className="lm-custom-panel">{children}</ParameterGroup> : children}
      </UnnamedGroup.Provider>
      {reset && <button type="button" onClick={reset}>{action}</button>}
    </div>
  )
}
