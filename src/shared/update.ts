export const projectUrl = 'https://github.com/AffectionParadise/LightMusic-Next'

// The release generator links to versioned documentation and GitHub release pages.
// Keep this allowlist at the command boundary as well as in the renderer.
export function isReleaseLink(url: string) {
  if (url.length > 512 || !url.startsWith(projectUrl + '/')) return false
  const path = url.slice(projectUrl.length + 1)
  return /^(?:releases(?:\/(?:latest|tag\/v\d+\.\d+\.\d+))?|commit\/[a-f0-9]{40}|issues(?:\/\d+)?|blob\/(?:main|v\d+\.\d+\.\d+)\/(?:docs\/(?:[\w-]+\/)*[\w.-]+|README(?:\.en)?)\.md)(?:#[\p{L}\p{N}_-]+)?$/u.test(
    path
  )
}

export type UpdateChannel = 'stable' | 'preview'
export type ReleaseInfo = { version: string; notes: string; size: number; channel?: UpdateChannel }
export type ReleaseEntry = { version: string; notes: string; date: string; preview: boolean }
export type UpdateTransfer = {
  mode: 'full' | 'resume' | 'delta' | 'fallback'
  speed: number
  received: number
  total: number
}

export const day = 24 * 60 * 60 * 1000
export function readReminder(value: unknown) {
  if (typeof value !== 'string') return
  const match = /^(stable|preview):(\d{1,6}\.\d{1,6}\.\d{1,6}):(0|[1-9]\d{12})$/.exec(value)
  if (match) return { channel: match[1], version: match[2], until: Number(match[3]) }
}
export function suppressUpdate(value: string, channel: UpdateChannel, version: string, now = Date.now()) {
  const item = readReminder(value)
  return item?.channel === channel && item.version === version && (!item.until || item.until > now)
}
