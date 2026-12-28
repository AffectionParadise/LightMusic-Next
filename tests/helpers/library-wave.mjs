import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function writeTone(path, freq, seconds) {
  const n = 44100 * seconds,
    b = Buffer.alloc(n * 2 + 44)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(44100, 24)
  b.writeUInt32LE(88200, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(2 * n, 40)
  for (let i = 0; i < n; i++)
    b.writeInt16LE(Math.round(2400 * Math.sin((i * freq * 2 * Math.PI) / 44100)), 44 + i * 2)
  writeFileSync(path, b)
}

export function wav(dir, name, freq) {
  const path = join(dir, name)
  writeTone(path + '.wav', freq, 18)
  writeFileSync(
    path + '.lrc',
    '[00:00.00]海风穿过早晨的窗\n[00:01.00]听见熟悉的旋律\n[00:03.00]光落在远处的山岗\n[00:06.00]云朵缓缓向前\n[00:09.00]潮水轻轻回响\n[00:13.00]等一朵花开\n[00:16.00]沿着海岸线出发'
  )
  return path + '.wav'
}
