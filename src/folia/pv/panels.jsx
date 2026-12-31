import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Search } from 'lucide-react'
import { FieldClear } from '../../renderer/src/ui/FieldClear'

const byId = id => document.getElementById(id)

function SearchTools({ field, t }) {
  const [active, show] = useState(!!field.value)
  useLayoutEffect(() => {
    const update = () => show(!!field.value)
    field.addEventListener('input', update)
    return () => field.removeEventListener('input', update)
  }, [field])
  return <>
    <Search size={15} aria-hidden />
    <FieldClear visible={active} label={t('清除筛选', 'Clear filter')} onClear={() => {
      field.value = ''
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }} />
  </>
}

function setupFilter(engine, t) {
  const field = byId('techFilter')
  const row = field.closest('.row')
  const pane = field.closest('.tabpane')
  const wrapper = document.createElement('div')
  wrapper.className = 'clear-field filter'
  field.before(wrapper)
  wrapper.append(field)
  const heading = document.createElement('h3')
  heading.textContent = t('随机范围', 'Include in randomization')
  const sets = pane.querySelector('.pick-sets')
  sets.before(row, heading)
  const count = byId('techTotal')
  count.dataset.tip = t('已勾选 / 筛选结果。各组批量操作只作用于筛选到的手法。', 'Checked / matching. Group actions only affect matches.')
  const summary = document.createElement('div')
  summary.className = 'pv-random-count'
  const candidates = document.createElement('span')
  const manual = document.createElement('button')
  manual.type = 'button'
  manual.className = 'ghost small'
  manual.ariaPressed = 'false'
  manual.textContent = t('仅看手动项', 'Manual only')
  manual.dataset.tip = t('只显示当前随机范围以外的手法。仍可手动选择。', 'Show techniques excluded from randomization. You can still select them manually.')
  manual.onclick = () => {
    engine.manualOnly = !engine.manualOnly
    manual.ariaPressed = String(engine.manualOnly)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  summary.append(candidates, manual)
  row.after(summary)
  engine.techLabel = (card, item, off) => {
    card.classList.toggle('set-off', off)
    const label = engine.linePartName(item)
    card.dataset.tip = label + (off ? t(' · 仅手动选择', ' · Manual only') : '')
    card.ariaLabel = card.dataset.tip
  }
  const empty = document.createElement('p')
  empty.className = 'pv-no-results'
  empty.setAttribute('role', 'status')
  empty.textContent = t('没有匹配的手法，试试其他关键词。', 'No matches. Try a different name.')
  empty.hidden = true
  byId('techLists').before(empty)
  engine.techCount = (enabled, total, random) => {
    count.textContent = enabled + '/' + total
    candidates.textContent = t('已勾选 ' + enabled + ' · 随机候选 ' + random, 'Checked ' + enabled + ' · Random pool ' + random)
    empty.hidden = total !== 0
    pane.querySelector('.note').hidden = !total
  }
  // 筛选中直接呈现匹配结果。保留选择和原版的手法分组、启用状态及画布复用。
  field.addEventListener('input', () => {
    const filtering = !!field.value.trim()
    heading.hidden = sets.hidden = filtering
  })
  field.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || !field.value) return
    event.preventDefault()
    field.value = ''
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  return createPortal(<SearchTools field={field} t={t} />, wrapper)
}

function styleCards() {
  const pane = document.querySelector('[data-pane=style]')
  for (const title of pane.querySelectorAll(':scope > h3')) {
    const group = document.createElement('div')
    group.className = 'pv-group'
    title.after(group)
    while (group.nextElementSibling && !group.nextElementSibling.matches('h3')) group.append(group.nextElementSibling)
  }
}

function audioCaption(engine, t) {
  const name = byId('audioName')
  name.setAttribute('role', 'status')
  engine.audioInfo = (file, duration, bpm, restored) => {
    const fileName = document.createElement('strong')
    fileName.textContent = file
    fileName.dataset.tip = file
    const info = document.createElement('span')
    info.textContent = [restored && t('当前曲目', 'Current track'), duration, bpm && '≈ ' + bpm + ' BPM'].filter(Boolean).join(' · ')
    name.replaceChildren(fileName, info)
  }
}

function output(engine, t) {
  for (const row of document.querySelectorAll('.rng-row')) {
    row.querySelector('.rngFrom').before(t('从', 'From'))
    row.querySelector('.rngTo').before(t('至', 'To'))
  }
  engine.rangeInfo = (range, duration) => {
    const times = range ? engine.fmtTime(range.t0) + ' – ' + engine.fmtTime(range.t1) : t('全曲', 'Full song')
    const seconds = (range ? range.t1 - range.t0 : duration).toFixed(1)
    for (const label of document.querySelectorAll('.rngInfo')) label.textContent = times + ' · ' + seconds + t(' 秒', ' s')
  }
  engine.codecInfo = (codec, width, height, fps) => {
    byId('codecNote').textContent = codec ? [codec.label, width + ' × ' + height, fps + ' fps'].join(' · ')
      : t('当前设备无法编码此规格。请调整画质或导出 PNG 序列。', 'Video encoding unavailable. Adjust the settings or export PNG frames.')
  }
  engine.encoding = active => {
    for (const box of document.querySelectorAll('.exp-box')) {
      box.querySelector('.exp-cancel').hidden = !active
      box.querySelector('.progress').hidden = !active
    }
    for (const id of ['btnReset', 'btnSave', 'btnAE', 'pvWav']) byId(id).disabled = active
  }
  for (const note of document.querySelectorAll('.key-note')) {
    note.textContent = t('仅输出白色文字与特效。绿幕可用色度键抠像，黑底可用滤色或亮度键叠加。预览同步显示。',
      'Renders white text and effects. Use a chroma key on green, or Screen or a luma key on black. The preview follows this setting.')
  }
  for (const note of document.querySelectorAll('.center-free small')) {
    note.textContent = t('文字和特效分布在两侧，竖屏时可改为上下排列。虚线仅在预览中显示。',
      'Place text and effects at the sides or, in portrait, above and below. Guides appear in the preview only.')
  }
  for (const id of ['outFps', 'eFps']) {
    const frameRate = byId(id).parentElement.firstChild
    if (frameRate?.nodeType === Node.TEXT_NODE) frameRate.textContent = t('帧率', 'Frame rate')
  }
}

export function preparePanels(engine, t) {
  // 保留上游 label 的整行点击与锁定按钮的独立事件。手法卡片由列表多选组件单独处理。
  for (const input of document.querySelectorAll('main label > input[type=checkbox]')) {
    const label = input.parentElement
    label.classList.add('pv-toggle')
    if (label.parentElement.classList.contains('row')) label.parentElement.classList.add('pv-switches')
  }
  for (const button of document.querySelectorAll(
    '#btnSave, #btnAE, #pvWav, #btnTap, #btnResetTimes, #btnShuffle, #btnSeed, .outbtns button, .tour-prev, .exp-cancel'
  )) button.classList.add('pill')
  styleCards()
  audioCaption(engine, t)
  output(engine, t)
  return setupFilter(engine, t)
}
