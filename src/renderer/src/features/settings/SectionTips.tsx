import { useState } from 'react'
import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import './sectionTips.css'
import { PlaybackLesson } from './PlaybackLesson'
const tips: Record<string, string[]> = {
  general: [
    '启动后展开播放页与自动续播分别设置。只想看封面和歌词时，可以保持自动续播关闭。',
    'Opening the player at launch and resuming playback are separate. Leave resume off for a silent start.'
  ],
  themes: [
    '打开歌曲主题后可把当前手选主题绑定到一首歌。自动配色时，手选主题优先。',
    'Bind the chosen theme to this song. Manual bindings take priority over automatic cover colors.'
  ],
  mini: [
    '使用穿透前先保留托盘入口。需要调整小窗时，从托盘或主窗口命令面板关闭穿透。',
    'Keep tray access before enabling click-through. Turn it off from the tray or command palette to move the player.'
  ],
  graphics: [
    '先暂停音乐，再对照同一段歌词动画在有无混音分析时的慢帧比例。接受建议前画质保持不变。',
    'Pause playback before comparing late frames with and without AutoMix. Quality stays unchanged until you apply the result.'
  ],
  local: [
    '先预览忽略规则再重新扫描。排除的文件仍保留在磁盘上。',
    'Preview ignore rules before rescanning. Excluded music stays on disk.'
  ],
  connections: [
    '先开启需要的服务，再核对地址和显示项目。用于直播时建议先在预览中检查歌词和歌名。',
    'Enable the service you need and check its address. Preview the track title and lyrics before going live.'
  ],
  storage: [
    '清理前先检查缓存分类。希望把偏好带到另一台电脑时，可以选择要分享的设置分组。',
    'Inspect cache categories before cleaning. Choose which preference groups to share when moving to another computer.'
  ],
  'fx-space': [
    '选择耳机模拟听音位置，选择音箱补偿左右声程差。聚焦座位后按方向键移动。',
    'Headphones simulate a seat. Speakers compensate for different path lengths. Focus a seat and use arrow keys.'
  ],
  'fx-equalizer': [
    '先从平坦曲线开始，保持相近的音量切换试听。点滑条旁的数字可以直接输入数值。',
    'Start flat and compare at similar levels. Select a slider value to type an exact number.'
  ],
  'fx-scenes': [
    '先试听场景，再微调增强。关闭总开关可以随时对照原声。',
    'Choose a scene, then fine-tune it. Use the master switch to compare with the original.'
  ],
  'fx-acoustics': [
    '先选择当前设备类型。更换耳机或音箱后，检查是否已恢复正确的设备配置。',
    'Select your device type and check the active profile when switching headphones or speakers.'
  ],
  'fx-dynamics': [
    '先固定播放音量，再逐步调整动态和滤波。试听时留意峰值与人声清晰度。',
    'Keep playback volume steady as you adjust filters and dynamics. Listen for changes in peaks and vocal clarity.'
  ],
  'fx-viper': [
    '先选一套预设，再逐项启用增强。只在对应设备上使用耳机校正。',
    'Start with a preset and enable each enhancement separately. Use headphone correction only on the matching device.'
  ],
  'fx-saved': [
    '只载入均衡器会保留当前其他音效。载入整套预设会同时恢复声场与听音位置。',
    'EQ-only presets leave other adjustments intact. Full presets restore the sound stage and seat as well.'
  ],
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
const prefix = 'lightmusic.setting-tip.v1.'
export function ResetTips({en}: {en: boolean}) {
  const [done, mark] = useState(false)
  return <button className="pill" type="button" disabled={done} onClick={() => {
    try {
      for (const key of Object.keys(tips)) localStorage.removeItem(prefix + key)
      mark(true)
    } catch { /* Storage may be disabled. */ }
  }}>{done ? (en ? 'Guides reset' : '已重置已读记录') : (en ? 'Reset read guides' : '重置教程已读记录')}</button>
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
  const id = prefix + page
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
    <div className="setting-lesson" data-touch={touch || undefined}>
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
        <DisclosureLabel
          expanded={open}
          more={en ? 'How to use this page' : '本页使用提示'}
          less={en ? 'Close guide' : '收起说明'}
        />
      </button>
      <Reveal>{open && <div>
        <p>{tips[page][Number(en)]}</p>
        {(page === 'appearance' || page === 'playback') && <PlaybackLesson en={en} open={open} />}
      </div>}</Reveal>
    </div>
  )
}
