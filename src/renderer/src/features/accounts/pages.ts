import type { PersonalFeed, PersonalPage, PersonalItem } from '../../../../shared/sourceAccounts'

export type Loaded = Omit<PersonalPage, 'items'> & {
  items: (PersonalItem & { page: number })[]
  signatures: string[]
  stopped: boolean
}
function signature(items: PersonalItem[]) {
  return JSON.stringify(items.map((row) => row.group ? [row.group, row.identity ?? row.key] : row.identity ?? row.key))
}
export function appendPage(
  previous: Loaded | undefined,
  page: PersonalPage,
  n: number,
  feed: PersonalFeed
): Loaded {
  const token = signature(page.items),
    signatures = previous?.signatures ?? []
  // Histories and playlist members can legitimately repeat. Compare full page
  // signatures before filtering overlaps in set-like collections only.
  const duplicate = !!previous && page.items.length > 0 && signatures.includes(token)
  const seen =
    feed === 'playlist' || feed.startsWith('recent') || feed === 'dailyHistory'
      ? undefined
      : new Set(previous?.items.map((row) => row.identity))
  const incoming = duplicate ? [] : page.items.filter((item) => !item.identity || !seen?.has(item.identity))
  const knownGap = ((feed === 'playlist' || feed === 'cloud') && (page.missing ?? 0) > 0) ||
    (feed === 'dailyHistory' && !page.items.length)
  const stopped = duplicate || (!incoming.length && !knownGap && page.more) || (n >= 1700 && page.more)
  return {
    ...(page.variants && { variants: page.variants, selectedVariant: page.selectedVariant }),
    items: [...(previous?.items ?? []), ...incoming.map((item) => ({ ...item, page: n }))],
    missing: (previous?.missing ?? 0) + (duplicate ? 0 : (page.missing ?? 0)),
    more: page.more && !stopped,
    signatures: [...signatures, token],
    stopped
  }
}

// Only refresh opaque keys after verifying the whole original page, never
// submit the original action. Reordered/removed rows require a full refresh.
export function replaceKeys(data: Loaded, n: number, page: PersonalPage): Loaded | undefined {
  if (!page.items.every((i) => i.identity) || data.signatures[n - 1] !== signature(page.items)) return
  const old = data.items.filter((i) => i.page === n)
  if (old.length !== page.items.length || signature(old) !== signature(page.items)) return
  let i = 0
  return {
    ...data,
    items: data.items.map((item) => (item.page === n ? { ...page.items[i++], page: n } : item))
  }
}
