import { nativeOptions } from '../../shared/output'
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
      windowsHide: true,
      cwd: cache,
      env: {
        ...process.env,
        PATH: bin + ';' + process.env.PATH,
        GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
        GST_PLUGIN_PATH: '',
        GST_REGISTRY: join(cache, 'output-registry.bin'),
        GST_REGISTRY_FORK: 'no',
        GST_DEBUG: '0'
      }
    }
  )
}
export class Output {
  openings = 0
  private proc?: ReturnType<typeof sinkProcess>
  private ready = false
  private identity = ''
  private watchdog?: ReturnType<typeof setTimeout>
  stop() {
    clearTimeout(this.watchdog)
    const proc = this.proc
    this.ready = false
    this.proc = undefined
    this.identity = ''
    if (proc) {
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
    const identity = [session, input, rate, depth, exclusive, device, quality, lowLatency].join('/')
    if (this.identity !== identity) {
      this.stop()
      this.identity = identity
      this.openings++
      const proc = (this.proc = sinkProcess(
        this.root,
        this.cache,
        input,
        rate,
        depth,
        exclusive,
        false,
        device,
        quality,
        lowLatency
      ))
      const fail = () => {
        if (proc === this.proc) {
          this.stop()
          this.fallback()
        }
      }
      this.watchdog = setTimeout(fail, 12000)
      proc.on('exit', fail)
      proc.on('error', fail)
      proc.stdin.on('error', fail)
      proc.stderr.on('data', (b) => {
        if (process.env.LIGHTMUSIC_TEST_OUTPUT === '1') console.error('WASAPI', b.toString().slice(0, 100))
      })
      let log = ''
      proc.stdout.on('data', (b) => {
        if (this.proc !== proc) return
        log = (log + b.toString()).slice(-8192)
        const line = log.split(/\r?\n/).find((l) => l.includes(':endpoint.GstPad:sink: caps = audio/x-raw'))
        const fmt = line?.match(/format=\(string\)([A-Za-z0-9_]+)/)?.[1]
        const hz = line?.match(/rate=\(int\)(\d+)/)?.[1]
        if (fmt && hz) {
          this.ready = true
          clearTimeout(this.watchdog)
          this.report('WASAPI · ' + hz + ' Hz · ' + fmt)
          log = ''
        }
      })
    }
    if (!this.ready) {
      if (this.proc && this.proc.stdin.writable && this.proc.stdin.writableLength < 8192)
        this.proc.stdin.write(Buffer.alloc(4096))
      return
    }
    const child = this.proc
    if (!child || !child.stdin.writable) return
    if (child.stdin.writableLength > input * 4) {
      this.stop()
      this.fallback()
      return
    }
    child.stdin.write(bytes)
  }
}
