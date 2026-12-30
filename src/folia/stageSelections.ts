// 滚轮或连按可能在绘制前选中多个 GPU 场景。保留实时媒体锚点，仅合并同一首歌的样式请求，
// 并保留最新局部时间轴和最终设置。
type StageConfig = {
  mode: string
  seed?: string
  session?: number
  lines?: unknown[]
  captions?: unknown[] | null
  animateStyleSwitch?: boolean
}

export function stageSelections<T extends StageConfig>(apply: (config: T) => void) {
  let shown: string | undefined
  let song: string | undefined
  let session: number | undefined
  let changedAt = -Infinity
  let pending: T | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const cancel = () => {
    clearTimeout(timer)
    timer = undefined
    pending = undefined
  }
  const commit = (config: T) => {
    cancel()
    shown = config.mode
    song = config.seed
    session = config.session
    apply(config)
  }
  return {
    select(next: T) {
      const now = performance.now()
      const changed = (pending?.mode ?? shown) !== next.mode
      const burst = now - changedAt < 150
      if (changed) changedAt = now
      // 宿主对同一时间轴只发送一次歌词。禁止继承上一首的内容，歌词消失时保留显式空数组。
      if (next.lines === undefined && pending?.lines && next.seed === pending.seed && next.session === pending.session)
        next = { ...next, lines: pending.lines, ...(pending.captions !== undefined && { captions: pending.captions }) }
      if (!next.animateStyleSwitch || song !== next.seed || session !== next.session || shown === undefined || next.mode === shown ||
          (!pending && !burst)) {
        commit(next)
        return
      }
      pending = next
      // 持续按键时也须限制等待时长。等待期间只更新待载场景的参数，不延后截止时间。
      timer ??= setTimeout(() => {
        if (pending) commit(pending)
      }, 72)
    },
    cancel
  }
}
