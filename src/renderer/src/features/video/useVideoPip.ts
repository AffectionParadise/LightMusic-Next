import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { media } from '../../audio/audio'

function copyStyles(target: Document) {
  target.documentElement.spellcheck = false
  target.documentElement.style.cssText = document.documentElement.style.cssText
  for (const node of document.head.querySelectorAll('style,link[rel="stylesheet"]')) {
    const copy = node.cloneNode(true) as HTMLElement
    if (node instanceof HTMLLinkElement) copy.setAttribute('href', node.href)
    target.head.appendChild(copy)
  }
}

export function useVideoPip(session: number | undefined, returnToVideo: () => void) {
  const [host, setHost] = useState<Window | null>(null)
  const [closing, setClosing] = useState(false)
  const [crop, fill] = useState(false)
  const current = useRef<Window | null>(null)
  const opening = useRef(false)
  const latest = useRef(session)
  useLayoutEffect(() => {
    latest.current = session
    if (session === undefined) {
      dispose()
      fill(false)
    }
  }, [session])
  useEffect(() => () => {
    latest.current = undefined
    current.current?.close()
  }, [])

  function dispose() {
    const win = current.current
    if (!win) return
    current.current = null
    setClosing(false)
    setHost(null)
    if (!win.closed) win.close()
  }
  function close() {
    const win = current.current
    if (!win || closing || session === undefined) return
    setClosing(true)
    // 原生淡出完成前持续绘制。命令因会话切换等原因被拒时须恢复传送门交互。
    const fallback = () => { if (current.current === win) dispose() }
    void window.light.send({ type: 'videoPip', action: 'dismiss', session })
      .then(error => { if (error) fallback() }, fallback)
  }
  function restore() {
    close()
    returnToVideo()
    requestAnimationFrame(() => {
      const button = document.querySelector<HTMLButtonElement>('.video-pip-trigger')
      if (button && !button.closest('[inert]')) button.focus({ preventScroll: true })
    })
  }
  async function toggle() {
    if (opening.current || session === undefined) return
    if (current.current) return restore()
    if (document.pictureInPictureElement) return document.exitPictureInPicture()
    opening.current = true
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      const id = crypto.randomUUID()
      const aspect = media.videoWidth && media.videoHeight ? media.videoWidth / media.videoHeight : 16 / 9
      const error = await window.light.send({ type: 'videoPip', action: 'prepare', session, id, aspect })
      if (session !== latest.current) return
      if (error) throw Error(error)
      const win = window.open('about:blank', id)
      if (!win || win.closed) {
        if (!document.pictureInPictureEnabled) throw Error('Unavailable')
        await media.requestPictureInPicture()
        return
      }
      current.current = win
      win.addEventListener('pagehide', () => {
        if (current.current !== win) return
        current.current = null
        setClosing(false)
        setHost(null)
      }, { once: true })
      copyStyles(win.document)
      setHost(win)
    } catch (error) {
      dispose()
      throw error
    } finally {
      opening.current = false
    }
  }
  return { host, closing, close, restore, toggle, crop, toggleCrop: () => fill(value => !value) }
}

export type VideoPip = ReturnType<typeof useVideoPip>
