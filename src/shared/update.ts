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

export type ReleaseInfo = { version: string; notes: string; size: number }
