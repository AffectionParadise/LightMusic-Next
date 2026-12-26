import { entityKey, type Entity } from '../../shared/model'
import { avatarPicture, coverUrl, picture } from '../../shared/picture'
import { artwork } from '../../services/search/sourceSearch'

function imageOf(item?: Entity) {
  if (!item?.image) return
  const src = coverUrl(item.source, item.image)
  return item.kind === 'user' ? avatarPicture(src) : picture(src)
}

export type ArtworkRepair = { src: string; fallback?: string; accept: () => void }

// Only cache URL projections. The original entity or track is authoritative.
class ArtworkIndex extends Map<string, string> {
  override set(id: string, src: string) {
    this.delete(id)
    if (this.size >= 2048) this.delete(this.keys().next().value!)
    return super.set(id, src)
  }
  override get(id: string) {
    const src = super.get(id)
    if (src) this.set(id, src)
    return src
  }
}

// Catalogue results, account cards and restored favorites must agree on a
// durable image and on the resource served by light://art/tile-<entityKey>.
export class EntityArtwork {
  readonly entities = new Map<string, Entity>()
  readonly art = new ArtworkIndex()
  private indexed?: Entity[]
  private saved = new Map<string, Entity>()
  private attempts = new WeakMap<Entity, number>()
  private pending = new Map<string, Promise<ArtworkRepair | undefined>>()
  private active = new Set<Promise<Entity | undefined>>()

  constructor(
    private favorites: () => Entity[],
    private lookup: (item: Entity, signal: AbortSignal) => Promise<Entity | undefined>,
    private changed: () => void
  ) {}

  private favorite(key: string) {
    const rows = this.favorites()
    if (this.indexed !== rows || this.saved.size !== rows.length) {
      this.indexed = rows
      this.saved = new Map(rows.map(item => [entityKey(item), item]))
    }
    return this.saved.get(key)
  }

  register(raw: Entity) {
    const key = entityKey(raw)
    const saved = this.favorite(key)
    const previous = this.entities.get(key)
    const image = imageOf(raw) ?? imageOf(previous) ?? imageOf(saved)
    const item = image === raw.image ? raw : { ...raw, image }
    if (image) {
      const src = item.kind === 'user' ? image : artwork(image)
      if (src) this.art.set('tile-' + key, src)
    }
    if (saved && saved.image !== image && (raw === saved || !imageOf(saved))) {
      saved.image = image
      this.changed()
    }
    this.entities.set(key, item)
    return item
  }

  // A later visit to an account card or public detail can yield a newer URL.
  // Keep the saved address until the protocol has verified its replacement.
  registered(id: string) {
    let src = this.art.get(id)
    if (!id.startsWith('tile-')) return src
    const key = id.slice(5)
    const saved = this.favorite(key)
    if (!src) {
      const item = this.entities.get(key) ?? saved
      const validated = imageOf(item)
      src = item?.kind === 'user' ? validated : artwork(validated)
      if (!src) return
      this.art.set(id, src)
    }
    const image = this.entities.get(key)?.image
    if (!saved || !image) return src
    const prior = saved.image !== image ? imageOf(saved) : undefined
    return {
      src,
      fallback: saved.kind === 'user' ? prior : artwork(prior),
      accept: () => {
        if (this.favorite(key) !== saved || this.art.get(id) !== src || saved.image === image) return
        saved.image = image
        this.changed()
      }
    }
  }

  // A request is eligible only for an existing local favorite. No raw URL,
  // account handle or title from the renderer is ever used as a lookup key.
  recover(id: string, signal: AbortSignal) {
    if (!id.startsWith('tile-') || signal.aborted) return
    const key = id.slice(5)
    const item = this.favorite(key)
    if (!item) return
    const pending = this.pending.get(key)
    if (pending) return pending
    if (this.pending.size >= 48 || (this.attempts.get(item) ?? 0) > Date.now()) return
    const task = this.resolve(item, key, signal).finally(() => this.pending.delete(key))
    this.pending.set(key, task)
    return task
  }

  private async resolve(item: Entity, key: string, signal: AbortSignal): Promise<ArtworkRepair | undefined> {
    const original = this.art.get('tile-' + key)
    while (this.active.size >= 3 && !signal.aborted) await Promise.race(this.active)
    const current = () => this.favorite(key) === item && this.art.get('tile-' + key) === original
    if (signal.aborted || !current()) return
    const budget = AbortSignal.any([signal, AbortSignal.timeout(5000)])
    const request = this.lookup(item, budget).catch(() => undefined)
    this.active.add(request)
    const result = await request
    this.active.delete(request)
    if (signal.aborted || !current()) return
    this.attempts.set(item, Date.now() + 5 * 60_000)
    if (budget.aborted || !result || entityKey(result) !== key) return
    const image = imageOf(result)
    const src = item.kind === 'user' ? image : artwork(image)
    if (!image || !src || src === original) return
    return {
      src,
      accept: () => {
        if (signal.aborted || !current()) return
        item.image = image
        this.register({ ...(this.entities.get(key) ?? item), image })
        this.changed()
      }
    }
  }
}
