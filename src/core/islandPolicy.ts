export function islandWindowPolicy(platform: NodeJS.Platform = process.platform) {
  return platform === 'darwin'
    ? { level: 'floating' as const, visibleOnAllWorkspaces: false, visibleOnFullScreen: false }
    : {
        level: platform === 'win32' ? ('pop-up-menu' as const) : ('floating' as const),
        visibleOnAllWorkspaces: false,
        visibleOnFullScreen: true
      }
}
