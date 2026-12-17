import { installedSources, sourceManifest } from '../../shared/sources'
import type { SourceAdapter } from './contract'
const modules = import.meta.glob<SourceAdapter>('./*/index.ts', { eager: true, import: 'default' })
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
