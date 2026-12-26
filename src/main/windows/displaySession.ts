// Chromium shares page zoom by origin. A nonpersistent session keeps every
// auxiliary surface at its own native size, even with the same renderer URL.
export const displayPartition = 'lightmusic-displays'

// Apply only to the player's own windows. External sign-in pages keep their
// browser behavior. File and permission pickers remain owned by the OS.
export const playerUI = { disableDialogs: true, spellcheck: false } as const
