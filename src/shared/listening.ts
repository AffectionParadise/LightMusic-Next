// Original voicings for stereo playback. Values are not measurements of a
// specific headphone or an attempt to recover information missing from a file.
export const sceneDefaults = {
  soundScene: 'off',
  fidelity: 0,
  subBass: 0,
  surround: 0,
  punch: 0
}
export const earBands = [125, 250, 500, 1000, 3000, 8000]
export const seatDefaults = { seatMode: 'off', seatPosition: 7 }

export function moveSeat(position: number, key: string, wholeGrid = false) {
  const column = position % 5
  switch (key) {
    case 'ArrowLeft': return column > 0 ? position - 1 : position
    case 'ArrowRight': return column < 4 ? position + 1 : position
    case 'ArrowUp': return position >= 5 ? position - 5 : position
    case 'ArrowDown': return position < 10 ? position + 5 : position
    case 'Home': return wholeGrid ? 0 : position - column
    case 'End': return wholeGrid ? 14 : position + 4 - column
  }
}

// A symmetric virtual pair, 2 m apart. Headphones recreate the displaced
// listener's perspective. Speakers compensate for sitting off the centre line.
// Normalising to the louder side keeps both gains at or below unity.
export function seatResponse(mode: string, position: number) {
  if (mode !== 'headphones' && mode !== 'speakers') return null
  if (!Number.isInteger(position) || position < 0 || position >= 15) return null
  const x = ((position % 5) - 2) * 0.32
  const row = Math.floor(position / 5)
  const y = 1.25 + row * 0.9
  const left = Math.hypot(1 + x, y)
  const right = Math.hypot(1 - x, y)
  const headphones = mode === 'headphones'
  const near = Math.min(left, right), far = Math.max(left, right)
  const delay = ((left - right) * (headphones ? 1 : -1)) / 343
  // Model a bounded interaural difference on headphones. The loudspeaker
  // correction uses the full difference in sound paths.
  const seconds = headphones ? Math.max(-0.00065, Math.min(0.00065, delay * 0.32)) : delay
  return {
    leftGain: headphones ? near / left : left / far,
    rightGain: headphones ? near / right : right / far,
    leftDelay: Math.max(0, seconds),
    rightDelay: Math.max(0, -seconds),
    crossfeed: headphones ? 0.07 + row * 0.045 : 0
  }
}
export const acousticDefaults = {
  deviceVoice: 'flat',
  earEnabled: false,
  earCurve: Array<number>(earBands.length * 2).fill(0)
}
type Curve = [number, number, number, number, number, number]
const neutral: Curve = [0, 0, 0, 0, 0, 0]

function recipe<Id extends string>(
  id: Id,
  zh: string,
  en: string,
  controls: [number, number, number, number],
  tone: Curve,
  space = 0
) {
  const [fidelity, subBass, surround, punch] = controls
  return { id, zh, en, tone, space, patch: { soundScene: id, fidelity, subBass, surround, punch } }
}

