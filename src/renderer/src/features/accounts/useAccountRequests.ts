import { useLayoutEffect, useState } from 'react'
import { AccountVisit, type AccountTask } from './accountVisit'
import { currentSession, requestAccount } from './session'
import type { AccountRequest, SourceAccount } from '../../../../shared/sourceAccounts'

export function useAccountRequests(account: SourceAccount) {
  const [requests] = useState(() => new AccountVisit())
  const [active, publish] = useState<AccountTask>()
  const pending = active ? active.kind === 'append' ? 'append' : 'foreground' : false
  useLayoutEffect(() => () => requests.cancel(), [requests])

  function begin(kind: AccountTask['kind']) {
    if (!currentSession(account)) return
    const task = requests.start(kind)
    if (!task) return
    publish(task)
    const current = () => requests.owns(task) && currentSession(account)
    return {
      version: task.version,
      current,
      owns: () => requests.owns(task),
      send: (query: AccountRequest) => requestAccount(query, current),
      finish() {
        if (requests.finish(task)) publish(undefined)
      }
    }
  }
  function reset() {
    requests.cancel()
    publish(undefined)
  }
  return { requests, pending, writing: active?.kind === 'command', begin, reset } as const
}
