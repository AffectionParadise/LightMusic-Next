// 封面计时沿用轻音 3.1 的 AlbumCoverLabel，歌词校准见 docs/guides/lyrics-native.md。
function spring(t: number, frequency: number) {
  const phase = t * frequency
  return t >= 1 ? 1 : 1 - Math.exp(-4.7 * t) * (Math.cos(phase) + (4.7 / frequency) * Math.sin(phase))
}
export function coverSpring(from: number, to: number) {
  return Array.from({ length: 35 }, (_, i) => {
    const scale = (frequency: number) => from + (to - from) * spring(i / 34, frequency)
    return { scale: scale(12) + ' ' + scale(18) }
  })
}
// 按原生竖屏播放实测归一化位移，对唱交接时所有行一起移动，避免二次波动。
export const rowDuration = 820
export const rowDelay = (rank: number) => Math.min(192, Math.max(0, rank) * 48)
function lyricSpring(frequency: number, damping: number, attackLag = 0) {
  const damped = Math.sqrt(1 - damping * damping)
  return Array.from({ length: 109 }, (_, i) => {
    const ms = (i / 108) * rowDuration
    // 起步平滑加速，稳定前追回少量相位滞后，避免每行多等一帧。
    const lag = attackLag * ease(ms / 100) * (1 - ease((ms - 110) / 240))
    const phase = (frequency * (ms - lag)) / 1000
    return i === 108
      ? 0
      : Math.exp(-damping * phase) *
          (Math.cos(phase * damped) + (damping / damped) * Math.sin(phase * damped))
  })
}
export const rowSpring = lyricSpring(11.5, 0.88, 6)
export const handoffSpring = lyricSpring(10.3, 0.92)

// 双列播放器中进出两行同步移动，下方各行在同一次移动中跟上，避免再次回弹。
export const wideRowDuration = 365
export const wideLift = 0.058
export const wideRowCurve = Array.from({ length: 49 }, (_, i) => (1 + Math.cos(Math.PI * i / 48)) / 2)
export const wideRowDelay = (rank: number) => Math.max(0, Math.min(3, rank - 1)) * 15

// 桌面对唱行同时加速并平稳停下，避免二次波动。
export const duetRowDuration = 610
// 短应答时让长句多停留，长应答则提前进入阅读位。只计源提示而非折行片段，在下行到达前留足移动时间。
export function duetHold(outgoing: number, incoming: number, availableMs: number, hold = 300, duration = duetRowDuration) {
  if (!outgoing || !incoming || availableMs < 1000) return 0
  const ratio = Math.max(0.6, Math.min(1.4, outgoing / incoming))
  return Math.max(0, Math.min(Math.round(hold * ratio), availableMs - duration))
}
// 桌面对唱中 20 像素字格约上移三分之二像素，整个音节期间持续上浮。
export function duetLift(progress: number) {
  return -0.033 * progress * progress * (3 - 2 * progress)
}
export const duetRowCurve = Array.from({ length: 61 }, (_, i) => {
  const ms = duetRowDuration * i / 60
  const travel = ms - 30 * (1 - Math.exp(-ms / 30))
  return i === 60 ? 0 : (1 - travel / (duetRowDuration - 30)) ** 3
})

// 解码超前输出时钟时沿用上次有效采样至下一快照，跳转清除旧采样。
export function lyricFrame(snapshot: number, sample: number, previous: number, rate: number) {
  const limit = snapshot + 0.055 * rate
  const held = previous > snapshot && previous <= limit ? previous : snapshot
  return sample > held && sample <= limit ? sample : held
}

