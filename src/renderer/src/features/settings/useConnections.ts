import { useEffect, useState, useRef } from 'react'

import type {
  ConnectionAction,
  Account,
  ConnectionOptions,
  ConnectionView
} from '../../../../shared/connections'

export type Group = 'obs' | 'lyrics' | 'stage' | 'discord' | Account
export type Tr = (zh: string, en: string) => string
export function useConnections(visible: boolean) {
  const [view, show] = useState<ConnectionView>()
  const [feedback, tell] = useState<{ group: Group; code: string; error: boolean }>()
  const current = useRef(0)
  const original = useRef<ConnectionOptions | undefined>(undefined)
  useEffect(() => {
    if (!visible) return
    let live = true,
      fetching = false
    const poll = async () => {
      if (fetching) return
      fetching = true
      const stamp = current.current
      try {
        const v = await window.light.integration({ type: 'status' })
        if (live && stamp === current.current) {
          original.current ??= v.config
          show(v)
        }
      } catch {
        if (live && stamp === current.current) tell({ group: 'obs', code: 'network', error: true })
      } finally {
        fetching = false
      }
    }
    void poll()
    const timer = setInterval(poll, 1400)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [visible])
  useEffect(() => {
    if (!feedback || feedback.error) return
    const id = setTimeout(() => tell(undefined), 3800)
    return () => clearTimeout(id)
  }, [feedback])
  const send = async (group: Group, action: ConnectionAction) => {
    current.current++
    tell(undefined)
    try {
      const result = await window.light.integration(action)
      current.current++
      show(result)
      const code = result.error || result.notice
      if (code) tell({ group, code, error: !!result.error && result.error !== 'cancelled' })
      return !result.error
    } catch {
      tell({ group, code: 'network', error: true })
      return false
    }
  }
  const revert = () => {
    if (original.current && JSON.stringify(original.current) !== JSON.stringify(view?.config))
      return send('obs', { type: 'configure', patch: original.current })
    return true
  }
  return { view, send, feedback, revert }
}
export type Model = ReturnType<typeof useConnections> & { tr: Tr; normal: boolean; en: boolean }
