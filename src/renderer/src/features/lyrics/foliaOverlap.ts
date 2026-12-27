import { resolvePalette } from '../../../../core/palette'
import type { Theme } from '../../../../core/theme'
import catalog from '../../../../shared/catalog.json'
import { lyricFamily } from '../../../../shared/fonts'
import { active, type State } from '../../../../shared/model'
import { largeCover } from '../../../../shared/picture'
import { privateMode } from '../../../../shared/playHistory'
import { visualOverlap } from '../../audio/visualOverlap'

// Only the main Monet canvas advertises followsSongHandoff in Folia 0.8.6.
// Do not request artwork, sample colors, fetch lyrics or create a binding here.
export function overlapTarget(s: State, animated: boolean) {
  const p = s.prefs
  if (!animated || p.style !== 'monet' || p.transition !== 'automix' || !s.playing ||
      s.error || s.stopping || s.deferred || privateMode(s) || s.privateTrack ||
      !s.next || !s.nextKey || s.nextKey === s.current ||
      s.autoMix?.session !== s.session || s.autoMix.key !== s.nextKey) return
  const current = active(s)
  const next = s.tracks[s.next]
  if (!current || current.video || !next || next.id === current.id || next.id !== s.next ||
      next.video || next.missing || next.restricted || Object.hasOwn(Object.prototype, next.id) ||
      s.queue.find(item => item.key === s.nextKey)?.id !== next.id) return
  const binding = ['off','custom'].includes(p.songThemeMode) ? '' : p.songThemes[next.id]
  const themes: Theme[] = [...catalog.themes, ...s.themes]
  const assigned = binding && binding !== '-' && !s.themeArchive.includes(binding)
    ? themes.find(item => item.id === binding) : undefined
  const accent = /^#[\da-f]{6}$/i.test(binding) ? binding : ''
  const theme = resolvePalette(assigned ?? themes.find(item => item.id === p.theme) ?? themes[0],
    { ...p, coverAccent: !!accent, blendCover: false }, s.dark, accent)
  const original = p.foliaColor === 'original'
  const detail = !original && theme.folia ? theme.folia[theme.mode === 'LIGHT' ? 'light' : 'dark'] : undefined
  const cover = next.cover && /^light:\/\/(?:cover|art)\/[\w.-]+(?:\?(?:tile|large))?$/.test(next.cover)
    ? largeCover(next.cover) : undefined
  return {
    session: s.session, key: s.nextKey,
    song: {
      seed: next.id, songTitle: next.title, songArtist: next.artist, songAlbum: next.album, coverUrl: cover,
      theme: {
        name: 'LightMusic',
        backgroundColor: original ? '#14141c' : theme.background,
        primaryColor: original ? '#ffffff' : theme.colors.textPrimary,
        secondaryColor: original ? '#ffffff' : theme.colors.textPrimary,
        accentColor: original ? '#88bbff' : theme.colors.accent,
        fontStyle: detail?.fontStyle ?? 'sans',
        fontFamily: lyricFamily(p) || 'Microsoft YaHei',
        animationIntensity: detail?.animationIntensity ?? 'normal'
      }
    }
  }
}

export function bindOverlap(port: Pick<MessagePort, 'postMessage'>,
  target: NonNullable<ReturnType<typeof overlapTarget>>, feed = visualOverlap) {
  let announced = -1
  return feed.observe(frame => {
    if (!frame || frame.session !== target.session || frame.key !== target.key || frame.id !== target.song.seed) {
      announced = -1
      port.postMessage({ overlap: null })
      return
    }
    const { serial, session, progress, incoming } = frame
    port.postMessage({ overlap: {
      serial, session, progress, incoming,
      ...(announced !== serial && { song: target.song })
    } })
    announced = serial
  })
}
