import { active, type Prefs } from '../../../../shared/model'
import type { IconName } from '../../ui/Controls'
import type { Action, PaletteContext } from './playerCommands'

type ToggleKey = { [K in keyof Prefs]: Prefs[K] extends boolean ? K : never }[keyof Prefs]

export function toggleCommands({ s, en, set }: PaletteContext): Action[] {
  const t = active(s)
  const p = s.prefs
  const tr = (zh: string, english: string) => en ? english : zh
  const toggles: [ToggleKey, IconName, string, string][] = [
    ['queueKeepOpen', 'keepPalette', '选歌后保留命令面板', 'Keep queue palette open'],
    ['keepEffects', 'effectsHold', '切歌时保留音效', 'Keep effects between tracks'],
    ['mono', 'mono', '单声道混音', 'Mono downmix'],
    ['limiter', 'limiter', '限幅器', 'Limiter'],
    ['compress', 'compress', '动态压缩', 'Dynamic compression'],
    ['fadeStop', 'fadeStop', '停止时淡出', 'Fade on stop'],
    ['mixRing', 'mixRing', '混音过渡圆环', 'Mix transition ring'],
    ['mixCard', 'mixCard', '混音过渡卡片', 'Mix transition card'],
    ['restoreOutput', 'restoreOutput', '恢复音频输出设备', 'Restore audio output'],
    ['pauseOnDisconnect', 'pauseOnDisconnect', '设备断开时暂停', 'Pause on disconnect'],
    ['resumeVideo', 'videoResume', '关闭视频后恢复原曲', 'Resume music after video'],
    ['highContrastCaptions', 'highContrastCaptions', '高对比度字幕', 'High contrast captions'],
    ['deskCountdown', 'deskCountdown', '桌面歌词倒计时', 'Desktop lyric countdown'],
    ['deskTitle', 'deskTitle', '桌面歌词显示曲名', 'Desktop lyric title'],
    ['coverBounce', 'coverBounce', '封面播放缩放', 'Cover scaling'],
    ['coverTilt', 'coverTilt', '封面指针倾斜', 'Cover tilt'],
    ['coverAccent', 'coverAccent', '封面取色', 'Cover accent'],
    ['blendCover', 'blendCover', '封面背景混色', 'Blend cover colors'],
    ['showSeekButtons', 'seekButtons', '显示快进与快退', 'Show seek buttons'],
    ['showSongSections', 'songSections', '显示歌曲段落', 'Show song sections'],
    ['showSectionSeek', 'sectionSeek', '显示“跳转到歌曲段落”按钮', 'Show “Jump to section” button'],
    ['showChorus', 'showChorus', '显示副歌', 'Show chorus'],
    ['showSheetButton', 'showSheetButton', '显示曲谱入口', 'Show sheet music entry'],
    ['translation', 'translate', '翻译歌词', 'Translation'],
    ['romaji', 'romaji', '罗马音', 'Romaji'],
    ['furigana', 'furigana', '日语注音', 'Furigana'],
    ['traditionalLyric', 'traditional', '繁体歌词', 'Traditional lyrics'],
    ['wordByWord', 'wordHighlight', '逐字高亮', 'Word highlighting'],
    ['simulateLyrics', 'simulatedWords', '模拟逐字', 'Simulate word timing'],
    ['onlineLyrics', 'onlineLyrics', '在线歌词', 'Online lyrics'],
    ['effectsOn', 'effectsOn', '启用音效', 'Audio effects enabled'],
    ['spectrum', 'showSpectrum', '显示频谱', 'Show spectrum'],
    ['spectrumPeak', 'spectrumPeak', '显示频谱峰值', 'Spectrum peak markers'],
    ['spectrumGradient', 'spectrumGradient', '频谱渐变色', 'Spectrum gradient'],
    ['adaptiveMix', 'adaptiveMix', '按节奏衔接', 'Beat-aware transitions'],
    ['preload', 'preload', '预读下一首', 'Preload next track'],
    ['smoothPause', 'smoothPause', '平滑暂停', 'Smooth pause'],
    ['autoSwitch', 'autoSwitch', '自动换源', 'Automatic source switching'],
    ['autoUpgrade', 'autoUpgrade', '自动升级音质', 'Automatic quality upgrade'],
    ['preferLossless', 'preferLossless', '优先无损', 'Prefer lossless'],
    ['skipFailed', 'skipFailed', '跳过播放失败曲目', 'Skip failed tracks'],
    ['shuffleRoundNoRepeat', 'shuffleRound', '随机播放整轮不重复', 'Shuffle without repeats'],
    ['separateVideoVolume', 'videoVolume', '独立视频音量', 'Separate video volume'],
    ['voiceInputPause', 'voiceInputPause', '语音输入时暂停', 'Pause during voice input'],
    ['preventDisplaySleep', 'keepAwake', '播放时防止屏幕休眠', 'Keep display awake'],
    ['immersiveCover', 'immersiveArt', '沉浸式封面', 'Immersive cover'],
    ['reduce', 'reduceMotion', '减少动态效果', 'Reduce motion'],
    ['compact', 'compact', '紧凑列表', 'Compact list'],
    ['powerSave', 'powerSave', '省电模式', 'Power saving'],
    ['remaining', 'remaining', '显示剩余时间', 'Remaining time'],
    ['miniTop', p.miniTop ? 'miniUnpin' : 'miniPin', '迷你窗口置顶', 'Mini player on top'],
    ['deskTop', p.deskTop ? 'unpinWindow' : 'pinWindow', '桌面歌词置顶', 'Desktop lyrics on top'],
    ['lock', p.lock ? 'unlock' : 'lock', p.lock ? '解锁桌面歌词' : '锁定桌面歌词', p.lock ? 'Unlock desktop lyrics' : 'Lock desktop lyrics']
  ]
  return toggles.map(([pref, icon, zh, english]) => {
    const key = pref === 'remaining' && t?.video ? 'videoRemaining' : pref
    // 设置页将主题、封面和混合作为同一选项。旧配置关闭封面来源后可能仍有混合标志。
    const enabled = key === 'blendCover' ? p.coverAccent && p.blendCover : p[key]
    const toggle = () => {
      if (key === 'blendCover') return set({ coverAccent: true, blendCover: !enabled })
      if (key === 'coverAccent') return set({ coverAccent: !enabled, blendCover: false })
      set({ [key]: !enabled })
    }
    const id = pref === 'spectrum' ? 'spectrumOn' : pref === 'lock' ? 'desktopLock' : pref
    return {
      id, icon, zh, en: english, run: toggle, editing: false,
      detail: enabled ? tr('开 → 关', 'On → Off') : tr('关 → 开', 'Off → On'),
      aliases: '开关 toggle'
    }
  })
}
