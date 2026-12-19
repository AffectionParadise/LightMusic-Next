import fs from 'node:fs'
import { dynamicModels, fireCurves } from '../../../src/shared/viper.ts'
const list = []
const add = (name, patch, ...commands) => list.push({ name, patch, commands })
add('flat', {})
add('volume50', { viperTrim: 20 * Math.log10(0.5) }, [65584, 50])
add('pan50', { viperBalance: 50 }, [65585, 50])
add('ceiling50', { viperCeiling: 20 * Math.log10(0.5) }, [65586, 50])
add('tube', { viperTube: 50 }, [65583, 1])
for (const v of [30, 60, 100])
  add('cure' + v, { viperCrossfeed: v }, [65582, [30, 60, 100].indexOf(v)], [65581, 1])
for (const d of [2, 12, 20])
  add('delay' + d, { viperDelay: d, viperSurround: 50 }, [65558, d * 100], [65557, 1])
for (const [i, m] of ['natural', 'pure', 'subwoofer'].entries()) {
  for (const [f, b, g] of [
    [80, 100, 6],
    [120, 200, 10]
  ])
    add(
      'bass' + i + '-' + f,
      { viperBassMode: m, viperBass: g, viperBassHz: f },
      [65575, i],
      [65576, f],
      [65577, b],
      [65574, 1]
    )
}
for (const [i, m] of ['natural', 'ozone', 'xhifi'].entries())
  for (const [b, g] of [
    [100, 6],
    [200, 10]
  ])
    add(
      'clarity' + i + '-' + b,
      { viperClarityMode: m, viperClarity: g },
      [65579, i],
      [65580, b],
      [65578, 1]
    )
for (const v of [30, 100])
  add('vse' + v, { viperExciter: v }, [65550, Math.round(5.6 * v)], [65549, 7600], [65548, 1])
for (const v of [20, 60, 100])
  add(
    'field' + v,
    { viperField: v, viperCenter: 20 * Math.log10(1.5) },
    [65554, 100 + v],
    [65556, 50 + 7.5 * v],
    [65555, 150],
    [65553, 1]
  )
for (const [i, v] of ['near', 'studio', 'stage', 'hall', 'cinema'].entries())
  add('vhs' + i, { viperRoom: v }, [65545, i], [65544, 1])
for (const [v, s] of [
  [50, 25],
  [100, 50],
  [300, 100]
])
  add(
    'agc' + v,
    { viperAgc: s, viperMaxGain: 4, viperTarget: 20 * Math.log10(0.8) - 16 },
    [65566, v],
    [65567, 80],
    [65568, 400],
    [65565, 1]
  )
for (const v of [0, 5, 10])
  add(
    'room' + v,
    {
      viperVerb: true,
      viperDry: 75,
      viperReverbWet: 40,
      viperArea: v,
      viperRoomWidth: v,
      viperDamping: 30
    },
    [65560, v * 10],
    [65561, v * 10],
    [65562, 30],
    [65563, 40],
    [65564, 75],
    [65559, 1]
  )
add('speaker', { viperSpeaker: true }, [65601, 1])
for (const [i, c] of fireCurves.entries())
  add(
    'eq' + i,
    { viperEq: true, viperBands: c.values },
    ...c.values.map((v, k) => [65552, k, Math.round(v * 100)]),
    [65551, 1]
  )
for (const { id, values: v } of dynamicModels)
  add(
    id,
    { viperDynamic: 40, viperMonitor: id },
    [65570, v[0], v[1]],
    [65571, v[2], v[3]],
    [65572, v[4], v[5]],
    [65573, 900],
    [65569, 1]
  )
add(
  'combo',
  {
    viperBassMode: 'natural',
    viperBass: 6,
    viperBassHz: 80,
    viperClarity: 6,
    viperTube: 50,
    viperCrossfeed: 60,
    viperTrim: 20 * Math.log10(0.7)
  },
  [65575, 0],
  [65576, 80],
  [65577, 100],
  [65574, 1],
  [65579, 0],
  [65580, 100],
  [65578, 1],
  [65583, 1],
  [65582, 1],
  [65581, 1],
  [65584, 70]
)
import { crc32 } from 'node:zlib'
const bits = (n) => new Int32Array(new Float32Array([n]).buffer)[0]
const curve = [0.125, 0, 0, 0.875, 0]
const ddc = Array(256).fill(0)
ddc.splice(0, 11, 5, ...curve.map(bits), ...curve.map(bits))
add('ddc', { ddc: true }, [65547, ...ddc], [65546, 1])
const ir = new Float32Array(2046)
ir[0] = 0.8
ir[24] = 0.6
const payload = Array(2048).fill(0)
payload.splice(0, 2048, 120000, ir.length, ...new Int32Array(ir.buffer))
// Use signed integers for Android's int32 parameter transport.
for (const k of [0, 50, 80])
  add(
    'ir' + k,
    { irCross: k },
    [65540, 120000, 1, 0],
    [65541, ...payload],
    [65542, 120000, crc32(new Uint8Array(ir.buffer)) | 0, crc32('dual.irs') | 0],
    [65543, k],
    [65538, 1]
  )
