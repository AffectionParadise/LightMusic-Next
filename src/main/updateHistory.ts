import type { ReleaseEntry } from '../shared/update'

const endpoint = 'https://api.github.com/repos/AffectionParadise/LightMusic-Next/releases?per_page=20'
let active: AbortController | undefined

export function closeUpdateHistory() {
  active?.abort()
  active = undefined
}

export function releaseEntries(raw: unknown): ReleaseEntry[] {
  if (!Array.isArray(raw)) throw Error('Invalid releases')
  const entries: ReleaseEntry[] = []
  for (const row of raw.slice(0, 20)) {
    if (
      !row ||
      row.draft ||
      typeof row.tag_name !== 'string' ||
      !/^v\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(row.tag_name)
    )
      continue
    const notes = typeof row.body === 'string' ? row.body : ''
    entries.push({
      version: row.tag_name.slice(1),
      preview: row.prerelease === true,
      date:
        typeof row.published_at === 'string' && /^\d{4}-\d\d-\d\dT/.test(row.published_at)
          ? row.published_at.slice(0, 10)
          : '',
      notes: notes.length > 8000 ? notes.slice(0, 7999) + '…' : notes
    })
  }
  return entries
}

// Public context only. History never selects an installer or influences the signed feed.
export async function updateHistory() {
  closeUpdateHistory()
  const controller = new AbortController()
  active = controller
  try {
    const response = await fetch(endpoint, {
      redirect: 'error',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      headers: { Accept: 'application/vnd.github+json' }
    })
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      return ''
    }
    const chunks: Uint8Array[] = []
    let length = 0
    const reader = response.body.getReader()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.length
      if (length > 4 * 1024 * 1024) {
        await reader.cancel()
        return ''
      }
      chunks.push(value)
    }
    return JSON.stringify(releaseEntries(JSON.parse(Buffer.concat(chunks).toString())))
  } catch {
    return ''
  } finally {
    if (active === controller) active = undefined
  }
}
