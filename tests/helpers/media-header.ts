// A minimal FLAC prefix with a 16-bit stereo STREAMINFO block.
export function flacPrefix(seconds = 175, rate = 44100, depth = 16) {
  const data = Buffer.alloc(64)
  data.write('fLaC')
  data[4] = 0x80
  data[7] = 34
  data.writeUInt32BE(rate * 4096 + 512 + (depth - 1) * 16, 18)
  data.writeUInt32BE(rate * seconds, 22)
  return new Uint8Array(data)
}
