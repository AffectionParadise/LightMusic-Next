import type { AccountClient } from './sourceAccount'
type Session = {
  mid: string
  dfid?: string
  userid: string
  token: string
  name: string
  avatar?: string
  vip?: number
}
const sessions = new WeakMap<AbortSignal, Session>()
export function bindKugou(client: AccountClient, session: Session) {
  client.signal.throwIfAborted()
  sessions.set(client.signal, session)
  client.signal.addEventListener('abort', () => sessions.delete(client.signal), { once: true })
}
export function kugouSession(client: AccountClient) {
  const session = sessions.get(client.signal)
  if (!session || client.signal.aborted) throw Error('expired')
  return session
}
