import { useEffect, useState, type ComponentType } from 'react'
import { BusyIcon } from './BusyIcon'

// 多个详情页共用模块加载，但各自保留导航状态。切走后不回写，失败时允许原地重试。
export function deferredPage<P extends { en: boolean }>(load: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | undefined
  let pending: Promise<ComponentType<P>> | undefined
  return function Page(props: P) {
    const [View, show] = useState(() => ready)
    const [failed, fail] = useState(false)
    useEffect(() => {
      if (View || failed) return
      let mounted = true
      pending ??= load().then(page => (ready = page)).finally(() => { pending = undefined })
      void pending.then(page => {
        if (mounted) show(() => page)
      }, () => {
        if (mounted) fail(true)
      })
      return () => { mounted = false }
    }, [View, failed])
    if (View) return <View {...props} />
    return (
      <div className="empty" role="status">
        {failed ? <button type="button" className="pill" onClick={() => fail(false)}>
          {props.en ? 'Retry opening page' : '重新加载页面'}
        </button> : <><BusyIcon />{props.en ? 'Loading…' : '加载中…'}</>}
      </div>
    )
  }
}
