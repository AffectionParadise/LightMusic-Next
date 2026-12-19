// Java player (EqualizerData) curves followed by the Next ballad curve, low to high in dB.
export const eqPresets = [
  { id: 'flat', zh: '平坦', en: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'pop', zh: '流行', en: 'Pop', gains: [1, 3, 2, 0, -1, 0, 2, 2, 1, 1] },
  { id: 'rock', zh: '摇滚', en: 'Rock', gains: [1, 2, 3, 1, -2, -1, 1, 4, 3, 0] },
  { id: 'metal', zh: '金属', en: 'Metal', gains: [0, 1, 2, 0, -3, -1, 3, 4, 1, -1] },
  { id: 'electronic', zh: '电子', en: 'Electronic', gains: [3, 4, 2, -1, -2, 0, 1, 2, 3, 2] },
  { id: 'dance', zh: '舞曲', en: 'Dance', gains: [1, 4, 3, 0, -2, -1, 0, 1, 2, 1] },
  { id: 'rap', zh: '说唱', en: 'Rap', gains: [3, 4, 1, -2, -1, 0, 2, 2, 0, -1] },
  { id: 'rnb', zh: '节奏布鲁斯', en: 'R&B', gains: [2, 4, 2, 0, -1, 0, 1, 1, 0, 0] },
  { id: 'jazz', zh: '爵士', en: 'Jazz', gains: [0, 2, 2, 1, 0, 0, 1, 2, 2, 1] },
  { id: 'blues', zh: '蓝调', en: 'Blues', gains: [0, 1, 2, 2, 0, 0, 2, 1, 0, -1] },
  { id: 'classical', zh: '古典', en: 'Classical', gains: [0, 0, 1, 0, -1, 0, 0, 1, 2, 1] },
  { id: 'acoustic', zh: '原声', en: 'Acoustic', gains: [-2, 0, 1, 0, -1, 0, 2, 2, 1, 0] },
  { id: 'folk', zh: '民谣', en: 'Folk', gains: [-1, 0, 1, 2, 0, 1, 2, 1, 0, 0] },
  { id: 'country', zh: '乡村', en: 'Country', gains: [0, 1, 2, 0, -1, 0, 2, 2, 1, 0] },
  { id: 'chinese', zh: '国风', en: 'Chinese style', gains: [-1, 0, 1, 0, 0, 1, 2, 1, 2, 1] },
  { id: 'acg', zh: 'ACG', en: 'ACG', gains: [1, 2, 1, -1, -1, 0, 2, 2, 3, 2] },
  { id: 'vocal', zh: '人声', en: 'Vocal', gains: [-3, -2, -1, -1, 0, 2, 3, 3, 0, -1] },
  {
    id: 'dialogue',
    zh: '对白与播客',
    en: 'Dialogue & podcast',
    gains: [-6, -5, -3, -2, 0, 2, 4, 3, -1, -3]
  },
  { id: 'bass_boost', zh: '低音增强', en: 'Bass boost', gains: [5, 5, 3, 1, 0, 0, 0, 0, 0, 0] },
  { id: 'bass_cut', zh: '低音减弱', en: 'Bass cut', gains: [-6, -5, -3, -1, 0, 0, 0, 0, 0, 0] },
  { id: 'treble_boost', zh: '高音增强', en: 'Treble boost', gains: [0, 0, 0, 0, 0, 0, 1, 2, 4, 4] },
  { id: 'treble_cut', zh: '高音减弱', en: 'Treble cut', gains: [0, 0, 0, 0, 0, 0, -1, -2, -4, -5] },
  { id: 'loudness', zh: '低音量补偿', en: 'Low-volume loudness', gains: [4, 4, 2, 0, -1, -1, 0, 1, 3, 3] },
  { id: 'ballad', zh: '慢歌', en: 'Ballad', gains: [-2, -1, 0, 1, 1, 2, 2, 1, 0, -1] }
] as const

export function graphicPreset(gains: readonly number[]) {
  return eqPresets.findIndex(
    (p) => p.gains.length === gains.length && p.gains.every((g, i) => gains[i] === g)
  )
}
