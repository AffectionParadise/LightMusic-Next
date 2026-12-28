// 解码器可能在切歌时复用，也可能由预载元素接管。使用播放会话标识每份区间快照。
const events = ['progress', 'loadedmetadata', 'durationchange', 'seeked', 'suspend', 'emptied', 'error']
const listeners = new Set<() => void>()
let snapshot: { session: number; ranges: TimeRanges } | undefined
let current: HTMLMediaElement | undefined
let token = -1

export function bufferedAhead(ranges: TimeRanges, time: number) {
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= time && time < ranges.end(i)) return ranges.end(i) - time
  }
  return 0
}

function sameRanges(a: TimeRanges, b: TimeRanges) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a.start(i) !== b.start(i) || a.end(i) !== b.end(i)) return false
  }
  return true
}

function publish(ranges?: TimeRanges) {
  if (!ranges?.length) {
    if (!snapshot) return
    snapshot = undefined
  } else {
    if (snapshot?.session === token && sameRanges(snapshot.ranges, ranges)) return
    snapshot = { session: token, ranges }
  }
  for (const listener of listeners) listener()
}

function refresh() {
  publish(current?.readyState && !current.error ? current.buffered : undefined)
}

export const seekBuffer = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  read: () => snapshot,
  bind(session: number, element?: HTMLMediaElement) {
    if (current !== element) {
      for (const event of events) {
        current?.removeEventListener(event, refresh)
        element?.addEventListener(event, refresh)
      }
      current = element
    }
    token = session
    // 同步清除上一首的区间，不等异步 emptied，也不依赖暂停后停止的播放时钟。
    refresh()
  },
  sample(element: HTMLMediaElement) {
    const ranges = element.buffered
    // 快速下载时两次 progress 之间可能已到达文件末尾。复用播放时钟的读取结果。
    if (element === current && !element.error && element.networkState === element.NETWORK_LOADING)
      publish(ranges)
    return bufferedAhead(ranges, element.currentTime)
  }
}
