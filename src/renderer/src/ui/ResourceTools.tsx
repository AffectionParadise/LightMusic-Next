import { useEffect, useState } from 'react'
import { Download, Check, AlertCircle } from 'lucide-react'
import type { Track, Entity } from '../../../shared/model'
import { entityKey } from '../../../shared/model'

export function ResourceButton({
  src,
  label,
  menu,
  en
}: {
  src: string
  label: string
  menu?: boolean
  en: boolean
}) {
  const [message, set] = useState('')
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => set(''), 1800)
      return () => clearTimeout(id)
    }
  }, [message])
  const Symbol = message
    ? message === 'Image saved' || message === '图片已保存'
      ? Check
      : AlertCircle
    : Download
  async function perform() {
    try {
      set(await window.light.send({ type: 'saveImage', src }))
    } catch {
      set(en ? 'Action failed' : '操作失败')
    }
  }
  return (
    <button
      type="button"
      className={menu ? 'resource-action' : 'btn resource-action'}
      role={menu ? 'menuitem' : undefined}
      title={message || label}
      aria-label={label}
      onClick={() => void perform()}
    >
      <Symbol aria-hidden size={15} />
      {menu && <span>{message || label}</span>}
      {message && !menu && (
        <span aria-live="polite" style={{ position: 'absolute', clipPath: 'inset(100%)' }}>
          {message}
        </span>
      )}
    </button>
  )
}

export function ResourceMenu({ item, en }: { item: Entity | Track; en: boolean }) {
  const cn = (a: string, b: string) => (en ? b : a)
  const tile = 'kind' in item
  const src = tile ? (item.image ? 'light://art/tile-' + entityKey(item) : '') : item.cover
  return src ? <ResourceButton en={en} menu label={cn('导出图片', 'Save image')} src={src} /> : null
}
