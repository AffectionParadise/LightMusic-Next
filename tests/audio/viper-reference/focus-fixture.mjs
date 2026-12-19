// First run fixture.mjs in a fresh directory, then select a measurement.
import fs from 'node:fs'
const mode = process.argv[2]
if (!['decay', 'steady', 'main', 'verify'].includes(mode))
  throw Error('Choose decay, steady, main or verify')
const full = JSON.parse(fs.readFileSync('full.json', 'utf8'))
const list = []
const setup = (name, base = name, params = {}, patch = {}) => {
  const row = structuredClone(full.list.find((c) => c.name === base))
  row.name = name
  Object.assign(row.patch, patch)
  for (const [k, v] of Object.entries(params)) row.commands.find((c) => c[0] === Number(k))[1] = v
  list.push(row)
  return row
}
setup('flat')
setup('tube')
const last = setup('tubeLast', 'tube')
last.commands.push([65583, 1])
// Switch after the original panel's speaker optimization command.
const alone = setup('tubeOnly', 'tube')
alone.commands = [[65583, 1]]
for (let n = 0; n < 5; n++) setup('vhs' + n)
if (mode === 'decay') {
  for (let n = 0; n <= 10; n++) {
    const w = n * 10
    setup(
      'wet' + n,
      'room0',
      { 65560: w, 65561: w, 65563: 100, 65564: 0 },
      { viperArea: n, viperRoomWidth: n, viperReverbWet: 100, viperDry: 0 }
    )
  }
  for (const [area, width, damping] of [
    [10, 0, 30],
    [10, 5, 30],
    [10, 10, 0],
    [10, 10, 80],
    [5, 0, 0],
    [5, 10, 80]
  ]) {
    setup(
      'space' + area + '-' + width + '-' + damping,
      'room0',
      { 65560: area * 10, 65561: width * 10, 65562: damping, 65563: 100, 65564: 0 },
      { viperArea: area, viperRoomWidth: width, viperDamping: damping, viperReverbWet: 100, viperDry: 0 }
    )
  }
}
for (const v of [0, 5, 10]) setup('room' + v)
setup('onlyDry')
setup('eq5')
setup('delay12')
setup('bass1-80')
setup('combined', 'room10', { 65544: 1, 65545: 3, 65583: 1 }, { viperRoom: 'hall', viperTube: 50 })
if (mode === 'decay' || mode === 'steady') {
  const s = Buffer.alloc(147456 * 4)
  if (mode === 'decay') s.writeInt16LE(24576, 4096 * 4)
  else
    for (let i = 0; i < 147456; i++) {
      const v = Math.round(32767 * 0.08 * Math.sin((2 * Math.PI * i * 1000) / 48000))
      s.writeInt16LE(v, 4 * i)
      s.writeInt16LE(v, 4 * i + 2)
    }
  fs.writeFileSync('in.pcm', s)
}
fs.writeFileSync('full.json', JSON.stringify({ ...full, list, mode }, null, 2))
fs.writeFileSync(
  'full.txt',
  list.map(({ name, commands }) => [name, 1, ...commands.map((c) => c.join(','))].join(' ')).join('\n')
)
console.log(mode, list.length)
