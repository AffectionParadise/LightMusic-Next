import { Worker } from 'node:worker_threads'
export function task<T>(
  path: URL,
  workerData: unknown,
  signal?: AbortSignal,
  transferList?: ArrayBuffer[],
  progress?: (value: T) => void
) {
  return new Promise<T>((resolve, reject) => {
    signal?.throwIfAborted()
    const worker = new Worker(path, { workerData, transferList })
    const abort = () => {
      void worker.terminate()
    }
    signal?.addEventListener('abort', abort, { once: true })
    if (progress)
      worker.on('message', (value) => {
        if (value && typeof value === 'object' && 'progress' in value) progress(value.progress)
        else resolve(value)
      })
    else worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => {
      signal?.removeEventListener('abort', abort)
      reject(Error('任务已结束'))
    })
  })
}
