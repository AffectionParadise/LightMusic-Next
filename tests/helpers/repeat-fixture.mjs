import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'

// Exercise a real stereo FLAC in the 32–64 MiB range. Independent low-level
// noise prevents the generated tones from compressing to a tiny mono file.
function stereo(dir, path, rate) {
  const input = readFileSync(path)
  const pcm = Buffer.alloc(44 + (input.length - 44) * 3)
  input.copy(pcm, 0, 0, 44)
  pcm.writeUInt32LE(pcm.length - 8, 4)
  pcm.writeUInt16LE(2, 22)
  pcm.writeUInt32LE(rate * 6, 28)
  pcm.writeUInt16LE(6, 32)
  pcm.writeUInt16LE(24, 34)
  pcm.writeUInt32LE(pcm.length - 44, 40)
  let seed = 37
  for (let i = 44; i < pcm.length; i += 3) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const sample = input.readInt16LE(44 + 2 * Math.floor((i - 44) / 6))
    pcm.writeIntLE(sample * 256 + (seed >>> 13) - 262144, i, 3)
  }
  writeFileSync(join(dir, 'stereo.wav'), pcm)
}

function encode(dir, path, rate, { lossless, aac, mp3 }) {
  if (!lossless && !aac && !mp3) return { data: readFileSync(path), type: 'audio/wav', suffix: 'wav' }
  assert.equal([lossless, aac, mp3].filter(Boolean).length, 1)
  if (aac) assert.ok([128, 192].includes(aac))
  if (mp3) assert.ok([128, 320].includes(mp3))
  const suffix = lossless ? 'flac' : mp3 ? 'mp3' : 'm4a'
  const file = '720.' + suffix
  if (lossless) stereo(dir, path, rate)
  else writeFileSync(join(dir, 'stereo.wav'), readFileSync(path))
  if (process.platform === 'win32') {
    const gst = resolve('resources/gstreamer'), bin = join(gst, 'bin')
    const codec = lossless ? ['flacenc'] : mp3
      ? ['audioconvert', '!', 'audioresample', '!', 'audio/x-raw,channels=2,rate=44100', '!', 'mfmp3enc', 'bitrate=' + mp3 * 1000]
      : ['audioconvert', '!', 'audio/x-raw,channels=2', '!', 'avenc_aac', 'bitrate=' + aac * 1000, '!', 'aacparse', '!', 'mp4mux', 'faststart=true']
    execFileSync(join(bin, 'gst-launch-1.0.exe'), [
      '-q', 'filesrc', 'location=stereo.wav', '!', 'wavparse', '!', ...codec, '!', 'filesink', 'location=' + file
    ], { cwd: dir, windowsHide: true, env: {
      ...process.env, PATH: bin + ';' + process.env.PATH, GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
      GST_PLUGIN_PATH: '', GST_REGISTRY_FORK: 'no', GST_REGISTRY: join(dir, 'test-registry.bin')
    } })
  } else {
    const codec = lossless ? ['flac'] : mp3
      ? ['libmp3lame', '-ac', '2', '-ar', '44100', '-b:a', mp3 + 'k']
      : ['aac', '-ac', '2', '-b:a', aac + 'k', '-movflags', '+faststart']
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', 'stereo.wav', '-c:a', ...codec, file], { cwd: dir })
  }
  const data = readFileSync(join(dir, file))
  console.log('encoded fixture', suffix, data.length)
  if (lossless) {
    assert.equal(data.toString('ascii', 0, 4), 'fLaC')
    assert.ok(data.length > 32 * 1024 ** 2 && data.length <= 64 * 1024 ** 2)
  }
  return { data, suffix, type: lossless ? 'audio/flac' : mp3 ? 'audio/mpeg' : 'audio/mp4' }
}

// Keep provider RPCs offline but exercise real HTTP ranges, cancellation and
// decoder backpressure against a single generated file on a random local port.
export async function repeatFixture(dir, path, rate, options) {
  const { data, type, suffix } = encode(dir, path, rate, options)
  let reads = 0
  let failNext = false
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/720.' + suffix) return res.writeHead(404).end()
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    const start = Number(range?.[1] || 0)
    const end = Math.min(data.length - 1, Number(range?.[2] || data.length - 1))
    if (start > end) return res.writeHead(416).end()
    if (!start && end === data.length - 1) {
      reads++
      if (failNext) {
        failNext = false
        return res.writeHead(503).end()
      }
    }
    res.writeHead(range ? 206 : 200, {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      ...(range ? { 'Content-Range': 'bytes ' + start + '-' + end + '/' + data.length } : {})
    })
    res.end(data.subarray(start, end + 1))
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/720.' + suffix,
    reads: () => reads,
    failNextRead() {
      failNext = true
    },
    close() {
      server.close()
      server.closeAllConnections()
    }
  }
}
