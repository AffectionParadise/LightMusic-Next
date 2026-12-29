import { BusyIcon } from './BusyIcon'
import { useEffect, useState } from 'react'
import { Check, CircleAlert } from 'lucide-react'
import { canSaveArtwork } from '../../../shared/artwork'
import { Icon } from './Controls'
import type { Track, Entity } from '../../../shared/model'
import { entityKey } from '../../../shared/model'

export function ResourceButton({
  src,
  label,
  en
}: {
  src: string
  label: string
  en: boolean
}) {
  const [message, set] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => set(''), 1800)
      return () => clearTimeout(id)
    }
  }, [message])
  const Symbol = message
    ? message === 'Image saved' || message === '图片已保存'
      ? Check
      : CircleAlert
    : null
  const available = canSaveArtwork(src)
  const status = saving ? (en ? 'Saving image…' : '正在保存图片…') : message
  async function perform() {
    if (saving || !available) return
    setSaving(true)
    set('')
    try {
      set(await window.light.send({ type: 'saveImage', src }))
    } catch {
      set(en ? 'Action failed' : '操作失败')
    } finally {
      setSaving(false)
    }
  }
  return (
    <button
      type="button"
      className="btn resource-action"
      data-tip={available ? status || label : en ? 'Image unavailable for export' : '当前图片无法导出'}
      disabled={!available}
      aria-disabled={saving || !available}
      aria-busy={saving}
      aria-label={label}
      onClick={() => void perform()}
    >
      {saving ? <BusyIcon inline={false} /> : Symbol ? <Symbol aria-hidden size={15} /> : <Icon name="saveArt" size={15} />}
      {status && (
        <span aria-live="polite" style={{ position: 'absolute', clipPath: 'inset(100%)' }}>
          {status}
        </span>
      )}
    </button>
  )
}

export function showArtwork(src: string, title: string) {
  window.dispatchEvent(new CustomEvent('lightmusic-artwork', { detail: { src, title } }))
}

export function imageAction(src: string | undefined, title: string, en: boolean) {
  if (!src) return {}
  const view = () => showArtwork(src, title)
  return {
    role: 'button',
    tabIndex: 0,
    'data-artwork': true,
    'aria-label': (en ? 'View artwork · ' : '查看封面 · ') + title,
    onClick: view,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        e.stopPropagation()
        view()
      }
    }
  }
}

export function ResourceMenu({ item, en }: { item: Entity | Pick<Track, 'title' | 'cover'>; en: boolean }) {
  const cn = (a: string, b: string) => (en ? b : a)
  const tile = 'kind' in item
  const src = tile
    ? item.image
      ? item.image.startsWith('light://art/') ? item.image : 'light://art/tile-' + entityKey(item)
      : ''
    : item.cover
  return src ? (
    <button type="button" role="menuitem" onClick={() => showArtwork(src, tile ? item.name : item.title)}>
      <Icon name="coverView" />
      <span>{cn('查看封面', 'View artwork')}</span>
    </button>
  ) : null
}
