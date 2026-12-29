type QuitActions = {
  isExiting: () => boolean
  stop: () => void
  save: () => Promise<unknown> | undefined
  saved: () => void
  quit: () => void
}

// 停止新请求和保存不是同一阶段。保存期间重复退出仍须拦截，最后一次退出直接放行。
export function beforeQuit({ isExiting, stop, save, saved, quit }: QuitActions) {
  let saving = false
  return (event: { preventDefault: () => void }) => {
    if (saving) return event.preventDefault()
    if (isExiting()) return
    saving = true
    stop()
    const pending = save()
    if (!pending) {
      saving = false
      return
    }
    event.preventDefault()
    void pending
      .then(saved, () => {
        console.error('无法保存曲库，请检查磁盘空间与写入权限')
      })
      .finally(() => {
        saving = false
        quit()
      })
  }
}
