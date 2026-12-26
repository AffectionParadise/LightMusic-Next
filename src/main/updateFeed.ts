import type { State } from '../shared/model'
import { readReminder, type ReleaseInfo, type UpdateChannel } from '../shared/update'

export function scheduleStartupCheck(
  packaged: boolean,
  profile: string | undefined,
  prefs: () => Pick<State['prefs'], 'autoCheckUpdates' | 'updateReminder'>,
  check: () => void
) {
  if (!packaged || profile || !prefs().autoCheckUpdates) return
  return setTimeout(() => {
    const current = prefs()
    if (!current.autoCheckUpdates) return
    const due = readReminder(current.updateReminder)?.until
    if (!due || due > Date.now()) check()
  }, 12000).unref()
}

export type Config = { publicKey: string; url: string; channel?: UpdateChannel }
type Reader = { check(c: Config, v: string): Promise<{ m: ReleaseInfo | null; envelope: string }> }

export async function latest(api: Reader, stable: Config, current: string, channel: UpdateChannel) {
  const primary = await api.check(stable, current)
  if (channel === 'stable') return { ...primary, config: stable, missing: false }
  const preview: Config = {
    ...stable,
    channel,
    url: stable.url.replace(/latest-([^/]+\.json)$/, 'preview-$1')
  }
  if (preview.url === stable.url) return { ...primary, config: stable, missing: true }
  try {
    const candidate = await api.check(preview, current)
    if (
      candidate.m &&
      (!primary.m || candidate.m.version.localeCompare(primary.m.version, 'en', { numeric: true }) > 0)
    )
      return { ...candidate, config: preview, missing: false }
  } catch (error) {
    if (!(error instanceof Error && error.message === '未发布更新清单')) throw error
    return { ...primary, config: stable, missing: true }
  }
  return { ...primary, config: stable, missing: false }
}
