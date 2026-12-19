import { Worker } from 'node:worker_threads'
export function task<T>(path: URL, workerData: unknown, signal?: AbortSignal, transferList?: ArrayBuffer[]) {
  return new Promise<T>((resolve, reject) => {
    signal?.throwIfAborted()
    const worker = new Worker(path, { workerData, transferList })
    const abort = () => {
      void worker.terminate()
    }
    signal?.addEventListener('abort', abort, { once: true })
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => {
      signal?.removeEventListener('abort', abort)
      reject(Error('任务已结束'))
    })
  })
}

export function metadataTask<T>(data: unknown, signal?: AbortSignal) {
  return task<T>(new URL('./metadata.js', import.meta.url), data, signal)
}
