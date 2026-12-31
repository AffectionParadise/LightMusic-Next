import { validFoliaAiProvider, type FoliaAiStatus } from '../../../../shared/foliaAi'
import type { Command } from '../../../../shared/model'
import { decode } from './foliaAiFeedback'

type Request = Extract<Command, { type: 'foliaAiStatus' | 'foliaAiCancel' }>

export function readFoliaAiStatus(raw: string) {
  const value = decode<FoliaAiStatus>(raw)
  if (!value || typeof value.endpoint !== 'string' || typeof value.model !== 'string' ||
      !validFoliaAiProvider(value.provider) || typeof value.hasKey !== 'boolean' ||
      typeof value.enabled !== 'boolean' || typeof value.usage?.day !== 'string') return
  const { requests, promptTokens, completionTokens } = value.usage
  if ([requests, promptTokens, completionTokens].every(n => Number.isSafeInteger(n) && n >= 0)) return value
}

// 取消后可以立即重试。仅检查空闲状态无法区分新请求已经结束和从未发起过新请求。
export function foliaAiRequests(
  send: (command: Request) => Promise<string>,
  usage: (value: FoliaAiStatus['usage']) => void
) {
  let revision = 0
  let draftRevision = 0
  let pending: { id: string; network: boolean } | undefined

  async function status(token: number, apply: (value: FoliaAiStatus) => void) {
    if (token !== revision) return
    const raw = await send({ type: 'foliaAiStatus' }).catch(() => undefined)
    if (token !== revision || !raw) return
    const value = readFoliaAiStatus(raw)
    if (value) apply(value)
  }

  const current = (id: string) => pending?.id === id
  const refresh = (token: number) => status(token, value => usage(value.usage))
  const stop = (jobId: string) => send({ type: 'foliaAiCancel', jobId }).catch(() => undefined)

  return {
    current,
    edit() {
      draftRevision++
    },
    open(apply: (value: FoliaAiStatus) => void, populate?: (value: FoliaAiStatus) => void) {
      const draft = draftRevision
      void status(++revision, value => {
        // 迟到的状态仍可更新已保存配置和额度，但不能让新密钥配上旧地址。
        apply(value)
        if (draftRevision === draft) populate?.(value)
      })
      return () => {
        revision++
        const job = pending
        pending = undefined
        if (job?.network) void stop(job.id)
      }
    },
    begin(id: string, network: boolean) {
      if (pending) return false
      revision++
      pending = { id, network }
      return true
    },
    cancel(id: string) {
      if (!pending?.network || !current(id)) return false
      pending = undefined
      const token = ++revision
      void stop(id).then(() => refresh(token))
      return true
    },
    async finish(id: string, release: () => void) {
      if (!current(id)) return
      await refresh(revision)
      if (!current(id)) return
      pending = undefined
      release()
    }
  }
}
