// Signed 16-bit mono PCM for the isolated, muted guide tests.
export function guideWave(seconds = 24) {
  const data = Buffer.alloc(44 + 44100 * 2 * seconds)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(44100, 24)
  data.writeUInt32LE(88200, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(data.length - 44, 40)
  for (let i = 44; i < data.length; i += 2) data.writeInt16LE(Math.round(900 * Math.sin(i / 32)), i)
  return data
}