export const featured = [
  recipe('off', '关闭', 'Off', [0, 0, 0, 0], neutral),
  recipe('auto', '智能音效', 'Smart', [33, 38, 24, 35], [0, -0.5, 0, 0, 0, 0]),
  recipe('club', '超嗨 DJ', 'DJ', [42, 80, 45, 75], [1.5, -1, -1.8, -0.8, 0.5, 0.6]),
  recipe('panorama', '全景环绕', 'Panorama', [30, 25, 86, 15], [0, 0, -0.6, 0.2, 0, 0.3], 1),
  recipe('cinema', '虚拟 5.1 环绕', 'Virtual 5.1', [38, 44, 76, 25], [0, -0.5, 0, 1, 0.6, 0], 2),
  recipe('deep', '超重低音', 'Deep bass', [16, 95, 10, 36], [1.8, -1, -0.5, 0, 0, 0]),
  recipe('voice', '清澈人声', 'Clear vocal', [40, 0, 8, 12], [-2, -1, 0.3, 1.7, 1.2, -0.5]),
  recipe('live', '现场律动', 'Live groove', [26, 46, 54, 63], [1, 0, -1, 0.8, 0.8, 0.3], 1),
  recipe('speaker', '外放环绕', 'Wide speakers', [35, 24, 68, 40], [-1, 0.4, -0.5, 0.3, 0.7, -0.8], 3),
  recipe('silk', '中国风', 'Chinese style', [24, 8, 28, 14], [-0.5, 0.6, 0.8, 0.4, 1.3, 0.4])
]
export const studioScenes = [
  recipe('hifi', '高保真', 'Hi-fi', [38, 12, 6, 0], [0, -0.4, 0, 0, 0.1, -0.4]),
  recipe('hall', '虚拟音乐厅', 'Concert hall', [26, 12, 66, 0], [0.2, 0, -0.4, 0.5, 0.4, 0], 4),
  recipe('air', '模拟 Hi-Fi 环绕', 'Hi-fi surround', [40, 22, 42, 6], [0, 0, -0.5, 0, 0, 0], 1),
  recipe('wide', '宽场环绕', 'Wide stage', [18, 15, 95, 0], [0, 0, -0.5, 0.4, 0, 0], 3),
  recipe('vr', 'VR 旷野', 'Open air', [33, 10, 78, 8], [0, -0.4, -0.8, 0, 0.4, 0.6], 5),
  recipe('pure', '纯氧动态环绕人声', 'Airy vocal', [62, 8, 40, 33], [-1, -0.8, 0, 1.4, 0.5, -0.6]),
  recipe('front', '现场亲临', 'Front row', [30, 35, 60, 48], [0.8, 0, -0.3, 1.2, 0.5, 0], 4),
  recipe('warm', '高保真微重低音', 'Warm hi-fi', [35, 40, 12, 6], [0.6, 0, -0.4, 0, 0, 0]),
  recipe('mobile', '手机外放增强', 'Phone boost', [26, 5, 10, 64], [-3, 1.5, 0.4, 1.4, 0.7, -1])
]
export const scenes = [...featured, ...studioScenes]
export function sceneFor(id: string) {
  return scenes.find((x) => x.id === id) ?? featured[0]
}

const device = (
  id: string,
  group: 'flat' | 'headphones' | 'speakers',
  zh: string,
  en: string,
  tone: Curve
) => ({ id, group, zh, en, tone })
export const devices = [
  device('flat', 'flat', '原始响应', 'Neutral', neutral),
  device('buds', 'headphones', '入耳式', 'In-ear', [-1.5, -0.6, 0, 0.4, 0.4, -0.7]),
  device('closed', 'headphones', '封闭头戴', 'Closed back', [-0.5, -1.2, -0.4, 0.5, 0.3, 0.6]),
  device('open', 'headphones', '开放头戴', 'Open back', [1.6, 0.4, 0, 0, -0.4, -0.5]),
  device('desk', 'speakers', '桌面近场', 'Near field', [-0.6, -1.7, -0.6, 0.3, 0.6, 0.3]),
  device('shelf', 'speakers', '书架音箱', 'Bookshelf', [0.9, -0.6, 0, 0, 0.3, -0.4]),
  device('small', 'speakers', '笔记本与小音箱', 'Laptop & compact', [-2.5, 1.4, 0.6, 0.4, 0.8, -1.3])
]
export function validListeningKey(key: string, value: unknown) {
  if (key === 'seatMode') return value === 'off' || value === 'headphones' || value === 'speakers'
  if (key === 'seatPosition') return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 15
  if (key === 'soundScene') return scenes.some((x) => x.id === value)
  if (key === 'deviceVoice') return devices.some((x) => x.id === value)
  return true
}
export type ListeningPrefs = typeof sceneDefaults &
  typeof seatDefaults &
  typeof acousticDefaults & { effectsOn: boolean; mono: boolean; pan: number }
export function listeningSettings(p: ListeningPrefs) {
  if (!p.effectsOn) return null
  const scene = sceneFor(p.soundScene)
  const voice = devices.find((x) => x.id === p.deviceVoice) ?? devices[0]
  const width = p.mono ? 0 : (p.surround / 100) * (1 - Math.abs(p.pan))
  const ears = p.earEnabled && p.earCurve.some(Boolean)
  const seat = p.mono ? null : seatResponse(p.seatMode, p.seatPosition)
  if (!seat && scene.id === 'off' && voice.id === 'flat' && !ears && !p.fidelity && !p.subBass && !width && !p.punch)
    return null
  const tones = p.earCurve.map((db, i) => {
    const band = i % earBands.length
    const presence = ([0, -0.7, -0.6, 0, 1.4, 3.2][band] * p.fidelity) / 100
    return Math.max(-7, Math.min(7, scene.tone[band] + voice.tone[band] + presence + (ears ? db : 0)))
  })
  return {
    seat,
    tones,
    frequencies: earBands,
    bass: p.subBass / 100,
    push: p.punch / 100,
    width,
    space: scene.space,
    smart: scene.id === 'auto'
  }
}
