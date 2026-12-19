// Run inside a clean measurement directory containing the pinned reference.so.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

execFileSync(process.execPath, [fileURLToPath(new URL('focus-setup.mjs', import.meta.url))])
const stereo = Buffer.alloc(147456 * 4)
// Independent, repeatable stereo programme. A moving pan with short
// attacks tests localisation, then correlated and anti-phase treble.
let seed = 1701
const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
for (let i = 4096; i < 140000; i++) {
  const t = (i - 4096) / 48000
  const attack = Math.exp(-12 * (t % 0.2))
  const mono =
    0.21 * Math.sin(2 * Math.PI * (74 * t + 95 * t * t)) +
    attack * (0.13 * Math.sin(2 * Math.PI * 3100 * t) + 0.14 * noise())
  const pan = Math.sin(2 * Math.PI * 0.56 * t)
  for (const c of [0, 1]) {
    const x =
      t < 2
        ? mono * Math.sqrt(0.5 + (c ? -0.49 : 0.49) * pan) + 0.04 * noise()
        : 0.55 * Math.sin((i * Math.PI) / 2 + Math.PI / 4) * (c && t > 2.4 ? -1 : 1)
    stereo.writeInt16LE(Math.round(32767 * x), 4 * i + 2 * c)
  }
}
fs.mkdirSync('stereo')
fs.copyFileSync('reference.so', 'stereo/reference.so')
fs.writeFileSync('stereo/in.pcm', stereo)
for (const set of ['main', 'verify', 'decay', 'right', 'stereo']) {
  const base = set === 'stereo' ? 'main' : set
  const data = JSON.parse(fs.readFileSync(base + '/full.json'))
  data.mode = set
  data.list = data.list.filter((v) => /^(vhs[0-4]|flat|combined)$/.test(v.name))
  fs.writeFileSync(set + '/full.json', JSON.stringify(data, null, 2))
  fs.writeFileSync(
    set + '/full.txt',
    data.list
      .map(({ name, commands }) => [name, 1, ...commands.map((v) => v.join(','))].join(' '))
      .join('\n')
  )
}

// Use a separate maximum length sequence for system identification.
// Invert halfway through to reject any constant output bias.
{
  const data = JSON.parse(fs.readFileSync('main/full.json'))
  data.mode = 'probe'
  data.list = data.list.filter((v) => v.name.startsWith('vhs'))
  fs.mkdirSync('probe')
  fs.copyFileSync('reference.so', 'probe/reference.so')
  const pcm = Buffer.alloc(147456 * 4)
  let state = 1
  const cycle = Int16Array.from({ length: 8191 }, () => {
    const bit = (state ^ (state >> 1) ^ (state >> 3) ^ (state >> 4)) & 1
    state = (state >> 1) | (bit << 12)
    return state & 1 ? 4096 : -4096
  })
  if (state !== 1 || cycle.reduce((a, b) => a + b) !== 4096) throw Error('invalid MLS')
  for (let i = 0; i < 147456; i++)
    for (const c of [0, 1])
      pcm.writeInt16LE((i < 9 * 8191 ? 1 : -1) * cycle[(i + c * 2851) % 8191], i * 4 + 2 * c)
  fs.writeFileSync('probe/in.pcm', pcm)
  fs.writeFileSync('probe/full.json', JSON.stringify(data, null, 2))
  fs.writeFileSync(
    'probe/full.txt',
    data.list
      .map(({ name, commands }) => [name, 1, ...commands.map((v) => v.join(','))].join(' '))
      .join('\n')
  )
}
