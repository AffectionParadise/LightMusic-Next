// Optional local-only fixture for the source matrix. Keep the OS sound and
// all derived files on this computer. No media payload belongs in git.
import { execFileSync } from 'node:child_process'
import { readFileSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseFile } from 'music-metadata'
import assert from 'node:assert/strict'

export async function systemSound(profile) {
  const src = join(process.env.SystemRoot, 'Media', 'Windows Proximity Connection.wav')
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
  copyFileSync(src, join(profile, 'source.wav'))
  const { format } = await parseFile(join(profile, 'source.wav'))
  const duration = format.duration
  assert.ok(duration >= 1 && duration < 10)
  assert.equal(format.bitsPerSample, 16)
  const input = ['filesrc', 'location=source.wav', '!', 'wavparse', '!']
  const sink = (file) => ['filesink', 'location=' + file]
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
  const pcm = readFileSync(join(profile, 'source.pcm'))
  assert.ok(pcm.length && pcm.some(Boolean))
  assert.equal(pcm.length, format.numberOfSamples * format.numberOfChannels * 2)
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
    'local WAV',
    duration,
    format.sampleRate,
    format.numberOfChannels,
    pcm.length,
    'PCM bytes',
    'MP4',
    videoDuration
  )
  return { sound, clip, duration, videoDuration, verify }
}
