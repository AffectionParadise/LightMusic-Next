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
    let online = false
    let fallback: ReturnType<typeof setTimeout> | undefined
    // Electron 注入初始化脚本时直接终止线程会触发 node_init 异常。取消立即生效，等线程就绪再回收。
    function stop() {
      clearTimeout(fallback)
      worker.off('online', started)
      void worker.terminate()
    }
    function started() {
      online = true
      if (signal?.aborted) stop()
    }
    function abort() {
      reject(signal?.reason)
      if (online) stop()
      else {
        // 异常启动或调试断点不能让取消的任务无限驻留。
        fallback = setTimeout(stop, 1000)
        fallback.unref()
      }
    }
    if (signal) {
      worker.once('online', started)
      signal.addEventListener('abort', abort, { once: true })
    }
    if (progress)
      worker.on('message', (value) => {
        if (signal?.aborted) return
        if (value && typeof value === 'object' && 'progress' in value) progress(value.progress)
        else resolve(value)
      })
    else worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => {
      clearTimeout(fallback)
      worker.off('online', started)
      signal?.removeEventListener('abort', abort)
      reject(Error('任务已结束'))
    })
  })
}
