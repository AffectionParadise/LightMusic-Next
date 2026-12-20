import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
export function flacFixture(profile, buffers = 180) {
  const gst = resolve('resources/gstreamer'),
    bin = join(gst, 'bin')
  if (process.platform !== 'win32') {
    // Same PCM frequency, length, channel count and sample format as the Windows GStreamer fixture.
    execFileSync(
      'ffmpeg',
      [
        '-nostdin',
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:sample_rate=44100',
        '-ac',
        '2',
        '-af',
        'atrim=end_sample=' + buffers * 1024,
        '-sample_fmt',
        's16',
        '-c:a',
        'flac',
        'fixture.flac'
      ],
      { cwd: profile, timeout: 20000 }
    )
  } else
    execFileSync(
      join(bin, 'gst-launch-1.0.exe'),
      [
        '-q',
        'audiotestsrc',
        'wave=sine',
        'freq=440',
        'num-buffers=' + buffers,
        '!',
        'audioconvert',
        '!',
        'audio/x-raw,rate=44100,channels=2,format=S16LE',
        '!',
        'flacenc',
        '!',
        'filesink',
        'location=fixture.flac'
      ],
      {
        cwd: profile,
        windowsHide: true,
        timeout: 20000,
        env: {
          ...process.env,
          PATH: bin + ';' + process.env.PATH,
          GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
          GST_PLUGIN_PATH: '',
          GST_REGISTRY_FORK: 'no',
          GST_REGISTRY: join(profile, 'test-registry.bin')
        }
      }
    )
  const example = readFileSync(join(profile, 'fixture.flac'))
  assert.equal(example.toString('ascii', 0, 4), 'fLaC')
  return example
}
