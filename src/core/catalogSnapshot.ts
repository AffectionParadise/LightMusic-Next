import type { State, Track } from '../shared/model'
import { searchFields } from './localMusic'

type Catalog = State['tracks']
type Page = Map<string, Track>
type Snapshot = { pages: Page[]; keys: string[] }
const snapshots = new WeakMap<Catalog, Snapshot>()
const searchVersions = new WeakMap<Catalog, object>()
const patches = new WeakMap<Catalog, { parent: WeakRef<Catalog>; ids: string[] }>()
export function searchVersion(catalog: Catalog) {
  let token = searchVersions.get(catalog)
  if (!token) searchVersions.set(catalog, token = {})
  return token
}
export function changedIds(before: Catalog, after: Catalog) {
  const patch = patches.get(after)
  return patch?.parent.deref() === before ? patch.ids : undefined
}

function bucket(id: string) {
  // Both sequential IDs and opaque IDs with common prefixes occur in playlists.
  let hash = 0
  for (let i = id.length - 1; i >= 0; i--) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619)
  return (hash ^ (hash >>> 16)) & 255
}

export function catalogBuilder() {
  const pages = Array.from({ length: 256 }, () => new Map<string, Track>())
  const keys: string[] = []
  return {
    put(id: string, track: Track) {
      pages[bucket(id)].set(id, track)
      keys.push(id)
    },
    finish: () => view({ pages, keys })
  }
}

// Only used on the renderer side of the isolation boundary. Preserve direct
// lookup, Object.hasOwn and enumeration order without a chain of old snapshots.
function view(data: Snapshot): Catalog {
  const get = (id: string) => data.pages[bucket(id)].get(id)
  const table = new Proxy(Object.create(null) as Catalog, {
    get: (_, id) => typeof id === 'string' ? get(id) : undefined,
    has: (_, id) => typeof id === 'string' && get(id) !== undefined,
    ownKeys: () => data.keys.slice(),
    getOwnPropertyDescriptor(_, id) {
      const value = typeof id === 'string' ? get(id) : undefined
      if (value) return { value, configurable: true, enumerable: true }
    },
    set: () => false,
    deleteProperty: () => false,
    defineProperty: () => false
  })
  snapshots.set(table, data)
  return table
}

export function updateCatalog(before: Catalog, changes: [string, Track | null][]) {
  const current = snapshots.get(before)
  const pages = current?.pages.slice()
  let keys = current?.keys
  let removed: Set<string> | undefined
  const copy = current ? undefined : { ...before }
  let searchable = false
  for (const [id, track] of changes) {
    const old = before[id]
    if (!searchable && (!old || !track || searchFields(old) !== searchFields(track))) searchable = true
    if (current && pages && keys) {
      const i = bucket(id)
      if (pages[i] === current.pages[i]) pages[i] = new Map(pages[i])
      if (track) {
        if (!pages[i].has(id)) {
          if (keys === current.keys) keys = keys.slice()
          keys.push(id)
        }
        pages[i].set(id, track)
      } else if (pages[i].delete(id)) {
        ;(removed ??= new Set()).add(id)
      }
    } else if (copy) {
      if (track) Object.defineProperty(copy, id, { value: track, enumerable: true, configurable: true, writable: true })
      else delete copy[id]
    }
  }
  if (removed && keys) keys = keys.filter(key => !removed!.has(key))
  const result = pages && keys ? view({ pages, keys }) : copy!
  if (!searchable) searchVersions.set(result, searchVersion(before))
  patches.set(result, { parent: new WeakRef(before), ids: changes.map(([id]) => id) })
  return result
}
