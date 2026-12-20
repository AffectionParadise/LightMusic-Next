// The viewer and command palette can both receive preview-only URLs.
// Only internal image handles can be resolved by the main process.
export function canSaveArtwork(src: unknown): src is string {
  return typeof src === 'string' && src.length <= 650 && /^light:\/\/(cover|theme|art)\/[^/?#\\\s]+$/.test(src)
}
