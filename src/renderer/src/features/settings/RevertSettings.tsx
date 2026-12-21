import { Icon } from '../../ui/Controls'
import { useLayerClosing } from '../../ui/Popups'
import { useLayoutEffect, useState, type RefObject } from 'react'
import { helpTip } from './settingHelp'

type Props = {
  active: RefObject<string | undefined>
  en: boolean
  close: () => void
  revertConnections?: () => boolean | Promise<boolean>
}

export function RevertSettings({ en, close, revertConnections, active }: Props) {
  const closing = useLayerClosing()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    if (closing) return
    const id = crypto.randomUUID()
    active.current = id
    setFailed(false)
    setBusy(false)
    const session = { type: 'settingsSession', id } as const
    void window.light.send({ ...session, action: 'open' }).then(
      (error) => {
        if (error && active.current === id) setFailed(true)
      },
      () => {
        if (active.current === id) setFailed(true)
      }
    )
    return () => {
      active.current = undefined
      void window.light.send({ ...session, action: 'close' }).catch(() => {})
    }
  }, [closing, active])
  async function revert() {
    const id = active.current
    if (busy || !id) return
    setBusy(true)
    setFailed(false)
    try {
      if (revertConnections && !(await revertConnections())) {
        if (active.current === id) setFailed(true)
        return
      }
      if (active.current !== id) return
      const error = await window.light.send({ type: 'settingsSession', id, action: 'revert' })
      if (active.current !== id) return
      if (error) setFailed(true)
      else close()
    } catch {
      if (active.current === id) setFailed(true)
    } finally {
      if (active.current === id) setBusy(false)
    }
  }
  return (
    <button className="pill" {...helpTip('revertSettings', en)} disabled={busy} onClick={revert}>
      <Icon name="revertSettings" size={16} />
      {failed ? (
        <span role="alert">{en ? 'Revert failed · Retry' : '还原失败，重试'}</span>
      ) : en ? (
        'Revert'
      ) : (
        '还原设置'
      )}
    </button>
  )
}
