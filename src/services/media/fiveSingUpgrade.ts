import type { Link } from '../sources/contract'

// 5sing 一次下载授权可含多种编码，仅在原下载完成且明确升级时提供一次更高档位。禁止持久化或用于权限被拒后的恢复。
type Offer = { id: string; until: number; links: string[] }
const pending = new WeakMap<Link, Offer>()
const originals = new WeakMap<object, Offer>()

export function offerFiveSing(link: Link, id: string, links: string[]) {
  if (links.length) pending.set(link, { id, until: Date.now() + 30000, links })
}

export function bindFiveSing(link: Link, job: object) {
  const offer = pending.get(link)
  pending.delete(link)
  originals.delete(job)
  if (!offer || offer.until <= Date.now()) return
  originals.set(job, offer)
  setTimeout(() => {
    if (originals.get(job) === offer) originals.delete(job)
  }, offer.until - Date.now()).unref()
}

export function takeFiveSing(original: object, id: string): Link | undefined {
  const offer = originals.get(original)
  originals.delete(original)
  if (!offer || offer.id !== id || offer.until <= Date.now()) return
  const [url, ...backups] = offer.links
  return { url, backups, format: '' }
}