add(
  'onlyDry',
  { viperVerb: true, viperDry: 50, viperReverbWet: 0 },
  [65560, 50],
  [65561, 50],
  [65562, 30],
  [65563, 0],
  [65564, 50],
  [65559, 1]
)
add(
  'tubeCheck',
  { viperTube: 50 },
  ...[65538, 65544, 65546, 65548, 65551, 65553, 65557, 65559, 65565, 65569, 65574, 65578, 65581].map(
    (id) => [id, 0]
  ),
  [65583, 1],
  [65601, 0],
  [65584, 100],
  [65585, 0],
  [65586, 100]
)
add(
  'stack',
  {
    viperBassMode: 'natural',
    viperBass: 6,
    viperBassHz: 80,
    viperClarity: 6,
    viperCrossfeed: 60,
    viperTrim: 20 * Math.log10(0.7)
  },
  [65575, 0],
  [65576, 80],
  [65577, 100],
  [65574, 1],
  [65579, 0],
  [65580, 100],
  [65578, 1],
  [65582, 1],
  [65581, 1],
  [65584, 70]
)
const preset = [
  [65546, 0],
  [65550, 56],
  [65549, 7600],
  [65548, 0],
  [65551, 0],
  [65543, 0],
  [65538, 0],
  [65554, 120],
  [65556, 200],
  [65555, 150],
  [65553, 0],
  [65558, 500],
  [65557, 0],
  [65545, 0],
  [65544, 0],
  [65560, 0],
  [65561, 0],
  [65562, 0],
  [65563, 0],
  [65564, 50],
  [65559, 0],
  [65566, 50],
  [65567, 80],
  [65568, 400],
  [65565, 0],
  [65570, 100, 5600],
  [65571, 40, 40],
  [65572, 50, 50],
  [65573, 100],
  [65569, 0],
  [65575, 0],
  [65576, 40],
  [65577, 50],
  [65574, 0],
  [65579, 0],
  [65580, 50],
  [65578, 0],
  [65582, 0],
  [65581, 0],
  [65583, 0],
  [65601, 0],
  [65584, 100],
  [65585, 0],
  [65586, 100]
]
for (const c of list) {
  const raw = c.commands
  if (c.name === 'speaker') continue
  c.commands = preset.flatMap((v) => {
    const id = v[0]
    const before =
      id === 65551 ? [65552] : id === 65546 ? [65547] : id === 65543 ? [65540, 65541, 65542] : []
    return [...raw.filter((x) => before.includes(x[0])), raw.find((x) => x[0] === id) ?? v]
  })
}
// Limit sweeps use the identical input and AGC settings as the main run.
if (process.argv.includes('--gains')) {
  const source = list.splice(0)
  for (const row of source.filter((c) => c.name.startsWith('agc'))) {
    for (const limit of [1, 2, 4, 6, 8, 10]) {
      const test = structuredClone(row)
      test.name += 'gain' + limit
      test.patch.viperMaxGain = limit
      test.commands.find((c) => c[0] === 65568)[1] = limit * 100
      list.push(test)
    }
  }
}
const verify = process.argv.includes('--verify')
const probes = verify ? [110, 730, 4100] : [80, 1000, 5200]
const magnitude = verify ? 0.16 : 0.24
const hz = 48000,
  frameCount = 147456,
  tones = verify
    ? [40, 70, 100, 150, 210, 320, 630, 850, 1400, 2600, 3700, 5700, 7300, 9400, 11000, 13800, 16100, 19100]
    : [
        30, 60, 90, 120, 180, 250, 500, 1000, 2000, 3000, 4000, 6000, 8000, 10000, 12000, 15000, 18000,
        20000
      ]
const buf = Buffer.alloc(frameCount * 4)
const sine = (i, h) => Math.sin((2 * Math.PI * i * h) / hz)
for (let i = 0; i < frameCount; i++) {
  let l = 0,
    r = 0
  if (i === 4096) l = 0.4
  if (i === 16384) r = 0.4
  if (i >= 28800 && i < 48000)
    l = r = tones.reduce(
      (a, h, j) => a + (verify ? 0.009 : 0.014) * Math.sin((2 * Math.PI * h * i) / hz + j * j * 0.813),
      0
    )
  if (i >= 48000 && i < 62400) l = r = magnitude * sine(i, probes[0])
  if (i >= 62400 && i < 76800) l = r = magnitude * sine(i, probes[1])
  if (i >= 76800 && i < 91200) l = r = magnitude * sine(i, probes[2])
  if (i >= 91200 && i < 139200)
    l = r =
      (i < 105600 || i >= 120000 ? (verify ? 0.04 : 0.025) : verify ? 0.65 : 0.85) *
      sine(i, verify ? 750 : 1000)
  buf.writeInt16LE(Math.round(l * 32767), 4 * i)
  buf.writeInt16LE(Math.round(r * 32767), 4 * i + 2)
}
fs.writeFileSync('in.pcm', buf)
fs.writeFileSync('kernel.f32', new Uint8Array(ir.buffer))
fs.writeFileSync('full.json', JSON.stringify({ list, tones, probes, magnitude }, null, 2))
fs.writeFileSync(
  'full.txt',
  list
    .map(({ name, commands }) =>
      [name, name === 'speaker' ? 2 : 1, ...commands.map((c) => c.join(','))].join(' ')
    )
    .join('\n')
)
console.log(list.length)
