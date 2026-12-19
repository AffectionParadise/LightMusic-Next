import {
  ddcPlan,
  type DdcEntry,
  type DdcSelection,
  type DdcRequest,
  type DdcIssue
} from '../../../shared/ddc'

type State = {
  entries: DdcEntry[]
  loaded: boolean
  pending?: 'download' | 'local'
  issue?: DdcIssue
  damaged?: boolean
}
let state: State = { entries: [], loaded: false }
const listeners = new Set<() => void>()
export const ddcState = () => state
export function subscribeDdc(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
function publish(next: State) {
  state = next
  for (const fn of listeners) fn()
}

export function ddcFileError(issue: 'invalid' | 'disk') {
  if (!state.pending) publish({ ...state, issue })
}
export async function changeDdc(request: DdcRequest) {
  if (request === 'cancel') {
    await window.light.ddcLibrary('cancel').catch(() => {})
    return
  }
  if (state.pending) return
  publish({ ...state, pending: request === 'download' ? 'download' : 'local', issue: undefined })
  try {
    const result = await window.light.ddcLibrary(request)
    if ('error' in result) publish({ ...state, issue: result.error, pending: undefined })
    else {
      publish({ entries: result.entries, loaded: true, damaged: result.damaged })
      return result
    }
  } catch {
    publish({ ...state, issue: 'disk', pending: undefined })
  }
}
export function ensureDdc() {
  if (!state.loaded && !state.pending && !state.issue) void changeDdc('load')
}
let cache: { entries: DdcEntry[]; key: string; plan: ReturnType<typeof ddcPlan> } | undefined
export function correctionFor(p: DdcSelection, rate: number) {
  const key = p.ddcId + '/' + p.ddcHeadroom + '@' + rate
  if (cache?.entries === state.entries && cache.key === key) return cache.plan
  const row = state.entries.find((r) => r.id === p.ddcId)
  const plan = row ? ddcPlan(row, rate, p.ddcHeadroom) : null
  cache = { entries: state.entries, key, plan }
  return plan
}

// One library snapshot for the panel and the audio graph. No database queries
// on the audio thread or while processing frequent player state updates.
export function deviceCorrection(rate: number) {
  let post: ((message: Record<string, unknown>) => void) | undefined
  let previous = '',
    selection: DdcSelection | undefined
  let entries = state.entries
  function send() {
    const p = selection
    if (!post || !p) return
    const key = p.effectsOn && p.ddcEnabled && p.ddcId ? p.ddcId + '/' + p.ddcHeadroom : ''
    if (previous === key && entries === state.entries) return
    previous = key
    entries = state.entries
    post({ type: 'ddc', plan: key ? correctionFor(p, rate) : null })
  }
  const close = subscribeDdc(send)
  return {
    attach(deliver: (message: Record<string, unknown>) => void) {
      post = deliver
      send()
    },
    configure(p: DdcSelection) {
      selection = p
      if (p.ddcId && p.ddcEnabled && p.effectsOn) ensureDdc()
      send()
    },
    close() {
      post = undefined
      close()
    }
  }
}
