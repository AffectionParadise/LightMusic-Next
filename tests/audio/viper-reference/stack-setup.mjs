// From a fresh directory with the pinned reference.so. Reuse the same
// Android panel commands and the previous round's two-second stereo programme.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
execFileSync(process.execPath, [fileURLToPath(new URL('./phase-setup.mjs', import.meta.url))])
const template = JSON.parse(fs.readFileSync('stereo/full.json'))
const tones = JSON.parse(fs.readFileSync('verify/full.json')).tones
const list = []
function variant(name, room, area, width, damping, wet, dry, tube) {
  const v = structuredClone(template.list.find((o) => o.name === 'combined'))
  v.name = name
  const p = v.patch
  p.viperRoom = ['near', 'studio', 'stage', 'hall', 'cinema'][room] || 'off'
  p.viperVerb = area >= 0
  p.viperArea = Math.max(0, area)
  p.viperRoomWidth = width
  p.viperDamping = damping
  p.viperReverbWet = wet
  p.viperDry = dry
  p.viperTube = tube ? 50 : 0
  const params = {
    65544: +(room >= 0),
    65545: Math.max(0, room),
    65559: +p.viperVerb,
    65560: p.viperArea * 10,
    65561: width * 10,
    65562: damping,
    65563: wet,
    65564: dry,
    65583: +tube
  }
  for (const [key, value] of Object.entries(params)) v.commands.find((c) => c[0] === +key)[1] = value
  list.push(v)
}
variant('flat', -1, -1, 0, 0, 0, 50, false)
variant('room', -1, 10, 10, 30, 40, 75, false)
variant('hall', 3, -1, 0, 0, 0, 50, false)
variant('pair', 3, 10, 10, 30, 40, 75, false)
for (let i = 0; i < 5; i++) variant('stack' + i, i, 10, 10, 30, 40, 75, true)
variant('small', 1, 2, 3, 65, 22, 50, true)
variant('balanced', 4, 6, 7, 45, 32, 55, true)
variant('wide', 0, 9, 10, 10, 50, 45, true)
variant('wet', 2, 8, 4, 25, 65, 20, true)
for (const [name, base] of [
  ['hit', 'decay'],
  ['moving', 'stereo'],
  ['tones', 'verify']
]) {
  const dir = 'mix-' + name
  fs.mkdirSync(dir)
  fs.copyFileSync('reference.so', dir + '/reference.so')
  const b = fs.readFileSync(base + '/in.pcm')
  if (name === 'hit') b.writeInt16LE(4096, 4096 * 4)
  if (name === 'tones') {
    // Independent low-level multitone. Change both level and image halfway.
    for (let i = 0; i < 147456; i++)
      for (let c = 0; c < 2; c++) {
        const t = (i - 4096) / 48000
        const x =
          t < 0 || t > 2
            ? 0
            : template.tones.reduce(
                (a, _, j) =>
                  a + Math.sin(2 * Math.PI * t * tones[j] + j * j * 0.27 + c * (t < 1 ? 0.2 : 1.3)),
                0
              )
        b.writeInt16LE(Math.round((t < 1 ? 90 : 180) * x), 4 * i + 2 * c)
      }
  }
  fs.writeFileSync(dir + '/in.pcm', b)
  fs.writeFileSync(dir + '/full.json', JSON.stringify({ ...template, tones, list }))
  fs.writeFileSync(
    dir + '/full.txt',
    list.map(({ name, commands }) => [name, 1, ...commands.map((c) => c.join(','))].join(' ')).join('\n')
  )
}
