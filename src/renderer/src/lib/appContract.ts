import type { Command, Prefs, State } from '../../../shared/model'

// 共享控件和业务页面依赖这组渲染端操作。窗口订阅和具体命令由应用入口装配。
export type Send = (c: Command) => void
export type Shared = {
  s: State
  en: boolean
  send: Send
  set: (p: Partial<Prefs>) => void
  open: (name: string) => void
}
