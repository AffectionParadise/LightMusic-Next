import React, { useEffect, useState } from 'react'
import { Row, Button } from '@/components/modal/settings/kit'

export function StorageControl({ en, store, cache = false, revisionKey, kinetic, font, onCleared }) {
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
  }, [store, revision, revisionKey])
  const prompt = en ? 'Clear' : '清除'
  const action = size < 0 ? (en ? 'Retry' : '重试') : confirm ? (en ? 'Confirm' : '确认清除') : prompt
  return (
    <Row label={name} note={cache
      ? (en ? 'Remove temporary files for this effect. They may be rebuilt next time.' : '移除此效果的临时数据。再次使用时可能需要重新生成。')
      : kinetic
        ? (en ? 'Clear saved arrangements for all songs on this device. Use Reset arrangement for just this song.' : '清除本机所有歌曲的文字 PV 编排。仅清除当前歌曲请用「重置本曲编排」。')
        : font ? (en ? 'Clear this effect’s data. The font is stored separately and can be removed in Typography.' : '清除此效果的模组数据。字体单独存储，请在「字体与字形」中清除。')
        : (en ? 'Remove data saved by this effect on this device. This cannot be undone.' : '移除此效果在本机保存的模组数据。清除后无法撤销。')}
      hint={<span data-storage={cache ? 'cache' : 'data'} role="status">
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
            onCleared?.()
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
