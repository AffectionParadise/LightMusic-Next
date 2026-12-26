import { nativeOptions, type OutputReopen } from '../../shared/output'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
export const sampleRates = [44100, 48000, 88200, 96000, 192000]
export const depths = ['auto', 'S16LE', 'S24LE', 'S24_32LE', 'S32LE', 'F32LE']
export function sinkProcess(
  root: string,
  cache: string,
  input: number,
  rate: number,
  depth: string,
  exclusive: boolean,
  fixture = false,
  device = '',
  quality = 4,
  lowLatency = false
) {
  if (
    !sampleRates.includes(input) ||
    (rate !== 0 && !sampleRates.includes(rate)) ||
    !depths.includes(depth)
  )
    throw Error('Unsupported PCM format')
  const options = nativeOptions(device, quality, lowLatency, exclusive)
  const gst = join(root, 'gstreamer'),
    bin = join(gst, 'bin')
  const out = ['audio/x-raw', 'channels=2']
  if (rate) out.push('rate=' + rate)
  if (depth !== 'auto') out.push('format=' + depth)
  return spawn(
    join(bin, 'gst-launch-1.0.exe'),
    [
      '-v',
      'fdsrc',
      'fd=0',
      'blocksize=4096',
      '!',
      'audio/x-raw,format=F32LE,layout=interleaved,channels=2,rate=' + input,
      '!',
      'audioconvert',
      '!',
      'audioresample',
      options.resample,
      '!',
      out.join(','),
      '!',
      ...(fixture ? ['filesink', 'location=converted.pcm'] : options.sink),
      'name=endpoint',
      'sync=false'
    ],
    {
      detached: process.platform === 'win32',
      windowsHide: true,
      cwd: cache,
      env: {
        ...process.env,
        PATH: bin + ';' + process.env.PATH,
        GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
        GST_PLUGIN_PATH: '',
        // The sink only receives PCM. Scanning video and decoder plugins on
        // a cold start can consume the entire format negotiation deadline.
        GST_PLUGIN_LOADING_WHITELIST: 'coreelements,audioconvert,audioresample,wasapi2',
        GST_REGISTRY: join(cache, 'output-registry.bin'),
        GST_REGISTRY_FORK: 'no',
        GST_DEBUG: '0'
      }
    }
  )
}
// Try the exact request first. Both 24-bit layouts carry the same precision.
// Relax the format before the sample rate, keeping the endpoint and mode.
function candidates(rate: number, depth: string) {
  const formats = [depth]
  if (depth === 'S24LE') formats.push('S24_32LE')
  if (depth === 'S24_32LE') formats.push('S24LE')
  if (depth !== 'auto') formats.push('auto')
  return (rate ? [rate, 0] : [0]).flatMap((hz) => formats.map((format) => ({ hz, format })))
}

export class Output {
  openings = 0
  readonly reopens: OutputReopen[] = []
  private lastSession?: number
  private stoppedBy: OutputReopen['reason'] = 'playback'
  private proc?: ReturnType<typeof sinkProcess>
  private ready = false
  private identity = ''
  private watchdog?: ReturnType<typeof setTimeout>
  // Only the source resolver can transfer an unstarted recording's output.
  // PCM IPC still requires the new token, and push rechecks every format field.
  continueOpening(previous: number, next: number) {
    if (this.proc && this.lastSession === previous) this.lastSession = next
  }
  stop(reason: OutputReopen['reason'] = 'playback') {
    clearTimeout(this.watchdog)
    const proc = this.proc
    this.ready = false
    this.proc = undefined
    this.identity = ''
    if (proc) {
      this.stoppedBy = reason
      proc.stdin.destroy()
      proc.kill()
    }
  }
  constructor(
    private root: string,
    private cache: string,
    private fallback: () => void,
    private report: (info: string) => void
  ) {}
  push(
    session: number,
    input: number,
    rate: number,
    depth: string,
    exclusive: boolean,
    bytes: Uint8Array,
    device: string,
    quality: number,
    lowLatency: boolean
  ) {
    if (bytes.byteLength !== 4096 || !sampleRates.includes(input)) return
    const identity = [input, rate, depth, exclusive, device, quality, lowLatency].join('/')
    if (this.lastSession !== session || this.identity !== identity) {
      this.stop('format')
      // A new song normally has its own PCM session. Count only reopens
      // within one session, not format negotiation or repeated stop calls.
      if (session === this.lastSession) {
        this.reopens.push({ at: Date.now(), reason: this.stoppedBy })
        if (this.reopens.length > 5) this.reopens.shift()
      }
      this.lastSession = session
      this.identity = identity
      this.openings++
      const choices = candidates(rate, depth)
      const fail = (reason: OutputReopen['reason'] = 'failure') => {
        this.stop(reason)
        this.fallback()
      }
      // One deadline for the entire negotiation. A closed pipe often arrives
      // before the caps diagnostic. Wait for close to drain stderr first.
      this.watchdog = setTimeout(() => fail('timeout'), 12000)
      const open = (index: number) => {
        const { hz, format } = choices[index]
        const proc = (this.proc = sinkProcess(
          this.root,
          this.cache,
          input,
          hz,
          format,
          exclusive,
          false,
          device,
          quality,
          lowLatency
        ))
        let diagnostic = ''
        let log = ''
        proc.on('error', () => {
          if (proc === this.proc) fail()
        })
        proc.stdin.on('error', () => {
          if (proc === this.proc && this.ready) fail()
        })
        proc.on('close', () => {
          if (proc !== this.proc) return
          if (
            !this.ready &&
            index + 1 < choices.length &&
            /gst_capsfilter_prepare_buf|not-negotiated|could not link .*caps/i.test(diagnostic)
          ) {
            open(index + 1)
          } else fail()
        })
        proc.stderr.on('data', (b) => {
          if (proc !== this.proc) return
          if (!this.ready) diagnostic = (diagnostic + b.toString()).slice(-8192)
          if (process.env.LIGHTMUSIC_TEST_OUTPUT === '1') console.error('WASAPI', b.toString().slice(0, 100))
        })
        proc.stdout.on('data', (b) => {
          if (this.proc !== proc || this.ready) return
          const lines = (log + b.toString()).split(/\r?\n/)
          log = lines.pop()!.slice(-8192)
          const line = lines.find((l) => l.includes(':endpoint.GstPad:sink: caps = audio/x-raw'))
          const fmt = line?.match(/format=\(string\)([A-Za-z0-9_]+)/)?.[1]
          const actual = line?.match(/rate=\(int\)(\d+)/)?.[1]
          if (fmt && actual) {
            this.ready = true
            clearTimeout(this.watchdog)
            this.report('WASAPI · ' + actual + ' Hz · ' + fmt)
          }
        })
      }
      open(0)
    }
    if (!this.ready) {
      if (this.proc && this.proc.stdin.writable && this.proc.stdin.writableLength < 8192)
        this.proc.stdin.write(Buffer.alloc(4096))
      return
    }
    const child = this.proc
    if (!child || !child.stdin.writable) return
    if (child.stdin.writableLength > input * 4) {
      this.stop('backpressure')
      this.fallback()
      return
    }
    child.stdin.write(bytes)
  }
}
