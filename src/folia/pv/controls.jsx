import { cloneElement, useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { LockKeyhole, LockKeyholeOpen } from 'lucide-react'
import { ExactValue } from '../../renderer/src/ui/ExactValue'
import { useRangeField } from '../../renderer/src/ui/RangeField'
import { ListCheckbox } from '../../renderer/src/ui/ListCheckbox'
import { rangeStyle } from '../../renderer/src/ui/rangeStyle'
import { useInputModality } from '../../renderer/src/lib/Interactions'

export function WorkspaceInput() {
  useInputModality()
  return null
}

function EffectRange({ name, label, value, reset, locked, change, lock, t }) {
  const id = 'fx_' + name
  const { field, displayed } = useRangeField({
    value, label, resetValue: reset, min: 0, max: 1, step: .01, change,
    format: n => Math.round(n * 100) + '%'
  })
  const LockIcon = locked ? LockKeyhole : LockKeyholeOpen
  const help = locked ? t('取消锁定，允许随机编排修改', 'Unlock for randomization')
    : t('锁定，随机编排时保留此值', 'Keep this value when randomizing')
  return <div className="slider">
    <label htmlFor={id}>{label}</label>
    {cloneElement(field, { id, 'data-tip': t('双击恢复默认值', 'Double-click to reset') })}
    <ExactValue value={Math.round(displayed * 100)} min={0} max={100} label={label}
      unit="%" change={percent => change(percent / 100)} />
    <button type="button" className="icon ghost lk pro-only" data-lk={name} aria-pressed={locked}
      aria-label={label + ' · ' + help} data-tip={help} onClick={lock}><LockIcon size={15} aria-hidden /></button>
  </div>
}

function effectSliders(engine, t) {
  const root = createRoot(document.getElementById('fxSliders'))
  const defaults = engine.defaultProject().fx
  let last
  let generation = 0
  engine.renderSliders = (effects, locked, toggle, update) => {
    const project = engine.ui.project
    if (last !== project) {
      generation++
      last = project
    }
    function render() {
      root.render(effects.map(([key, title]) => <EffectRange key={generation + key} t={t} name={key}
        label={engine.uiLabel(title)} value={project.fx[key] ?? .5} reset={defaults[key] ?? .5}
        locked={!!locked(key)} lock={() => toggle(key)} change={value => {
          // 换工程后不要提交旧滑块的拖动尾帧。
          if (project !== engine.ui.project) return
          update(key, value)
          render()
        }} />))
    }
    render()
  }
}

function TechniqueCheck({ card, title, initial, change }) {
  const [checked, show] = useState(initial)
  return <ListCheckbox checked={checked} title={title} toggle={next => {
    if (!card.isConnected) return
    change(next)
    show(next)
  }} />
}

function techniqueChecks(engine) {
  // 手法卡片随分组展开按需创建。一个根节点合并本轮新增的所有复选框，保留原画布和点击标签。
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const slots = []
  let queued = false
  function render() {
    if (queued) return
    queued = true
    queueMicrotask(() => {
      queued = false
      root.render(slots.slice())
    })
  }
  let id = 0
  engine.resetChecks = () => {
    slots.length = 0
    render()
  }
  engine.techCheck = (card, title, checked, change) => {
    const slot = card.querySelector('.pv-check-slot')
    slots.push(createPortal(<TechniqueCheck card={card} title={title} initial={checked} change={change} />,
      slot, String(++id)))
    render()
  }
}

function transport(engine, t) {
  // 视频进度和音量必须保留原节点的连续时钟与音频事件，只同步表单绘制所用的数值。
  const scrub = document.getElementById('scrub')
  const volume = document.getElementById('vol')
  for (const field of [scrub, volume]) {
    field.parentElement.dataset.playbackRange = ''
    field.addEventListener('input', () => engine.rangeValue(field, field.valueAsNumber))
  }
  engine.rangeValue = (field, value) => {
    if (field.valueAsNumber !== value) field.value = value
    const n = field.valueAsNumber
    const fraction = (n - Number(field.min)) / (Number(field.max) - Number(field.min))
    for (const [key, val] of Object.entries(rangeStyle(fraction))) {
      if (field.style.getPropertyValue(key) !== String(val)) field.style.setProperty(key, val)
    }
    const text = field === volume ? n + '%' : engine.fmtTime(engine.ui.t)
    if (field.ariaValueText !== text) field.ariaValueText = text
    if (field === volume) field.dataset.tip = t('预览音量 ', 'Preview volume ') + text
  }
  window.addEventListener('resize', () => {
    for (const field of [scrub, volume]) engine.rangeValue(field, field.valueAsNumber)
  })
}

export function prepareControls(engine, t) {
  effectSliders(engine, t)
  techniqueChecks(engine)
  transport(engine, t)
}
