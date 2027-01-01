import { viewId } from '../../core/browseMemory'
import type { SearchRequest } from '../../shared/lookup'
import type { Prefs } from '../../shared/model'

type Policy = { excluded: string; assistance: Prefs['searchAssistance'] }
type Session = Policy & { querySnapshot: number; identity: string }

// 主进程保存每次综合搜索的来源与匹配策略。渲染端只能回传编号，不能自定来源集合。
// 仅保留内存内的短标识以校验返回详情后的补页，不额外记录关键词。
export class SearchPolicy {
  private serial = 0
  private sessions = new Map<number, Session>()
  private legacy?: Session

  lookup(request: SearchRequest, prefs: Prefs, legacy = false): Policy & { querySnapshot?: number } {
    const policy = { excluded: prefs.searchExcludedSources, assistance: prefs.searchAssistance }
    const aggregate = request.source === 'ALL'
    const identity = viewId(JSON.stringify([request.kind, request.term, request.category ?? '', !!request.originalOrder]))
    if (request.page > 1 || request.retry) {
      const prior = legacy ? this.legacy : this.sessions.get(request.querySnapshot ?? 0)
      if (prior && prior.identity === identity) {
        if (!aggregate && (!request.retry || prior.excluded.split(',').includes(request.source))) throw Error('source')
        return prior
      }
      if (request.querySnapshot !== undefined) throw Error('search-expired')
    }
    if (!aggregate) return policy
    const current = { ...policy, querySnapshot: ++this.serial, identity }
    if (legacy) this.legacy = current
    else {
      this.sessions.set(current.querySnapshot, current)
      if (this.sessions.size > 64) this.sessions.delete(this.sessions.keys().next().value!)
    }
    return current
  }
}
