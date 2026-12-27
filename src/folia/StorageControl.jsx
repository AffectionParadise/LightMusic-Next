import React, { useEffect, useState } from 'react'
import { Row, Button } from '@/components/modal/settings/kit'

export function StorageControl({ en, store, cache = false }) {
  const [size, setSize] = useState()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [revision, refresh] = useState(0)
  const name = cache ? (en ? 'Mod cache' : '模组缓存') : (en ? 'Mod data' : '模组数据')
  useEffect(() => {
    let live = true
    const update = () => store.size().then(n => { if (live) setSize(n) }, () => { if (live) setSize(-1) })
    void update()
    window.addEventListener('focus', update)
    return () => {
      live = false
      window.removeEventListener('focus', update)
    }
  }, [store, revision])
  const prompt = en ? 'Clear' : '清除'
  const action = size < 0 ? (en ? 'Retry' : '重试') : confirm ? (en ? 'Confirm' : '确认清除') : prompt
  return (
    <Row label={name} hint={<span data-storage={cache ? 'cache' : 'data'} role="status">
      {size == null ? '…' : size < 0 ? (en ? 'Unavailable' : '不可用') : size.toLocaleString() + ' B / 1 MiB'}
    </span>}>
      <div
        onBlur={() => setConfirm(false)}
        onKeyDownCapture={e => {
          if (confirm && e.key === 'Escape') {
            e.stopPropagation()
            setConfirm(false)
          }
        }}>
      <Button
        disabled={busy || size == null || size === 0}
        onClick={async () => {
          if (size < 0) return refresh(n => n + 1)
          if (!confirm) return setConfirm(true)
          setConfirm(false)
          setBusy(true)
          try {
            await store.clear()
            refresh(n => n + 1)
          } catch {
            setSize(-1)
          } finally {
            setBusy(false)
          }
        }}>
        {action}<span className="lm-storage-name"> {name}</span>
      </Button>
      </div>
    </Row>
  )
}
