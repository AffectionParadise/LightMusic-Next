import type { Local } from '../shared/model'

// 排序和 publicInfo 均依赖结构化署名及来源标记。
function linkId(value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') return
  const id = String(value)
  if (/^[a-zA-Z0-9_][\w-]{0,119}$/.test(id) && id !== '0') return id
}
export function sourceFields(t: Local) {
  return {
    suggestion: !!t.remote?.suggestion,
    catalogueMatch: !!t.remote?.catalogueMatch,
    releaseId: t.album ? linkId(t.remote?.releaseId) : undefined,
    credits: Array.isArray(t.remote?.credits)
      ? t.remote.credits
          .slice(0, 30)
          .flatMap((c) =>
            typeof c?.name === 'string' && c.name ? [{ id: linkId(c.id), name: c.name.slice(0, 512) }] : []
          )
      : undefined
  }
}
