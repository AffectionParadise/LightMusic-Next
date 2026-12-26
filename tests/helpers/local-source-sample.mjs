// Optional Windows fixtures for the source matrix. Keep the OS sound and
// all derived files on this computer. No media payload belongs in git.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, copyFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import assert from 'node:assert/strict'

// Karol J. Piczak, ESC-10 (CC BY 3.0), derived from nfrae's rose_bark.wav (CC0).
// https://github.com/karolpiczak/ESC-50/blob/33c8ce9eb2cf0b1c2f8bcf322eb349b6be34dbb6/LICENSE
// https://creativecommons.org/licenses/by/3.0/ — transcode the entire clip to FLAC / AAC.
async function fetchBark() {
  const response = await fetch(
    'https://cdn.jsdelivr.net/gh/karolpiczak/ESC-50@33c8ce9eb2cf0b1c2f8bcf322eb349b6be34dbb6/audio/1-100032-A-0.wav',
    { credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000) }
  )
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type')?.split(';')[0], 'audio/wav')
  const bytes = Buffer.alloc(441044)
  let offset = 0
  for await (const chunk of response.body) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  assert.equal(offset, bytes.length)
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    'f40a849a2375c8c63312a73dd2dd6c74007301fcc21b4be2ece29a642831e3d8'
  )
  console.log('ESC-10 cdn.jsdelivr.net', response.status, offset, 'verified')
  return bytes
}

export async function systemSound(profile, online = false) {
  const wav = join(profile, 'source.wav')
  if (online) writeFileSync(wav, await fetchBark())
  else copyFileSync(join(process.env.SystemRoot, 'Media', 'Windows Proximity Connection.wav'), wav)
  const gst = resolve('resources/gstreamer')
  const bin = join(gst, 'bin')
  const run = (...args) =>
    execFileSync(join(bin, 'gst-launch-1.0.exe'), ['-q', ...args], {
      cwd: profile,
      windowsHide: true,
      timeout: 20000,
      env: {
        ...process.env,
        PATH: bin + ';' + process.env.PATH,
        GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
        GST_PLUGIN_PATH: '',
        GST_REGISTRY_FORK: 'no',
        GST_REGISTRY: join(profile, 'licensed-registry.bin')
      }
    })
  const { format } = await parseFile(wav)
  const duration = format.duration
  assert.ok(duration >= 1 && duration < 10)
  assert.equal(format.bitsPerSample, 16)
  const input = ['filesrc', 'location=source.wav', '!', 'wavparse', '!']
  const sink = (file) => ['filesink', 'location=' + file]
  const encodeAudio = () =>
    run(
      ...input,
      'tee',
      'name=s',
      '!',
      'queue',
      '!',
      ...sink('source.pcm'),
      's.',
      '!',
      'queue',
      '!',
      'flacenc',
      '!',
      ...sink('source.flac')
    )
  encodeAudio()
  const pcm = readFileSync(join(profile, 'source.pcm'))
  assert.ok(pcm.length && pcm.some(Boolean))
  assert.equal(pcm.length, format.numberOfSamples * format.numberOfChannels * 2)
  const encodeVideo = () =>
    run(
      'videotestsrc',
      'pattern=ball',
      'num-buffers=' + Math.ceil(duration * 25),
      '!',
      'video/x-raw,format=I420,width=320,height=192,framerate=25/1',
      '!',
      'openh264enc',
      '!',
      'h264parse',
      '!',
      'queue',
      '!',
      'mp4mux',
      'name=mux',
      'faststart=true',
      '!',
      ...sink('with-audio.mp4'),
      ...input,
      'audioconvert',
      '!',
      'audioresample',
      '!',
      'audio/x-raw,rate=48000',
      '!',
      'avenc_aac',
      '!',
      'aacparse',
      '!',
      'queue',
      '!',
      'mux.'
    )
  encodeVideo()
  const movie = await parseFile(join(profile, 'with-audio.mp4'))
  assert.ok(movie.format.hasAudio && movie.format.hasVideo)
  const demux = (input, stem) =>
    run(
      'filesrc',
      'location=' + input,
      '!',
      'qtdemux',
      'name=d',
      'd.audio_0',
      '!',
      'queue',
      '!',
      'aacparse',
      '!',
      'avdec_aac',
      '!',
      'audioconvert',
      '!',
      'audio/x-raw,format=S16LE',
      '!',
      ...sink(stem + '.pcm'),
      'd.video_0',
      '!',
      'queue',
      '!',
      'h264parse',
      '!',
      ...sink(stem + '.h264')
    )
  demux('with-audio.mp4', 'track')
  const videoData = readFileSync(join(profile, 'track.h264'))
  assert.ok(videoData.length > 0)
  const track = readFileSync(join(profile, 'track.pcm'))
  const videoDuration = track.length / 48000 / format.numberOfChannels / 2
  assert.ok(track.some(Boolean) && Math.abs(videoDuration - duration) < 0.12)
  const clip = readFileSync(join(profile, 'with-audio.mp4'))
  const sound = readFileSync(join(profile, 'source.flac'))
  const verify = (path, video) => {
    if (video) {
      copyFileSync(path, join(profile, 'saved.mp4'))
      demux('saved.mp4', 'check')
      const actual = readFileSync(join(profile, 'check.pcm'))
      assert.ok(actual.equals(track), 'decoded AAC differs from original MP4 audio')
      assert.ok(
        readFileSync(join(profile, 'check.h264')).equals(videoData),
        'H264 stream differs from original MP4 video'
      )
      console.log(
        'verified video',
        videoData.length,
        'audio PCM',
        actual.length,
        'tagged',
        !readFileSync(path).equals(clip)
      )
      return actual.length / 48000 / format.numberOfChannels / 2
    } else {
      copyFileSync(path, join(profile, 'saved.flac'))
      run('filesrc', 'location=saved.flac', '!', 'flacparse', '!', 'flacdec', '!', ...sink('saved.pcm'))
      assert.ok(
        readFileSync(join(profile, 'saved.pcm')).equals(pcm),
        'decoded PCM differs from original WAV'
      )
    }
  }
  console.log(
    online ? 'ESC-10 reference WAV' : 'local WAV',
    duration,
    format.sampleRate,
    format.numberOfChannels,
    pcm.length,
    'PCM bytes',
    'MP4',
    videoDuration
  )
  const transfer = async (video) => {
    const bytes = await fetchBark()
    writeFileSync(wav, bytes)
    if (video) encodeVideo()
    else encodeAudio()
    return readFileSync(join(profile, video ? 'with-audio.mp4' : 'source.flac'))
  }
  return { sound, clip, duration, videoDuration, verify, transfer: online ? transfer : undefined }
}
