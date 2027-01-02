// 在隔离测试的主进程中安装。只提高本次 WASAPI2 独占管道的日志级别，不改变其他子进程的环境。
// 日志时间来自插件，读取管道的事件循环即使被抢占也不会放大两个设备请求之间的间隔。
export function watchExclusiveSink() {
  const proto = process.getBuiltinModule('node:child_process').ChildProcess.prototype
  const spawn = proto.spawn
  const outputs = []
  proto.spawn = function observe(options) {
    const args = options.args
    if (!args?.includes('wasapi2sink') || !args.includes('exclusive=true') || !args.includes('name=endpoint'))
      return spawn.call(this, options)
    const envPairs = options.envPairs.filter(value => !/^GST_DEBUG(?:_NO_COLOR)?=/i.test(value))
    envPairs.push('GST_DEBUG=0,wasapi2ringbuffer:6,audiobasesink:3', 'GST_DEBUG_NO_COLOR=1')
    const result = spawn.call(this, { ...options, envPairs })
    const data = { writes: 0, frames: 0, max: 0, over100: 0, jumps: 0, silent: 0, errors: 0, warnings: 0,
      firstSecondMax: 0, laterMax: 0, starts: 0, stops: 0, gaps: [] }
    outputs.push(data)
    let partial = '', previous, next, start, boundary = false
    this.stderr.on('data', bytes => {
      const lines = (partial + bytes.toString()).split(/\r?\n/)
      partial = lines.pop().slice(-2048)
      for (const line of lines) {
        if (/\bERROR\b/.test(line)) data.errors++
        if (/\bWARN\b/.test(line)) data.warnings++
        // 同一子进程也可能重新启动端点。记录两次写入之间的实际监视器启停，不把开管命令当作成功启动。
        if (line.includes('monitor timer')) {
          if (line.includes('Start monitor timer')) data.starts++
          else if (line.includes('Stop monitor timer')) data.stops++
          else continue
          boundary = true
          continue
        }
        if (line.includes('Buffer size:')) {
          const spec = /Buffer size: (\d+) frames, period: (\d+) frames, segsize: (\d+) bytes, segtotal: (\d+)/.exec(line)
          if (spec) [data.buffer, data.period, data.segmentBytes, data.segments] = spec.slice(1).map(Number)
        }
        if (!line.includes('gst_wasapi2_rbuf_process_write_exclusive')) continue
        if (line.includes('Staging buffer not filled')) data.silent++
        // 这里只证明 GetBuffer 成功，不能推断扬声器发声或整条音频链没有补零。
        const match = /^\s*(\d+):(\d+):(\d+\.\d+).*Writing (\d+) frames offset at (\d+)/.exec(line)
        if (!match) continue
        const now = Math.round((Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) * 1e6)
        const frames = Number(match[4]), offset = Number(match[5])
        start ??= now
        if (previous !== undefined) {
          const gap = (now - previous) / 1000
          // 起点取插件本次第一次成功申请缓冲的时刻。按间隔左端分段，仍计入整段最大值和次数。
          const afterMs = (previous - start) / 1000
          const part = afterMs < 1000 ? 'firstSecondMax' : 'laterMax'
          data[part] = Math.max(data[part], gap)
          if (gap > data.max) {
            data.max = gap
            data.peak = { afterMs, request: data.writes + 1 }
          }
          if (gap > 100) {
            data.over100++
            if (data.gaps.length < 12)
              data.gaps.push({ afterMs, request: data.writes + 1, gap, boundary, continuous: offset === next })
          }
          if (offset !== next) data.jumps++
        }
        data.writes++
        data.frames += frames
        boundary = false
        previous = now
        next = offset + frames
      }
    })
    return result
  }
  globalThis.foliumOutputs = outputs
}

