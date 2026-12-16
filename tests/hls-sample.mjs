import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
export function sample(dir) {
  const gst = resolve('resources/gstreamer')
  const bin = join(gst, 'bin')
  execFileSync(
    join(bin, 'gst-launch-1.0.exe'),
    [
      '-q',
      'videotestsrc',
      'pattern=ball',
      'num-buffers=150',
      '!',
      'video/x-raw,format=I420,width=320,height=192,framerate=25/1',
      '!',
      'openh264enc',
      'gop-size=25',
      '!',
      'h264parse',
      '!',
      'mp4mux',
      'fragment-duration=1000',
      '!',
      'filesink',
      'location=sample.mp4'
    ],
    {
      cwd: dir,
      windowsHide: true,
      timeout: 20000,
      env: {
        ...process.env,
        PATH: bin + ';' + process.env.PATH,
        GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
        GST_REGISTRY_FORK: 'no',
        GST_PLUGIN_PATH: '',
        GST_REGISTRY: join(dir, 'fixture.bin'),
        GST_PLUGIN_SCANNER: join(gst, 'libexec/gstreamer-1.0/gst-plugin-scanner.exe')
      }
    }
  )
  const b = readFileSync(join(dir, 'sample.mp4'))
  const pos = b.indexOf('moof') - 4
  assert.ok(pos > 0)
  writeFileSync(join(dir, 'init.mp4'), b.subarray(0, pos))
  writeFileSync(join(dir, 'clip.m4s'), b.subarray(pos))
  const file = join(dir, 'stream.m3u8')
  writeFileSync(
    file,
    '#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:6,\nclip.m4s\n#EXT-X-ENDLIST\n'
  )
  return file
}
