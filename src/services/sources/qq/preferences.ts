import type { MusicPreference } from '../../../shared/sourceAccounts'
import type { AccountClient, ProviderAccount } from '../../integrations/sourceAccount'
import { musicRpc } from '../../integrations/qqAccount'
import { obj, responseBytes } from '../../media/remote'

type Row = MusicPreference & { black?: boolean }

// The page includes unrelated private recommendations. Extract just one bounded JSON
// object, without evaluating script, and discard everything outside the score table.
function firstPage(html: string) {
  const marker = /\b__ssrFirstPageData__\s*=\s*\{/g
  if (!marker.test(html)) throw Error('unavailable')
  const start = marker.lastIndex - 1
  if (marker.test(html)) throw Error('unavailable')
  let quoted = false
  let depth = 0
  const end = Math.min(html.length, start + 512 * 1024)
  for (let i = start; i < end; i++) {
    const c = html[i]
    if (quoted && c === '\\') i++
    else if (c === '"') quoted = !quoted
    else if (!quoted && c === '{') depth++
    else if (!quoted && c === '}' && --depth === 0)
      return obj(JSON.parse(html.slice(start, i + 1)))
  }
  throw Error('unavailable')
}

async function read(client: AccountClient): Promise<Row[]> {
  client.signal.throwIfAborted()
  const page = await client.fetch('https://i.y.qq.com/n2/m/client/preferences_set_v2/index.html', {
    method: 'GET',
    signal: client.signal,
    cache: 'no-store',
    redirect: 'error',
    headers: {
      Referer: 'https://y.qq.com/',
      'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 QQMusic/14.0'
    }
  })
  const data = firstPage(new TextDecoder('utf-8', { fatal: true }).decode(await responseBytes(page, 1024 * 1024)))
  const scores = obj(data.data).ProfileScore
  if (data.code !== 0 || !Array.isArray(scores) || !scores.length || scores.length > 32)
    throw Error('unavailable')
  const seen = new Set<string>()
  return scores.map(value => {
    const { ProfileKey: key, ProfileName: name, CurrentScore: score, IsBlack: black } = obj(value)
    if (typeof key !== 'string' || !/^\d{1,12}$/.test(key) || seen.has(key) ||
      typeof name !== 'string' || !name.trim() || name.length > 128 ||
      typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 100)
      throw Error('unavailable')
    seen.add(key)
    return { key, name: name.trim(), score, black: typeof black === 'boolean' ? black : undefined }
  })
}

function view(rows: Row[]) {
  return {
    writable: rows.every(row => row.black !== undefined),
    profiles: rows.map(({ key, name, score }) => ({ key, name, score }))
  }
}

// SourceAccounts serializes this entire operation with other requests for the account.
// Fresh values for all untouched rows (including flags) take precedence over the draft.
export const musicPreferences: NonNullable<ProviderAccount['musicPreferences']> =
  async (client, changes, beforeWrite) => {
    const current = await read(client)
    if (!changes) return view(current)
    if (!current.every(row => row.black !== undefined)) throw Error('unavailable')
    const updates = new Map<string, number>()
    for (const { key, from, score } of changes) {
      const choice = key === '10008' || key === '10009'
      if (updates.has(key) || !Number.isInteger(score) || score < 1 || score > 99 ||
        (choice && ![25, 50, 75].includes(score))) throw Error('unsupported')
      const row = current.find(r => r.key === key)
      if (!row || (row.score !== from && row.score !== score)) throw Error('changed')
      updates.set(key, score)
    }
    if (current.every(row => !updates.has(row.key) || updates.get(row.key) === row.score))
      return view(current)
    const expected = current.map(row => ({ ...row, score: updates.get(row.key) ?? row.score }))
    client.signal.throwIfAborted()
    beforeWrite()
    await musicRpc(client, 'music.recommend.UserProfileSettingSvr', 'SetUserProfile', {
      Profiles: expected.map(row => ({
        ProfileKey: row.key, Score: row.score, IsSetBlack: row.black ? 1 : 0, IsAdjust: 0
      }))
    })
    const after = await read(client)
    if (after.length !== expected.length ||
      expected.some(row => !after.some(r => r.key === row.key && r.score === row.score && r.black === row.black)))
      throw Error('uncertain')
    return view(after)
  }