// 只读取采集端口交给渲染线程时的时刻和音频图进度。曲目、采样内容和系统输入设备都不参与记录。
export function watchTapDelivery() {
  if (window !== window.top) return
  window.foliumTap = {}
  // 用单调时钟按秒取交付偏差的下界。线程短时阻塞后补发的批次不应算成持续的音频图滞后。
  // 原始最大间隔和首尾时钟仍各自记录，只有已结束的整秒参与下界对照。
  const clocks = new WeakMap()
  function observeClock(record, position) {
    const now = performance.now()
    let clock = clocks.get(record)
    if (!clock) {
      clock = { start: now, initial: position, second: 0, low: 0, high: 0, max: 0, advance: 0 }
      clocks.set(record, clock)
      record.drift = { windows: 0, steps: 0, totalMs: 0, delayed: [] }
    }
    const elapsed = now - clock.start
    const lag = Math.round(elapsed - (position - clock.initial))
    const second = Math.floor(elapsed / 1000)
    if (clock.second !== second) {
      const result = record.drift
      clock.base ??= clock.low
      const change = clock.low - (clock.previous ?? clock.low)
      result.totalMs = clock.low - clock.base
      result.windows++
      if (change >= 20) {
        result.steps++
        // 本秒下界首次整体抬高时，真正的迟到通常发生在前一秒的中途。保留相邻两段，不能直接认定因果。
        if (result.delayed.length < 16)
          result.delayed.push({ second: clock.second, change, spread: clock.high - clock.low,
            gap: Math.round(clock.max), graph: clock.advance, prior: clock.prior })
      }
      clock.previous = clock.low
      clock.prior = { second: clock.second, gap: Math.round(clock.max), graph: clock.advance }
      clock.second = second
      clock.low = clock.high = lag
      clock.max = clock.advance = 0
    }
    clock.low = Math.min(clock.low, lag)
    clock.high = Math.max(clock.high, lag)
    if (clock.last !== undefined && now - clock.last > clock.max) {
      clock.max = now - clock.last
      clock.advance = position - record.position
    }
    clock.last = now
  }
  window.AudioWorkletNode = new Proxy(window.AudioWorkletNode, {
    construct(target, args, receiver) {
      const node = Reflect.construct(target, args, receiver)
      if (args[1] === 'light-tap') {
        node.port.addEventListener('message', ({ data }) => {
          const record = window.foliumTap[data.token] ??= { count: 0, max: 0, over100: 0, gaps: [],
            baseMs: Math.round(node.context.baseLatency * 1000) }
          const now = Date.now(), position = Math.round(node.context.currentTime * 1000)
          observeClock(record, position)
          if (record.count) {
            const gap = now - record.last
            const returning = window.foliumReturn
            if (returning && returning.token === data.token) {
              // 只在返回目录的短窗口内记录时刻，保留跨过按键的首个间隔。
              if (!returning.tapTimes.length) returning.tapTimes.push(record.last)
              returning.tapTimes.push(now)
              returning.tapBlocks++
              if (gap > returning.tapMax) {
                returning.tapMax = gap
                returning.graphMs = position - record.position
              }
            }
            record.max = Math.max(record.max, gap)
            if (gap > 50) {
              const delay = { at: record.last, gap, graph: position - record.position }
              if (gap > 100) {
                record.over100++
                if (record.gaps.length < 12) record.gaps.push(delay)
              }
              window.foliumTrace?.tapDelay?.(delay)
            }
          }
          record.count++
          record.last = now
          record.position = position
        })
      }
      return node
    }
  })
}

// 从真实按键到目录首次可见和全部操作就位，分别记录动画帧回调。不能用自动化进程的等待时间代替。
export function watchStyleReturn({ token, count }) {
  const result = window.foliumReturn = { token, tapBlocks: 0, tapMax: 0, tapTimes: [], frameMax: 0 }
  window.addEventListener('keydown', function onKey(event) {
    if (event.key !== 'Escape' || event.isComposing) return
    window.removeEventListener('keydown', onKey, { capture: true })
    // 跨进程与收包时刻对齐用系统时间，帧间耗时仍用单调时钟。
    result.keyAt = Date.now()
    const start = performance.now()
    let last = start
    function sample() {
      const now = performance.now()
      result.frameMax = Math.max(result.frameMax, Math.round(now - last))
      last = now
      const cards = document.querySelectorAll('.styles [data-edit]').length
      if (cards && result.firstMs === undefined) {
        result.firstAt = Date.now()
        result.firstMs = Math.round(now - start)
        result.firstCards = cards
      }
      if (cards === count) {
        result.completeAt = cards === result.firstCards ? result.firstAt : Date.now()
        result.completeMs = Math.round(now - start)
      } else if (now - start < 12000) requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  }, { capture: true })
}
