import { pageRepairs } from '../catalogue/songFields'
import { z } from 'zod'
import { searchKinds, type SearchRequest, type SearchPage } from '../../shared/lookup'
import { sourcesFor, pageable, type BrowseKind } from '../../shared/catalogue'
import { installedSources, songChannels, sourceManifest } from '../../shared/sources'
import { orderResults } from '../../core/searchOrder'
import type { Local, Entity, CatalogueTrack } from '../../shared/model'
import { querySource } from '../providers'
import { discover } from '../catalogue/discover'
import { sourceAdapter } from '../sources/registry'
import { serviceError } from '../online'
import type { Results } from '../catalogue/catalogue'

export const lookupSchema = z
  .object({
    kind: z.enum(searchKinds),
    term: z.string().trim().min(1).max(200),
    source: z.enum(['ALL', ...installedSources]),
    page: z.number().int().min(1).max(500),
    category: z.string().max(100).optional(),
    retry: z.boolean().optional(),
    ended: z.array(z.enum(installedSources)).max(32).optional(),
    originalOrder: z.boolean().optional()
  })
  .strict()
export function lookupSources(req: SearchRequest) {
  const music = req.kind === 'music'
  const all = music ? [...songChannels] : sourcesFor(req.kind)
  if (req.category && (req.kind !== 'programSearch' || !['ALL', 'ME'].includes(req.source)))
    throw Error('category')
  if (
    req.source !== 'ALL' &&
    !all.includes(req.source) &&
    !(music && ['FA', 'LZ'].includes(req.source) && sourceManifest(req.source))
  )
    throw Error('source')
  const sites = req.category ? ['ME'] : req.source === 'ALL' ? all : [req.source]
  return sites.filter(
    (key) => !req.ended?.includes(key) && (req.page === 1 || music || pageable(key, req.kind))
  )
}
async function read(req: SearchRequest, key: string, signal: AbortSignal): Promise<Results> {
  if (req.kind === 'music') return { songs: await querySource(key, req.term, req.page, signal), items: [] }
  return discover(req.kind as BrowseKind, req.term, req.page, signal, key, !!req.retry, req.category)
}

type Publish = { songs: (songs: Local[]) => CatalogueTrack[]; item: (raw: Entity) => Entity }
export async function lookup(
  req: SearchRequest,
  signal: AbortSignal,
  publish: Publish,
  preview: (page: SearchPage) => void,
  readOne = read
) {
  const sites = lookupSources(req)
  const aggregate = req.source === 'ALL'
  const budget = AbortSignal.any([signal, AbortSignal.timeout(aggregate ? 6000 : 12000)])
  const issues: Record<string, string> = {}
  const groups = new Map<string, Results>()
  const covers: Promise<unknown>[] = []
  let cursor = 0,
    first: SearchPage | undefined,
    timer: ReturnType<typeof setTimeout> | undefined
  function batch(): SearchPage {
    const available = sites.flatMap((k) => (groups.has(k) ? [groups.get(k)!] : []))
    const items = available.map((g) => g.items.map((item) => publish.item({ ...item })))
    const songs = available.map((g) =>
      publish.songs(g.songs).map((t) => (g.lyricHits?.[t.id] ? { ...t, lyricHit: g.lyricHits[t.id] } : t))
    )
    const ended = new Set(req.ended)
    for (const [site, data] of groups)
      if (
        data.more === false ||
        (!data.items.length && !data.songs.length && data.more !== true) ||
        (req.kind !== 'music' && !pageable(site, req.kind))
      )
        ended.add(site)
    return {
      songs: orderResults(songs, req.term, aggregate, req.originalOrder, first?.songs),
      items: orderResults(items, req.term, aggregate, req.originalOrder, first?.items),
      categories: [...new Set(available.flatMap((g) => g.categories || []))],
      notes: [...new Set(available.flatMap((g) => g.notes || []))],
      failed: Object.keys(issues),
      issues: { ...issues },
      responded: groups.size,
      ended: [...ended],
      total: aggregate ? undefined : available[0]?.total,
      more: req.page < 500 && sites.some((key) => !ended.has(key) && (!issues[key] || groups.size > 0))
    }
  }
  async function worker() {
    while (cursor < sites.length && !signal.aborted) {
      const key = sites[cursor++]
      try {
        budget.throwIfAborted()
        const data = await pageRepairs.run(covers, () => readOne(req, key, budget))
        budget.throwIfAborted()
        groups.set(key, data)
        if (
          !timer &&
          !first &&
          !(aggregate && req.originalOrder) &&
          (data.songs.length || data.items.length)
        )
          timer = setTimeout(
            () => {
              if (!signal.aborted) {
                const ready = batch()
                const formal = (item: Entity | CatalogueTrack) => !item.suggestion && !item.catalogueMatch
                if (aggregate && ![...ready.songs, ...ready.items].some(formal)) {
                  timer = undefined
                  return
                }
                first = aggregate
                  ? {
                      ...ready,
                      songs: ready.songs.filter(formal).slice(0, 8),
                      items: ready.items.filter(formal).slice(0, 8)
                    }
                  : ready
                preview(first)
              }
            },
            aggregate ? 100 : 0
          )
        const enrich = req.kind === 'music' && sourceAdapter(key)?.enrich
        if (enrich && data.songs.length) covers.push(enrich(data.songs, budget).catch(() => {}))
      } catch (e) {
        issues[key] = serviceError(e, budget.aborted)
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(6, sites.length) }, worker))
    await Promise.allSettled(covers)
    signal.throwIfAborted()
    return batch()
  } finally {
    clearTimeout(timer)
  }
}
