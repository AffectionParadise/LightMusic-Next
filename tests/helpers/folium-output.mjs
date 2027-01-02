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
    const data = { writes: 0, frames: 0, max: 0, over100: 0, jumps: 0, silent: 0, errors: 0, warnings: 0 }
    outputs.push(data)
    let partial = '', previous, next
    this.stderr.on('data', bytes => {
      const lines = (partial + bytes.toString()).split(/\r?\n/)
      partial = lines.pop().slice(-2048)
      for (const line of lines) {
        if (/\bERROR\b/.test(line)) data.errors++
        if (/\bWARN\b/.test(line)) data.warnings++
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
        if (previous !== undefined) {
          const gap = (now - previous) / 1000
          data.max = Math.max(data.max, gap)
          if (gap > 100) data.over100++
          if (offset !== next) data.jumps++
        }
        data.writes++
        data.frames += frames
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
  window.AudioWorkletNode = new Proxy(window.AudioWorkletNode, {
    construct(target, args, receiver) {
      const node = Reflect.construct(target, args, receiver)
      if (args[1] === 'light-tap') {
        node.port.addEventListener('message', ({ data }) => {
          const record = window.foliumTap[data.token] ??= { count: 0, max: 0, over100: 0, gaps: [] }
          const now = Date.now(), position = Math.round(node.context.currentTime * 1000)
          if (record.count) {
            const gap = now - record.last
            record.max = Math.max(record.max, gap)
            if (gap > 100) {
              record.over100++
              if (record.gaps.length < 12)
                record.gaps.push({ at: record.last, gap, graph: position - record.position })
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
