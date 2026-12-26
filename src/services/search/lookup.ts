import { sourceFields } from '../../core/searchHit'
import { pageRepairs } from '../catalogue/songFields'
import { z } from 'zod'
import { searchKinds, type SearchRequest, type SearchPage } from '../../shared/lookup'
import { sourcesFor, pageable, type BrowseKind } from '../../shared/catalogue'
import { installedSources, songChannels, sourceManifest } from '../../shared/sources'
import { createRanker, type Hit, type Ranked, type RankOptions } from '../../core/searchOrder'
import type { Local, Entity, CatalogueTrack } from '../../shared/model'
import { querySource } from '../providers'
import { discover } from '../catalogue/discover'
import { sourceAdapter } from '../sources/registry'
import { catalogueIssue } from '../online'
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
  if (req.kind === 'music') {
    const page = sourceAdapter(key)?.searchPage
    if (page) return page(req.term, req.page, signal)
    return { songs: await querySource(key, req.term, req.page, signal), items: [] }
  }
  return discover(req.kind as BrowseKind, req.term, req.page, signal, key, !!req.retry, req.category)
}

type Publish = { songs: (songs: Local[]) => CatalogueTrack[]; item: (raw: Entity) => Entity }
export async function lookup(
  req: SearchRequest,
  signal: AbortSignal,
  publish: Publish,
  preview?: (page: SearchPage) => void,
  readOne = read,
  policy: Omit<RankOptions, 'kind' | 'phonetic'> & { legacyPreview?: boolean; pinyin?: boolean } = {}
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
  const tolerate = aggregate && !req.originalOrder && !policy.legacy && req.kind === 'music'
  let phonetic: RankOptions['phonetic']
  // Only Latin queries can use the optional dictionary. Load concurrently
  // with provider responses; never delay network dispatch or persist a query.
  if (tolerate && policy.pinyin !== false && /^[a-z ]{5,64}$/i.test(req.term)) {
    covers.push(
      import('pinyin-pro')
        .then(({ pinyin }) => {
          phonetic = (title) => pinyin(title, { toneType: 'none' })
        })
        .catch(() => {})
    )
  }
  const rank = createRanker(req.term, aggregate, !!req.originalOrder, {
    ...policy,
    kind: req.kind,
    fuzzy: tolerate && policy.fuzzy !== false,
    phonetic: tolerate && policy.pinyin !== false ? (title) => phonetic?.(title) ?? '' : undefined
  })
  const canPreview =
    preview &&
    (!aggregate || (!req.originalOrder && (policy.legacyPreview || (req.page === 1 && !req.retry))))
  type Mode = 'final' | 'exact' | 'fallback' | 'legacy' | 'single'
  function select<T extends Hit>(entries: Ranked<T>[], mode: Mode) {
    if (mode === 'single' || mode === 'final') return entries.map((e) => e.item)
    return entries
      .filter((e) => e.scope === 0 && (mode !== 'exact' || e.match.grade === 0))
      .slice(0, mode === 'exact' ? 3 : mode === 'legacy' ? 8 : 1)
      .map((e) => e.item)
  }
  function batch(mode: Mode = 'final'): SearchPage {
    const available = sites.flatMap((k) => (groups.has(k) ? [groups.get(k)!] : []))
    const items = available.map((g) => g.items)
    // Match lyric excerpts without persisting them or exposing private Local fields.
    const originals = new Map<CatalogueTrack, Local>()
    const songs = available.map((g) =>
      g.songs.map((t) => {
        const lyricHit = g.lyricHits?.[t.id]
        const fields = sourceFields(t)
        const row: CatalogueTrack = {
          ...t,
          lyricHit,
          credits: fields.credits ?? t.credits,
          suggestion: fields.suggestion || t.suggestion,
          catalogueMatch: fields.catalogueMatch || t.catalogueMatch
        }
        originals.set(row, t)
        return row
      })
    )
    const selected = select(rank<CatalogueTrack>(songs, first?.songs), mode)
    const selectedItems = select(rank(items, first?.items), mode)
    const published = selected.length
      ? publish.songs(selected.map((t) => originals.get(t)!)).map((row, i) => {
          const { lyricHit } = selected[i]
          return lyricHit ? { ...row, lyricHit } : row
        })
      : []
    const ended = new Set(req.ended)
    for (const [site, data] of groups)
      if (
        data.more === false ||
        (!data.items.length && !data.songs.length && data.more !== true) ||
        (req.kind !== 'music' && !pageable(site, req.kind))
      )
        ended.add(site)
    return {
      songs: published,
      items: selectedItems.map((item) => publish.item({ ...item })),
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
  let waitingForExact = false
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined
  function send(mode: Mode) {
    if (!preview || signal.aborted || budget.aborted || first) return
    const ready = batch(mode)
    if (!ready.items.length && !ready.songs.length) return
    first = ready
    clear()
    preview(ready)
  }
  function arrived(data: Results) {
    if (!canPreview || first || (!data.songs.length && !data.items.length)) return
    if (!aggregate || policy.legacyPreview) {
      if (!timer)
        timer = setTimeout(
          () => {
            timer = undefined
            send(aggregate ? 'legacy' : 'single')
          },
          aggregate ? 100 : 0
        )
      return
    }
    const formal = (t: Hit) => !t.suggestion && !t.catalogueMatch
    if (
      !data.songs.some((t) => formal(t) && !t.remote?.suggestion && !t.remote?.catalogueMatch) &&
      !data.items.some(formal)
    )
      return
    if (waitingForExact) {
      send('exact')
      return
    }
    if (timer) return
    timer = setTimeout(() => {
      if (signal.aborted || budget.aborted) return
      waitingForExact = true
      send('exact')
    }, 100)
    // Both deadlines start at the first formal response, even if scoring or
    // another callback at 100 ms occupied the main thread.
    // Leave room for IPC and one paint within the +120 ms first-click budget.
    fallbackTimer = setTimeout(() => send('fallback'), 200)
  }
  function clear() {
    clearTimeout(timer)
    clearTimeout(fallbackTimer)
  }
  signal.addEventListener('abort', clear, { once: true })
  async function worker() {
    while (cursor < sites.length && !signal.aborted) {
      const key = sites[cursor++]
      try {
        budget.throwIfAborted()
        const data = await pageRepairs.run(covers, () => readOne(req, key, budget))
        budget.throwIfAborted()
        groups.set(key, data)
        arrived(data)
        const enrich = req.kind === 'music' && sourceAdapter(key)?.enrich
        if (enrich && data.songs.length) covers.push(enrich(data.songs, budget).catch(() => {}))
      } catch (e) {
        issues[key] = catalogueIssue(key, e, budget.aborted)
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(6, sites.length) }, worker))
    await Promise.allSettled(covers)
    signal.throwIfAborted()
    return batch()
  } finally {
    signal.removeEventListener('abort', clear)
    clear()
  }
}
