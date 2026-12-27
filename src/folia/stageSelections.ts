// A wheel or keyboard burst can select several GPU scenes before one paints.
// Keep media anchors on the live clock. Only combine new style requests for
// the same song, keeping the latest partial timeline and all final settings.
type StageConfig = {
  mode: string
  seed?: string
  lines?: unknown[]
  animateStyleSwitch?: boolean
}

export function stageSelections<T extends StageConfig>(apply: (config: T) => void) {
  let shown: string | undefined
  let song: string | undefined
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
    apply(config)
  }
  return {
    select(next: T) {
      const now = performance.now()
      const changed = (pending?.mode ?? shown) !== next.mode
      const burst = now - changedAt < 150
      if (changed) changedAt = now
      // The host sends lines only once for a given timeline. Never inherit a
      // previous song's lines, and keep an explicit [] when lyrics disappear.
      if (next.lines === undefined && pending?.lines && next.seed === pending.seed)
        next = { ...next, lines: pending.lines }
      if (!next.animateStyleSwitch || song !== next.seed || shown === undefined || next.mode === shown ||
          (!pending && !burst)) {
        commit(next)
        return
      }
      pending = next
      // Bound the wait even if a held key never settles. Parameters that
      // arrive during the wait update the pending scene without extending it.
      timer ??= setTimeout(() => {
        if (pending) commit(pending)
      }, 72)
    },
    cancel
  }
}
