import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function listeningLibrary(dir) {
  const wave = Buffer.alloc(44 + 44100 * 2 * 18)
  wave.write('RIFF')
  wave.writeUInt32LE(wave.length - 8, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(44100, 24)
  wave.writeUInt32LE(88200, 28)
  wave.writeUInt16LE(2, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(wave.length - 44, 40)
  for (let i = 44; i < wave.length; i += 2) wave.writeInt16LE(Math.round(1200 * Math.sin(i * 0.04)), i)
  const tracks = [
    '入海之前',
    '光落在你肩上',
    '暮色航线',
    '远山来信',
    '午夜的蓝',
    '风吹过北岸',
    '岛屿之春',
    'Between the Lines',
    '一场很长很长很长很长很长很长很长很长很长很长的梦',
    '无声'
  ].map((title, i) => {
    const path = join(dir, i + '.wav')
    writeFileSync(path, wave)
    return {
      id: 't' + i,
      title,
      path,
      artist: ['晚川', '南方来客', '薄雾乐队', '晚川', 'Indigo Lake', '北野', '林屿', 'Mira', '长风', ''][i],
      album: '',
      duration: 18,
      format: 'WAV'
    }
  })
  const ids = tracks.map((x) => x.id)
  const lists = [
    { id: 'local', kind: 'local', title: '本地音乐', ids },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ]
  return { tracks, ids, lists }
}
