type Operation = 'replace' | 'append' | 'command' | 'likeStatus'
export type AccountTask = {
  kind: Operation
  version: number
}

// 前台操作替换列表时，确认框和身份查询失效。续页只淘汰旧的分页回调，不撤销同页确认。
export class AccountVisit {
  private active?: AccountTask
  private sequence = 0
  private epoch = 0
  private inspection = 0
  continuation?: string

  get version() {
    return this.epoch
  }

  get foreground() {
    return !!this.active && this.active.kind !== 'append'
  }

  get running() {
    return !!this.active
  }

  start(kind: Operation): AccountTask | undefined {
    if (this.active && (kind === 'append' ||
      (this.foreground && (this.active.kind === 'command' || kind !== 'replace'))))
      return
    this.sequence++
    if (kind !== 'append') {
      this.epoch++
      if (kind !== 'likeStatus') this.continuation = undefined
    }
    this.active = { kind, version: this.epoch }
    return this.active
  }

  owns(task: AccountTask) {
    return this.active === task
  }

  finish(task: AccountTask) {
    if (!this.owns(task)) return false
    this.active = undefined
    return true
  }

  cancel() {
    this.active = undefined
    this.continuation = undefined
    this.sequence++
    this.epoch++
  }

  // 原生视频窗口创建可能迟到，只有最近一次查看详情的回退可以切换页面。
  inspect() {
    const current = ++this.inspection
    const visit = this.epoch
    return () => visit === this.epoch && current === this.inspection
  }

  // 断开观察器前已进入事件队列的回调仍可能触发。一次成功续页后不能重复加载同一页。
  nextPage(load: () => void) {
    const at = this.sequence
    return () => {
      if (at === this.sequence && !this.running) load()
    }
  }
}
