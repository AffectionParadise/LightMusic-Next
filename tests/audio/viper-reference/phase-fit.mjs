// Identify each ear from a broadband MLS probe, independently of every
// impulse, tone and stereo programme used to assess the fit. No driver
// assets or raw captures are loaded at playback time.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const period = 8191
const src = readFileSync('probe/in.pcm')
function identify(index, channel, length) {
  const data = readFileSync('probe/ref/vhs' + index + '.pcm')
  const x = Float64Array.from({ length: period }, (_, i) => src.readInt16LE(4 * i + 2 * channel) / 4096)
  const y = Float64Array.from({ length: period * 2 }, (_, i) => {
    const pos = 4 * ((i % period) + period * 7 + 3839) + 2 * channel
    return (data.readInt16LE(pos) - data.readInt16LE(pos + 4 * period * 9)) / 8192
  })
  const cross = Float64Array.from({ length: length + 512 }, (_, lag) => {
    let sum = 0
    for (let i = 0; i < period; i++) sum += x[i] * y[lag + i]
    return sum / (period + 1)
  })
  // Remove the MLS sidelobe and estimate measurement noise from lags
  // outside the model support. Gently taper the end of the diffuse tail.
  const floor = cross.slice(length)
  const offset = floor.reduce((a, b) => a + b) / floor.length
  const sigma = Math.sqrt(floor.reduce((a, b) => a + (b - offset) ** 2, 0) / floor.length)
  assert.ok(sigma < 0.00005)
  return cross.slice(0, length).map((v, i) => {
    const a = v - offset
    const taper = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (length - i) / 64))
    return (taper * a ** 3) / (a * a + 3 * sigma ** 2 + 1e-20)
  })
}

// Real cepstrum of the common direct path. Replace only its excess phase
// in the causal variant, using one rotation for both ears.
function fft(re, im, inverse = false) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let k = n >> 1
    while (j & k) {
      j ^= k
      k >>= 1
    }
    j ^= k
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let size = 2; size <= n; size *= 2)
    for (let k = 0; k < size / 2; k++) {
      const a = ((inverse ? 2 : -2) * Math.PI * k) / size
      const c = Math.cos(a),
        s = Math.sin(a)
      for (let j = k; j < n; j += size) {
        const b = j + size / 2
        const u = c * re[b] - s * im[b],
          v = c * im[b] + s * re[b]
        re[b] = re[j] - u
        im[b] = im[j] - v
        re[j] += u
        im[j] += v
      }
    }
  if (inverse)
    for (let i = 0; i < n; i++) {
      re[i] /= n
      im[i] /= n
    }
}
function causal(ears, lead) {
  const n = 8192
  const r = new Float64Array(n),
    j = new Float64Array(n)
  for (let i = 0; i < lead + 96; i++) r[i] = (ears[0][i] + ears[1][i]) / 2
  fft(r, j)
  const mag = r.map((v, i) => Math.log(Math.max(1e-6, Math.hypot(v, j[i]))))
  const phase = new Float64Array(n)
  fft(mag, phase, true)
  phase.fill(0)
  for (let i = 1; i < n / 2; i++) {
    mag[i] *= 2
    mag[n - i] = 0
  }
  fft(mag, phase)
  const angle = phase.map((v, i) => v - Math.atan2(j[i], r[i]))
  return ears.map((ear) => {
    r.fill(0)
    j.fill(0)
    r.set(ear)
    fft(r, j)
    for (let i = 0; i < n; i++) {
      const c = Math.cos(angle[i]),
        s = Math.sin(angle[i])
      const u = r[i]
      r[i] = u * c - j[i] * s
      j[i] = u * s + j[i] * c
    }
    fft(r, j, true)
    return r.slice(0, ear.length - (lead & ~15))
  })
}

// Quantize short blocks on independent scales so weak early reflections
// retain precision alongside the direct sound.
function encode(curve) {
  const bytes = Buffer.alloc((curve.length / 16) * 18)
  for (let i = 0, p = 0; i < curve.length; i += 16) {
    const peak = Math.max(...curve.slice(i, i + 16).map(Math.abs))
    const scale = Math.max(1, Math.round(65535 * Math.sqrt(peak)))
    bytes.writeUInt16LE(scale, p)
    p += 2
    for (let k = 0; k < 16; k++) bytes[p++] = Math.round((curve[i + k] * 127) / (scale / 65535) ** 2)
  }
  return bytes.toString('base64')
}
const model = {}
for (const [i, key] of ['near', 'studio', 'stage', 'hall', 'cinema'].entries()) {
  const lead = [128, 1023, 0, 0, 0][i]
  const ears = [0, 1].map((ch) => identify(i, ch, i === 1 ? 2048 : 4096))
  for (const h of ears) {
    assert.equal(h.indexOf(Math.max(...h)), lead)
    assert.ok(h[lead] > 0.35 && h[lead] < 1)
  }
  model[key] = {
    lead,
    aligned: ears.map(encode),
    causal: key === 'studio' ? causal(ears, lead).map(encode) : []
  }
}
writeFileSync('headphoneModel.json', JSON.stringify(model, null, 2) + '\n')
