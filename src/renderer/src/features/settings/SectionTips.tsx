import { useState } from 'react'
import { Reveal } from '../../ui/Disclosure'
const tips: Record<string, string[]> = {
  lyrics: [
    '先选歌词来源，再用当前句校准偏移。过滤仅隐藏阅读内容，原文件保持不变。',
    'Choose a lyric source, then calibrate the offset against the current line. Filters leave files intact.'
  ],
  output: [
    '先核对输出设备，再进入音效面板。切换设备后可从引擎页核对实际采样格式。',
    'Check the device before tuning effects. Verify the active sample format on the engine page.'
  ],
  shortcuts: [
    '搜索命令或按键，点选绑定框后输入组合键。退格键解除绑定，全局快捷键可单独启用。',
    'Find a command and record a combination. Backspace unbinds. Enable global keys individually.'
  ],
  appearance: [
    '底栏工具可用方向键排序。把工具移到分隔项后方即可按需显示。',
    'Reorder toolbar controls with arrow keys. Place tools after the divider for hover access.'
  ],
  playback: [
    '先决定筛选后点歌范围，再选择双击行为。播放全部仍只包含当前结果。',
    'Choose the scope of filtered clicks, then the double-click action. Bulk play still uses the filtered set.'
  ]
}
export function SectionTips({
  page,
  en,
  mode,
  touch
}: {
  page: string
  en: boolean
  mode: string
  touch: boolean
}) {
  const id = 'lightmusic.setting-tip.v1.' + page
  const [open, toggle] = useState(false)
  const [seen] = useState(() => {
    try {
      return localStorage.getItem(id) === '1'
    } catch {
      return false
    }
  })
  if (!tips[page] || (!touch && (mode === 'off' || (mode === 'new' && seen)))) return null
  return (
    <div className="setting-lesson">
      <button
        type="button"
        className="link"
        aria-expanded={open}
        onClick={() => {
          toggle(!open)
          if (!open) {
            try {
              localStorage.setItem(id, '1')
            } catch {
              /* session only */
            }
          }
        }}
      >
        {open ? (en ? 'Close guide' : '收起说明') : en ? 'How to use this page' : '本页使用提示'}
      </button>
      <Reveal>{open && <p>{tips[page][Number(en)]}</p>}</Reveal>
    </div>
  )
}
