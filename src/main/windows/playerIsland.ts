import { join } from 'node:path'
import type { BrowserWindow } from 'electron'
import type { Command } from '../../shared/model'
import type { VisitCredit } from '../../shared/trackCredits'
import type { Library } from '../library/library'
import { mediaLyrics } from '../../services/lyrics/songLyrics'
import { lyrics, search } from '../../services/online'
import { IslandMemory } from './islandMemory'
import { musicIsland } from './island'
import { playerDisplay } from './playerWindowFrames'

export function createPlayerIsland({
  lib, base, dir, command, refresh, broadcast, isExiting, visitCredit, mainWindow
}: {
  lib: Library
  base: string
  dir: string
  command: (command: Command) => Promise<string>
  refresh: () => void
  broadcast: (channel: string, value: unknown) => void
  isExiting: () => boolean
  visitCredit: VisitCredit
  mainWindow: () => BrowserWindow | undefined
}) {
  const s = lib.s
  let island: ReturnType<typeof musicIsland> | undefined
  const islandMemory = new IslandMemory(
    lib.bounds.island,
    (data) => {
      lib.bounds.island = data
      lib.later()
    },
    (status) => {
      s.islandPosition = status
      if (!isExiting()) {
        broadcast('state', s)
        island?.layout()
      }
    }
  )
  s.islandPosition = islandMemory.status
  lib.onSaveResult = (ok) => islandMemory.saved(ok)

  type IslandCommand = { type: 'island' } | Extract<Command, { type: 'islandPosition' }>
  function handle(c: IslandCommand) {
    if (c.type === 'islandPosition' && c.action === 'revokeOnline' && !island) return ''
    if (c.type === 'islandPosition' && (island || c.action !== 'find')) {
      if (island) island.setting(c.action)
      else {
        islandMemory.setting(c.action)
        if (!islandMemory.remember) islandMemory.close()
      }
      return ''
    }
    if (island) {
      island.close()
      return ''
    }
    const next = musicIsland({
      visit: visitCredit,
      memory: islandMemory,
      home: () => playerDisplay(mainWindow()),
      url: base,
      preload: join(dir, '../preload/island.cjs'),
      lookup: (song, online, preferred, signal, onLocalCover) =>
        mediaLyrics(song, lib.data, online, preferred, signal, { search, lyrics }, onLocalCover),
      state: () => s,
      send: command,
      permission: (online) => {
        if (island !== next || isExiting() || s.islandOnline === online) return
        s.islandOnline = online
        broadcast('state', s)
      },
      closed: () => {
        if (island !== next) return
        island = undefined
        s.island = false
        s.islandOnline = undefined
        if (!isExiting()) refresh()
      }
    })
    island = next
    if (c.type === 'islandPosition') island.setting('find')
    s.island = true
    refresh()
    return ''
  }
  return {
    handle,
    active: () => !!island,
    close: () => island?.close(),
    broadcast: (channel: string, value: unknown) => island?.broadcast(channel, value)
  }
}
