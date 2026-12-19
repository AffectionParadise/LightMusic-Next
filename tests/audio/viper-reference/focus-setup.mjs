// From a fresh measurement directory holding reference.so. Each folder
// uses an isolated Android instance, the same input and the same parameters
// for each local variant. The original binary remains outside the repo.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
const source = fs.readFileSync('reference.so')
if (
  createHash('sha256').update(source).digest('hex') !==
  'dae7110bc8843c99dbc9a3040ff01885de10876651be99323e64e0fe8d21df0b'
)
  throw Error('Unexpected driver')
for (const mode of ['main', 'verify', 'steady', 'decay']) {
  fs.mkdirSync(mode)
  fs.copyFileSync('reference.so', mode + '/reference.so')
  for (const script of ['fixture', 'focus-fixture']) {
    const tool = fileURLToPath(new URL('./' + script + '.mjs', import.meta.url))
    execFileSync(process.execPath, [tool, script === 'fixture' ? '--' + mode : mode], { cwd: mode })
  }
}

const orig = JSON.parse(fs.readFileSync('decay/full.json'))
for (const [name, choices] of [
  ['right', ['flat', 'vhs0', 'vhs1', 'vhs2', 'vhs3', 'vhs4', 'combined']],
  ['tail', ['wet5', 'wet10', 'space10-10-80', 'wet9', 'space10-0-30', 'space10-5-30', 'space10-10-0']],
  ['held', ['room5', 'room10', 'combined']],
  ['order', ['flat', 'tube']]
]) {
  const list = choices.map((key) => orig.list.find((c) => c.name === key))
  if (name === 'order')
    for (const v of [0, 1, 50, 100]) {
      const t = structuredClone(list[1])
      t.name = 'last' + v
      t.commands.push([65583, v])
      list.push(t)
      const u = structuredClone(t)
      u.name = 'restore' + v
      u.commands.push([65584, 100])
      list.push(u)
    }
  const buf = Buffer.alloc((name === 'held' || name === 'tail' ? 576000 : 147456) * 4)
  if (name === 'tail' || name === 'right') buf.writeInt16LE(24576, 4096 * 4 + (name === 'right' ? 2 : 0))
  else if (name === 'order') fs.readFileSync('main/in.pcm').copy(buf)
  else
    for (let i = 0; i < 576000; i++) {
      const v = Math.round(32767 * 0.04 * Math.sin((2 * Math.PI * i * 1000) / 48000))
      buf.writeInt16LE(v, 4 * i)
      buf.writeInt16LE(v, 4 * i + 2)
    }
  fs.mkdirSync(name)
  fs.copyFileSync('reference.so', name + '/reference.so')
  fs.writeFileSync(name + '/in.pcm', buf)
  fs.writeFileSync(name + '/full.json', JSON.stringify({ ...orig, list, mode: name }, null, 2))
  fs.writeFileSync(
    name + '/full.txt',
    list.map(({ name, commands }) => [name, 1, ...commands.map((c) => c.join(','))].join(' ')).join('\n')
  )
}
{
  const extra = JSON.parse(fs.readFileSync('decay/full.json'))
  const orig = extra.list
  const list = []
  for (const [name, base, mods, patch] of [
    ['eqStudio', 'eq5', { 65544: 1, 65545: 1 }, { viperRoom: 'studio' }],
    [
      'eqBass',
      'eq5',
      { 65574: 1, 65575: 1, 65576: 80, 65577: 100 },
      { viperBass: 6, viperBassHz: 80, viperBassMode: 'pure' }
    ],
    [
      'eqBassHall',
      'eq5',
      { 65544: 1, 65545: 3, 65574: 1, 65575: 1, 65576: 80, 65577: 100 },
      { viperRoom: 'hall', viperBass: 6, viperBassHz: 80, viperBassMode: 'pure' }
    ],
    ['eqDelay', 'eq5', { 65557: 1, 65558: 1200 }, { viperSurround: 50, viperDelay: 12 }]
  ]) {
    const row = structuredClone(orig.find((x) => x.name === base))
    row.name = name
    for (const [k, v] of Object.entries(mods)) row.commands.find((c) => c[0] === Number(k))[1] = v
    Object.assign(row.patch, patch)
    list.push(row)
  }
  fs.mkdirSync('timing')
  fs.copyFileSync('reference.so', 'timing/reference.so')
  fs.copyFileSync('decay/in.pcm', 'timing/in.pcm')
  fs.writeFileSync('timing/full.json', JSON.stringify({ ...extra, list, mode: 'timing' }, null, 2))
  fs.writeFileSync(
    'timing/full.txt',
    list.map(({ name, commands }) => [name, 1, ...commands.map((c) => c.join(','))].join(' ')).join('\n')
  )
}