function ease(t: number) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (10 + t * (6 * t - 15))
}
export function wordMotion(
  elapsed: number,
  duration: number,
  timed: boolean,
  surface: 'list' | 'desktop' = 'list'
) {
  if (duration <= 0 || elapsed <= -110 || elapsed >= duration + 350) return { offset: 0, glow: 0 }
  const sustain = ease((duration - 120) / 920)
  const list = surface === 'list'
  const lead = list ? (timed ? 90 : 68) : timed ? 68 + 38 * sustain : 48
  const lift = (0.075 + 0.059 * sustain) * (timed ? 1 : 0.65)
  // 长音逐渐增强，快音节采用较浅的弧线。
  const attack = list ? Math.min(380, 110 + 0.26 * duration) : Math.min(240, 106 + 0.22 * duration)
  const release = Math.max(attack, duration - (list ? 92 + 95 * sustain : 50 + 65 * sustain))
  const end = Math.max(attack + 210, duration + 270 + 76 * sustain)
  let rise = ease((elapsed + lead) / (attack + lead))
  if (release > attack) {
    const drift = 0.22 * sustain * ease((release - attack) / 300)
    rise *= 1 - drift + drift * ease((elapsed - attack) / (release - attack))
  }
  const height = rise * (1 - ease((elapsed - release) / (end - release)))
  if (surface === 'desktop') {
    const glow =
      duration < 1000 ? 0 : ease(elapsed / Math.min(320, duration * 0.3)) * ease((duration - elapsed) / 240)
    return { offset: -lift * height, glow }
  }
  // 短音节也应亮起。长音缓慢展开，下一字开始时短暂保留光晕。
  const attackLight = ease(elapsed / Math.min(320, 65 + duration * 0.22))
  const releaseLight = ease((duration + 230 - elapsed) / 300)
  const intensity = timed ? 0.45 + 0.55 * sustain : 0.36 + 0.25 * sustain
  const amplitude = (timed ? 1 : 0.7) * (0.05 + 0.083 * sustain)
  return { offset: -amplitude * height, glow: intensity * attackLight * releaseLight }
}

// 基础上浮保持到整行退出，独立于临时光晕，不靠延长时间戳抬高文字。
export function sungLift(elapsedSeconds: number, durationSeconds: number, timed: boolean) {
  if (!timed || elapsedSeconds <= 0 || durationSeconds <= 0) return 0
  return -0.068 * ease(elapsedSeconds / Math.min(0.69, Math.max(0.23, durationSeconds * 0.8)))
}

// 保留精确时间比例，仅补偿放大字形的视觉边缘，两端仍回到原位置。
export function sustainedSweep(p: number) {
  return p - 0.28 * p * p * p * (1 - p)
}

// 横屏录屏中高亮经过后文字仍略微上浮，光晕独立于该基线移动。
export function wideGlyph(progress: number, from: number, share: number, tailMs: number) {
  const center = from + share / 2
  const start = Math.min(0.65, Math.max(0, center - 0.08))
  // 单字长音占满整个区间，立即上浮，光晕消退时保持最终高度。
  const lift = share === 1 ? ease(progress / 0.7) : ease((progress - start) / 0.35)
  const pulse = ease(1 - Math.abs(progress - center - 0.12) / 0.36) *
    ease(progress / 0.12) * (1 - ease(tailMs / 240))
  return { offset: -wideLift * lift, scale: 1 + 0.014 * pulse, glow: 0.42 * pulse }
}

// 长词按字形逐步放大，亮度前沿独立推进，末尾字母不会重启扫动。
export function sustainedGlyph(phase: number, index: number, count: number, tailMs = 0, durationMs = 0) {
  // 长音让波动传播更久，避免尾部字母同时上浮，保持短音和峰值高度不变。
  const hold = ease((durationMs - 1750) / 1250)
  const peak = 0.6 + ((0.28 + 0.07 * hold) * index) / Math.max(1, count - 1)
  const distance = (phase - peak) / (phase < peak ? 0.44 - 0.02 * hold : 0.53)
  const weight = Math.max(0, 1 - Math.abs(distance))
  const swell = weight * weight * (3 - 2 * weight) * (1 - ease(tailMs / 310))
  const rise = 0.48 - 0.02 * hold
  const base = 0.066 * ease((phase - (peak - rise)) / rise)
  const halo = 0.8 * swell + 0.12 * ease(phase / 0.48) * (1 - ease(tailMs / 300))
  return { offset: -base - 0.074 * swell, scale: 1 + 0.094 * swell, glow: halo }
}

// 少量上浮传至相邻音节，当前字形保持清晰，前沿羽化，后沿逐渐稳定。
type WordMotion = ReturnType<typeof wordMotion>
export function wordFocus(self: WordMotion, previous?: WordMotion, next?: WordMotion) {
  const lead = previous?.glow ?? 0,
    trail = next?.glow ?? 0
  const focus = 1 - ease(self.glow / 0.42)
  const blur = Math.max(lead * 0.031, trail * 0.018) * focus
  const shoulder = Math.min((previous?.offset ?? 0) * 0.24, (next?.offset ?? 0) * 0.16)
  return { offset: Math.min(self.offset, shoulder), blur }
}
