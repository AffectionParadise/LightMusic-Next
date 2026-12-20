import { setTimeout as delay } from 'node:timers/promises'
import type { Results } from '../../catalogue/catalogue'

// Callers opening the same artist page share the work, not the lifetime of
// the first caller. An abandoned request cannot publish into a new session.
type Pending = { control: AbortController; task: Promise<Results>; readers: number }
const pending = new Map<string, Pending>()

export function cancelArtistRequests() {
  for (const request of pending.values()) request.control.abort()
  pending.clear()
}

function subscribe(key: string, shared: Pending, signal: AbortSignal) {
  shared.readers++
  return new Promise<Results>((resolve, reject) => {
    let active = true
    function release() {
      if (!active) return
      active = false
      signal.removeEventListener('abort', abort)
      if (--shared.readers === 0 && pending.get(key) === shared) {
        pending.delete(key)
        shared.control.abort()
      }
    }
    function abort() {
      release()
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort, { once: true })
    shared.task.then(
      (result) => {
        release()
        resolve(result)
      },
      (error) => {
        release()
        reject(error)
      }
    )
  })
}

export async function artistRequest(
  artist: string,
  page: number,
  signal: AbortSignal,
  read: (signal: AbortSignal) => Promise<Results>
) {
  signal.throwIfAborted()
  const before = artist + ':' + (page - 1)
  const previous = pending.get(before)
  if (previous) await subscribe(before, previous, signal)
  signal.throwIfAborted()
  const key = artist + ':' + page
  let entry = pending.get(key)
  if (!entry) {
    const control = new AbortController()
    entry = { control, task: read(control.signal), readers: 0 }
    pending.set(key, entry)
  }
  return subscribe(key, entry, signal)
}

// Never rotate endpoints or spin on a refusal. Back off the whole artist
// endpoint across all artists, including requests already waiting their turn.
export function artistGate(spacing: number) {
  let next = 0
  let blocked = 0
  let cooldown = 60000
  return async function request<T>(signal: AbortSignal, read: () => Promise<T>) {
    signal.throwIfAborted()
    while (next > Date.now() && blocked <= Date.now()) {
      await delay(next - Date.now(), undefined, { signal })
    }
    signal.throwIfAborted()
    if (blocked > Date.now()) throw Object.assign(Error('HTTP 429'), { retryAt: blocked })
    if (spacing) next = Date.now() + spacing
    try {
      const value = await read()
      if (blocked <= Date.now()) cooldown = 60000
      return value
    } catch (error) {
      if (error instanceof Error && error.message === 'HTTP 429') {
        const until = 'retryAt' in error ? Number(error.retryAt) : NaN
        blocked = Math.max(blocked, until > Date.now() ? until : Date.now() + cooldown)
        cooldown = Math.min(300000, cooldown + 120000)
        throw Object.assign(Error('HTTP 429'), { retryAt: blocked })
      }
      throw error
    }
  }
}
