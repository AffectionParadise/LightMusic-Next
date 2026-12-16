// LightMusic's QrcDecodeHelper uses little-endian 32-bit halves and
// nonstandard substitution tables. A platform 3DES cipher is not compatible.
const boxes = [
  'e4d12fb83a6c59070f74e2d1a6cb953841e8d62bfc973a50fc8249175b3ea06d',
  'f18e6b34972dc05a3d47f28fc01a69b50e7ba4d158c6932fd8a13f42b67c05e9',
  'a09e63f51dc7b428d709346a285ecbf1d6498f30b12c5ae71ad069874fe3b52c',
  '7de3069a1285bc4fd8b56f03472c1ae9a690cb7df13e52843f06aad8945bc72e',
  '2c417ab6853fd0e9eb2c47d150fa3986421bad78f9c5630eb8c71e2d6f09a453',
  'c1af92680d34e75baf427c9561de0b389ef528c3704a1db6432c95fabe17608d',
  '4b2ef08d3c975a61d0b7491ae35c2f8614bdc37eaf6805926bd814a7950fe23c',
  'd2846fb1a93e50c71fd8a374c56b0e927b419ce206adf35821e74a8dfc90356b'
]
const permutation = [
  15, 6, 19, 20, 28, 11, 27, 16, 0, 14, 22, 25, 4, 17, 30, 9, 1, 7, 23, 13, 31, 26, 2, 8, 18, 12, 29, 5, 21,
  10, 3, 24
]
const substitution = boxes.map((box, i) =>
  Int32Array.from({ length: 64 }, (_, n) => {
    const index = (n & 32) | ((n & 1) << 4) | ((n & 31) >>> 1)
    const word = parseInt(box[index], 16) << (28 - i * 4)
    return permutation.reduce((out, bit) => (out << 1) | ((word >>> (31 - bit)) & 1), 0)
  })
)

function schedule(label: string, reverse: boolean) {
  const key = Buffer.from(label).swap32()
  const half = (bits: number[]) =>
    bits.reduce((n, k) => (n << 1) | ((key[k >>> 3] >>> (7 - (k & 7))) & 1), 0)
  let c = half([
    56, 48, 40, 32, 24, 16, 8, 0, 57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18, 10, 2, 59, 51, 43,
    35
  ])
  let d = half([
    62, 54, 46, 38, 30, 22, 14, 6, 61, 53, 45, 37, 29, 21, 13, 5, 60, 52, 44, 36, 28, 20, 12, 4, 27, 19, 11,
    3
  ])
  const pc = [
    13, 16, 10, 23, 0, 4, 2, 27, 14, 5, 20, 9, 22, 18, 11, 3, 25, 7, 15, 6, 26, 19, 12, 1, 40, 51, 30, 36,
    46, 54, 29, 39, 50, 44, 32, 47, 43, 48, 38, 55, 33, 52, 45, 41, 49, 35, 28, 31
  ]
  const rounds = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1].map((shift) => {
    const rotate = (v: number) => ((v << shift) | (v >>> (28 - shift))) & 0xfffffff
    c = rotate(c)
    d = rotate(d)
    const result = new Uint8Array(8)
    for (const [j, bit] of pc.entries()) {
      const value = j < 24 ? c >>> (27 - bit) : d >>> (54 - bit)
      result[Math.floor(j / 6)] |= (value & 1) << (5 - (j % 6))
    }
    return result
  })
  return reverse ? rounds.reverse() : rounds
}
const stages = [schedule('!@#)(NHL', true), schedule('123ZXC!@', false), schedule('!@#)(*$%', true)]
// Apply the outer permutations just once for the three consecutive stages.
const initial = Array.from(
  { length: 64 },
  (_, i) => 56 - (i % 8) * 8 + (i < 32 ? 1 : 0) + 2 * (Math.floor(i / 8) % 4)
)
const inverse = initial.map((_, i) => initial.indexOf(i))
function permute(a: number, b: number, bits: number[], start: number) {
  let result = 0
  for (let k = start; k < start + 32; k++) {
    const bit = bits[k]
    result = (result << 1) | (((bit < 32 ? a : b) >>> (31 - (bit & 31))) & 1)
  }
  return result
}

export function qrcBytes(hex: string) {
  if (!hex || hex.length > 1048576 || hex.length % 16 || !/^[a-f0-9]+$/i.test(hex))
    throw Error('Invalid QRC')
  const data = Buffer.from(hex, 'hex')
  for (let p = 0; p < data.length; p += 8) {
    const a = data.readInt32LE(p),
      b = data.readInt32LE(p + 4)
    let left = permute(a, b, initial, 0),
      right = permute(a, b, initial, 32)
    for (const rounds of stages) {
      for (const key of rounds) {
        let bits = (right >>> 27) | (right << 5)
        let next = left
        for (let i = 0; i < 8; i++) {
          next ^= substitution[i][(bits & 63) ^ key[i]]
          bits = (bits << 4) | (bits >>> 28)
        }
        left = right
        right = next
      }
      ;[left, right] = [right, left]
    }
    data.writeInt32LE(permute(left, right, inverse, 0), p)
    data.writeInt32LE(permute(left, right, inverse, 32), p + 4)
  }
  return data
}
