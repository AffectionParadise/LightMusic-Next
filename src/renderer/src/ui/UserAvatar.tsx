import { useState } from 'react'
import './userAvatar.css'

type Props = {
  className: string
  src?: string
  name: string
  en: boolean
  view?: (avatar: { src: string; name: string }) => void
}

export function UserAvatar(props: Props) {
  return <Portrait key={props.src} {...props} />
}

function Portrait({ className, src, name, en, view }: Props) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const tone = (name.codePointAt(0) ?? 0) % 4
  const portrait = src && status !== 'failed' ? src : undefined
  const ready = status === 'ready'
  const content = (
    <>
      {!ready && Array.from(name)[0]}
      {portrait && (
        <img
          src={portrait}
          alt=""
          loading="lazy"
          draggable={false}
          data-ready={ready || undefined}
          onLoad={() => setStatus('ready')}
          onError={() => setStatus('failed')}
        />
      )}
    </>
  )
  const style = { className: 'user-avatar ' + className, 'data-tone': tone }
  if (!view || !portrait)
    return (
      <div {...style} aria-hidden="true">
        {content}
      </div>
    )
  return (
    <button
      type="button"
      {...style}
      disabled={!ready}
      aria-label={(en ? 'View avatar · ' : '查看头像 · ') + name}
      aria-haspopup="dialog"
      onClick={() => view({ src: portrait, name })}
    >
      {content}
    </button>
  )
}
