import { sampleRates, depths, nativeOptions, type OutputReopen } from '../../shared/output'
import type { listeningOptions } from '../../shared/listeningOptions'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
export { sampleRates, depths } from '../../shared/output'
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
  lowLatency = false,
  win32 = false,
  reuseRegistry = false
) {
  if (
    !sampleRates.includes(input) ||
    (rate !== 0 && !sampleRates.includes(rate)) ||
    !depths.includes(depth)
  )
    throw Error('Unsupported PCM format')
  const options = nativeOptions(device, quality, lowLatency, exclusive, win32)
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
        // 输出端只接收 PCM，冷启动扫描视频和解码插件可能耗尽格式协商时限。
        GST_PLUGIN_LOADING_WHITELIST: 'coreelements,audioconvert,audioresample,' + (win32 ? 'wasapi' : 'wasapi2'),
        GST_REGISTRY: join(cache, win32 ? 'shared-registry.bin' : 'output-registry.bin'),
        GST_REGISTRY_FORK: 'no',
        // 每次启动应用都先验证随包插件。只有本次运行已成功输出过，才略过同一目录的重复扫描。
        GST_REGISTRY_UPDATE: win32 && reuseRegistry ? 'no' : 'yes',
        // 标准错误中的通用打开失败无法区分设备短暂占用与失效，仅在独占协商时读取驱动警告。
        GST_DEBUG: exclusive && !fixture ? '0,wasapi2ringbuffer:2' : '0'
      }
    }
  )
}
// 两种 24 位布局精度相同。优先位深时先保留全部等价格式，再放宽位深，不增加候选。
function candidates(rate: number, depth: string, priority: typeof listeningOptions.outputPriority) {
  const formats = [depth]
  if (depth === 'S24LE') formats.push('S24_32LE')
  if (depth === 'S24_32LE') formats.push('S24LE')
  const rates = rate ? [rate, 0] : [0]
  const requested = () => rates.flatMap((hz) => formats.map((format) => ({ hz, format })))
  if (priority === 'depth' && rate && depth !== 'auto')
    return [...requested(), ...rates.map(hz => ({ hz, format: 'auto' }))]
  if (depth !== 'auto') formats.push('auto')
  return requested()
}

const pcmBytes = 4096
const handoffBlocks = 3

