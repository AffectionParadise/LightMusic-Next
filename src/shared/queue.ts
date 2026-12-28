// 同一首歌在队列中可以出现多次，跨窗口按条目键定位。
export type Entry = { id: string; key: string }

export type QueueView = {
  version: number
  pins: string[]
  tail: string[]
  played: string[]
  upcoming: string[]
  next?: string
  previous?: string
  retire?: string
  once?: boolean
  failed: string[]
  canRedo: boolean
  undoLabel?: string
  saved?: string[]
}

export const queueActions = [
  'next',
  'pinLast',
  'tail',
  'release',
  'addLast',
  'before',
  'after',
  'remove',
  'keep',
  'dedupe',
  'reverse',
  'shuffle',
  'clear',
  'done',
  'skip',
  'once',
  'undo',
  'redo',
  'retry',
  'save',
  'restore',
  'forget'
] as const
export type QueueCommand = {
  type: 'queueEdit'
  action: (typeof queueActions)[number]
  keys?: string[]
  anchor?: string
  version?: number
  name?: string
}
