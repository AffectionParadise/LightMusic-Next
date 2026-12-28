import { setTimeout as delay } from 'node:timers/promises'

// 每次轮询都检查 IPC 完成值，不能只看 Promise 对象是否为真。
export async function completedDownload(page, timeout = 10000) {
  const deadline = Date.now() + timeout
  let job
  do {
    job = await page.evaluate(async () => (await window.light.initial()).jobs[0])
    if (job?.state === '已完成') return job
    if (job?.state === '失败' || job?.state === '已取消') break
    await delay(40)
  } while (Date.now() < deadline)
  throw new Error(`Download did not complete (${job?.state ?? 'no job'}, ${job?.bytes ?? 0} bytes)`)
}