export class Output {
  openings = 0
  readonly reopens: OutputReopen[] = []
  // 只记最近一次交接的队列大小和结果，避免把设备标识带入诊断。
  handoff?: { queued: number; cancelledBytes?: number; status: 'waiting' | 'ready' | 'busy' | OutputReopen['reason'] }
  private lastSession?: number
  private stoppedBy: OutputReopen['reason'] = 'playback'
  private proc?: ReturnType<typeof sinkProcess>
  private ready = ''
  private primedBlocks = 0
  private recoveredSession?: number
  private sharedRegistryReady = false
  private pendingSession?: number
  private deferredWrites?: Uint8Array[]
  private identity = ''
  private watchdog?: ReturnType<typeof setTimeout>
  private releasing?: ReturnType<typeof sinkProcess>
  private afterRelease?: () => void
  // 只有来源解析器能移交未开始录音的输出。PCM 通信仍须新令牌，推送时重新核验所有格式字段。
  continueOpening(previous: number, next: number) {
    if (this.proc && this.pendingSession === undefined && this.lastSession === previous) this.lastSession = next
  }
  // 手动切换本地歌曲时只短暂保留端点。新媒体仍需等待新令牌的首块 PCM 核实实际路由。
  holdExclusive(previous: number, next: number) {
    const proc = this.proc
    if (!proc || !this.ready || this.lastSession !== previous || this.pendingSession !== undefined ||
        next !== previous + 1 || !proc.stdin.writable) return false
    const queued = proc.stdin.writableLength
    const pending = this.deferredWrites?.length ?? 0
    // 管道内仍最多排空三块。尚未写入的下一批可以在切歌时作废，更长的积压或真实背压仍重开。
    if (proc.stdin.writableCorked || proc.stdin.writableNeedDrain ||
        queued > handoffBlocks * pcmBytes || pending > handoffBlocks) {
      this.handoff = { queued, status: 'busy' }
      return false
    }
    this.deferredWrites = undefined
    this.handoff = { queued, status: 'waiting', ...(pending && { cancelledBytes: pending * pcmBytes }) }
    this.pendingSession = next
    // 正常时每 512 个采样帧就有一块。切歌中止或音频图销毁后不可一直占用设备。
    this.watchdog = setTimeout(() => {
      if (this.proc === proc && this.pendingSession === next) this.stop('timeout')
    }, 250)
    return true
  }
  stop(reason: OutputReopen['reason'] = 'playback') {
    clearTimeout(this.watchdog)
    this.afterRelease = undefined
    const proc = this.proc
    if (this.handoff?.status === 'waiting') this.handoff.status = reason
    this.ready = ''
    this.pendingSession = undefined
    this.deferredWrites = undefined
    this.proc = undefined
    this.identity = ''
    if (proc) {
      this.stoppedBy = reason
      // Windows 终止子进程后仍可能短暂占用端点。只唤起最后一次请求，期间切换设备或停止会撤销旧请求。
      if (proc.pid && proc.exitCode === null && proc.signalCode === null) {
        this.releasing = proc
        proc.once('close', () => {
          if (this.releasing !== proc) return
          this.releasing = undefined
          const resume = this.afterRelease
          this.afterRelease = undefined
          resume?.()
        })
      }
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
    lowLatency: boolean,
    priority: typeof listeningOptions.outputPriority = 'rate'
  ) {
    if (bytes.byteLength !== pcmBytes || !sampleRates.includes(input) ||
        ((this.proc || this.afterRelease) && this.lastSession !== undefined && session < this.lastSession)) return
    // 优先级只决定下一次协商的顺序，不应中断当前端点或影响无缝交接。
    const identity = [input, rate, depth, exclusive, device, quality, lowLatency].join('/')
    if (this.pendingSession !== undefined) {
      if (session < this.pendingSession) return
      if (session === this.pendingSession && exclusive && this.identity === identity && this.ready &&
          this.proc?.stdin.writable) {
        // 旧块写完前不确认新会话，也不追加任何数据。超时仍按最初的 250 毫秒释放端点。
        if (this.proc.stdin.writableLength) return
        clearTimeout(this.watchdog)
        this.pendingSession = undefined
        this.lastSession = session
        if (this.handoff) this.handoff.status = 'ready'
        // 等待输出确认期间播放器仍暂停。首块可能含前一首的尾部，只补静音，不能当新曲送出。
        this.proc.stdin.write(Buffer.alloc(pcmBytes))
        this.report(this.ready)
        return
      }
      this.stop('format')
    }
    if (this.lastSession !== session || this.identity !== identity) {
      this.stop('format')
      // 新歌通常使用独立 PCM 会话，仅统计同会话内重开，排除格式协商和重复停止。
      if (session === this.lastSession) {
        this.reopens.push({ at: Date.now(), reason: this.stoppedBy })
        if (this.reopens.length > 5) this.reopens.shift()
      }
      this.lastSession = session
      this.identity = identity
      this.openings++
      const choices = candidates(rate, depth, priority)
      let retriedBusy = false
      const fail = (reason: OutputReopen['reason'] = 'failure') => {
        // 交接期间旧管道已退出，下一块新令牌数据可正常重建，旧错误不能让新歌回退。
        const pending = this.pendingSession !== undefined
        this.stop(reason)
        if (!pending) this.fallback()
      }
      // 整个协商共用一个时限。管道关闭常先于能力诊断到达，等 close 后再读取完整标准错误。
      this.watchdog = setTimeout(() => fail('timeout'), 12000)
      const open = (index: number, win32 = false) => {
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
          lowLatency,
          win32,
          this.sharedRegistryReady
        ))
        this.primedBlocks = 0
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
          // 驱动释放可能比进程退出更晚。仅占用错误原样重试一次，与格式协商共用原时限。
          if (exclusive && !this.ready && !retriedBusy && /AUDCLNT_E_DEVICE_IN_USE|0x8889000a/i.test(diagnostic)) {
            retriedBusy = true
            open(index)
            return
          }
          // 普通共享优先使用随包的 Win32 管道。只有启动失败才用原管道复试同一端点和精度。
          // 已开始播放的设备断开仍由上层处理，避免静默换设备或重新送出旧块。
          if (!this.ready && win32) {
            this.sharedRegistryReady = false
            open(index)
          } else if (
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
            if (win32) this.sharedRegistryReady = true
            this.ready = 'WASAPI · ' + actual + ' Hz · ' + fmt
            clearTimeout(this.watchdog)
            this.report(this.ready)
          }
        })
      }
      const start = () => open(0, !exclusive && !lowLatency)
      if (this.releasing) this.afterRelease = start
      else start()
    }
    if (!this.ready) {
      // 写入系统管道的静音已不计入 writableLength。只给每次格式协商预填两块，
      // 避免冷启动期间的静音排到首段音乐前，导致设备已就绪却迟迟听不到声音。
      if (this.primedBlocks < 2 && this.proc?.stdin.writable && this.proc.stdin.writableLength < 2 * pcmBytes) {
        this.primedBlocks++
        this.proc.stdin.write(Buffer.alloc(pcmBytes))
      }
      return
    }
    const child = this.proc
    if (!child || !child.stdin.writable) return
    if (child.stdin.writableLength + (this.deferredWrites?.length ?? 0) * pcmBytes > input * 4) {
      this.stop('backpressure')
      // 主进程繁忙时一批迟到的采样可能同时到达。丢弃已失去时效的队列，先暂停媒体时钟。
      // 下一块仍由当前设置和令牌重新确认端点，同一会话再次堵塞才走原回退流程。
      if (!exclusive && !lowLatency && this.recoveredSession !== session) {
        this.recoveredSession = session
        this.report('')
      } else this.fallback()
      return
    }
    if (exclusive && !lowLatency) this.writeExclusive(child, bytes)
    else child.stdin.write(bytes)
  }
  // 主进程被抢占后多块 PCM 可能在一次事件循环内到达。只有即将写满交接预算时才安装完成回调，
  // 平时仍直接写入。旧歌未提交的块归本次写入所有，不能在同一管道接管新歌后再冲入端点。
  private writeExclusive(child: ReturnType<typeof sinkProcess>, bytes: Uint8Array) {
    if (this.deferredWrites) {
      this.deferredWrites.push(bytes)
      return
    }
    if (child.stdin.writableLength < (handoffBlocks - 1) * pcmBytes) {
      child.stdin.write(bytes)
      return
    }
    const waiting: Uint8Array[] = []
    this.deferredWrites = waiting
    child.stdin.write(bytes, error => {
      if (this.deferredWrites !== waiting) return
      this.deferredWrites = undefined
      if (error || child !== this.proc || !child.stdin.writable) return
      for (const block of waiting) this.writeExclusive(child, block)
    })
  }
}
