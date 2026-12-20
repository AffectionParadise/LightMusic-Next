import { fileBit, isCompanionAnswer } from '../shared/decision'
import { randomUUID } from 'node:crypto'
import type { Decision, DecisionAnswer, DecisionRequest } from '../shared/decision'

type Request = {
  token: string
  decision: Decision
  finish: (answer: DecisionAnswer) => void
}

// Only the currently displayed request can be answered. Paths and operations stay in the main process.
const queue: Request[] = []
let display: ((request: DecisionRequest) => void) | undefined

function present() {
  const pending = queue[0]
  if (pending && display) {
    try {
      display({ token: pending.token, decision: pending.decision })
    } catch {
      disconnectDecisions()
    }
  }
}

export function connectDecisions(send: (request: DecisionRequest) => void) {
  display = send
  present()
}

export function disconnectDecisions() {
  display = undefined
  for (const item of queue.splice(0)) item.finish('cancel')
}

export function answerDecision(token: unknown, answer: unknown) {
  const item = queue[0]
  if (!item || item.token !== token) return
  const available =
    item.decision.lyrics?.reduce((mask, file) => mask | (file.inferred ? 16 : fileBit(file)), 0) || 0
  if (
    answer !== 'cancel' &&
    !(answer === 'confirm' && item.decision.confirm) &&
    !(answer === 'skipDesigns' && item.decision.kind === 'backup' && item.decision.includeDesigns) &&
    !((answer === 'skipUpdate' || answer === 'remindUpdate') && item.decision.release &&
      (item.decision.kind === 'update' || item.decision.kind === 'install')) &&
    !(answer === 'alternate' && item.decision.alternate) &&
    !(answer === 'trash' && item.decision.files?.count) &&
    !(
      ((item.decision.kind === 'download' && item.decision.files?.count) ||
        (item.decision.kind === 'trash' && item.decision.confirm)) &&
      ((isCompanionAnswer(answer) && (Number(answer.slice(11)) & ~available) === 0) ||
        (answer === 'trashLyrics' && available & 7) ||
        (answer === 'trashAllLyrics' && item.decision.lyrics?.some((file) => file.inferred)))
    )
  )
    return
  queue.shift()
  item.finish(answer)
  present()
}

export function ask(decision: Decision, signal?: AbortSignal): Promise<DecisionAnswer> {
  if (!display || signal?.aborted) return Promise.resolve('cancel')
  return new Promise((resolve) => {
    const token = randomUUID()
    const abort = () => {
      const index = queue.indexOf(item)
      if (index < 0) return
      queue.splice(index, 1)
      item.finish('cancel')
      if (!index) {
        try {
          display?.({ token })
        } catch {
          disconnectDecisions()
        }
        present()
      }
    }
    const item: Request = {
      token,
      decision,
      finish(answer) {
        signal?.removeEventListener('abort', abort)
        resolve(answer)
      }
    }
    signal?.addEventListener('abort', abort, { once: true })
    queue.push(item)
    if (queue.length === 1) present()
  })
}
