import { task } from '../services/worker'
export { task }

export function metadataTask<T>(data: unknown, signal?: AbortSignal) {
  return task<T>(new URL('./metadata.js', import.meta.url), data, signal)
}
