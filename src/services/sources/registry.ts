import { installedSources, sourceManifest } from '../../shared/sources'
import type { SourceAdapter, SourceFactory } from './contract'
const definitions = import.meta.glob<SourceAdapter | SourceFactory>('./*/index.ts', {
  eager: true,
  import: 'default'
})
const modules: Record<string, SourceAdapter> = Object.fromEntries(
  Object.entries(definitions).map(([path, adapter]) => [
    path,
    typeof adapter === 'function' ? adapter(sourceAdapter) : adapter
  ])
)
export function sourceAdapter(id?: string): SourceAdapter | undefined {
  return id && sourceManifest(id) ? modules['./' + id.toLowerCase() + '/index.ts'] : undefined
}
export function requireSource(id: string) {
  const adapter = sourceAdapter(id)
  if (!adapter) throw Error('source')
  return adapter
}
// An incomplete installation is a packaging error, never route it to another provider.
for (const id of installedSources) {
  const adapter = requireSource(id)
  const manifest = sourceManifest(id)!
  if (Boolean(adapter.media || adapter.link || adapter.playbackTarget) !== manifest.playable)
    throw Error('Inconsistent media capability: ' + id)
  if (Boolean(adapter.lyrics) !== manifest.lyrics) throw Error('Inconsistent lyric capability: ' + id)
}
