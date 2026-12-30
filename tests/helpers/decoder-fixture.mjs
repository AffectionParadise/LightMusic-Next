import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// 使用同一份本地测试音，分别走媒体直读、AIFF 转 PCM 或分片 HLS。
export function decoderFixture(dir, format, duration, rate) {
  if (format === 'wav') return 'tone.wav'
  const gst = resolve('resources/gstreamer'),
    bin = join(gst, 'bin')
  const convert = (extra) =>
    execFileSync(
      join(bin, 'gst-launch-1.0.exe'),
      [
        '-q',
        'filesrc',
        'location=tone.wav',
        '!',
        'wavparse',
        '!',
        'audioconvert',
        '!',
        ...extra.split(' ')
      ],
      {
        windowsHide: true,
        cwd: dir,
        timeout: 35000,
        env: {
          ...process.env,
          PATH: bin + ';' + process.env.PATH,
          GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
          GST_PLUGIN_PATH: '',
          GST_REGISTRY_FORK: 'no',
          GST_REGISTRY: join(dir, 'gen.bin')
        }
      }
    )
  if (format === 'pcm') {
    convert('aiffmux ! filesink location=tone.aiff')
    return 'tone.aiff'
  }
  convert(
    'avenc_aac bitrate=256000 ! aacparse ! mp4mux fragment-duration=1000 ! filesink location=tone.mp4'
  )
  const data = readFileSync(join(dir, 'tone.mp4')),
    cuts = []
  for (let i = 0; i + 8 <= data.length;) {
    const size = data.readUInt32BE(i)
    assert.ok(size >= 8)
    if (data.toString('ascii', i + 4, i + 8) === 'moof') cuts.push(i)
    i += size
  }
  assert.ok(cuts.length >= 10)
  writeFileSync(join(dir, 'init.mp4'), data.subarray(0, cuts[0]))
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    '#EXT-X-TARGETDURATION:2',
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-MAP:URI="init.mp4"'
  ]
  const part = (Math.floor(rate / 1024) * 1024) / rate
  for (const [i, start] of cuts.entries()) {
    const name = i + '.m4s'
    writeFileSync(join(dir, name), data.subarray(start, cuts[i + 1]))
    lines.push('#EXTINF:' + (i === cuts.length - 1 ? duration + 1024 / rate - part * i : part) + ',', name)
  }
  writeFileSync(join(dir, 'tone.m3u8'), [...lines, '#EXT-X-ENDLIST', ''].join('\n'))
  return 'tone.m3u8'
}
