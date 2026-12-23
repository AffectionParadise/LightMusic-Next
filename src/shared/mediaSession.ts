import type { Command, Track } from './model'

export function artworkDimensions(width: number, height: number, size: string) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
      width * height > 35_000_000 || !['300', '512', '1024', 'original'].includes(size)) return
  const longest = Math.max(width, height)
  const scale = Math.min(1, (size === 'original' ? 4096 : Number(size)) / longest)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export function systemArtworkURL(src: string | undefined, size: string) {
  if (size === 'off' || !src || !/^light:\/\/(?:cover|art)\/[^/?#]+(?:\?[^#]*)?$/.test(src)) return
  return size === 'original' && src.startsWith('light://art/') ? src.split('?')[0] + '?large' : src
}

export function smtcDisplay(track: Track | undefined, hidden: boolean, size: string) {
  if (!track) return
  if (hidden) return { info: { title: 'LightMusic', artist: '', album: '' } }
  return {
    info: {
      title: track.title?.slice(0, 384),
      artist: track.artist?.slice(0, 384),
      album: track.album?.slice(0, 384)
    },
    src: systemArtworkURL(track.cover, size)
  }
}

export function smtcCommand(line: string, session: number, playing: boolean, duration: number): Command | undefined {
  const match = /^(\d+) (Play|Pause|Previous|Next|Seek)(?: (\d+))?$/.exec(line)
  if (!match || Number(match[1]) !== session || (match[2] !== 'Seek' && match[3])) return
  switch (match[2]) {
    case 'Play': return playing ? undefined : { type: 'toggle' }
    case 'Pause': return playing ? { type: 'toggle' } : undefined
    case 'Next': return { type: 'next' }
    case 'Previous': return { type: 'previous' }
    case 'Seek': {
      const ticks = Number(match[3])
      if (Number.isSafeInteger(ticks) && duration > 0 && ticks / 1e7 <= duration)
        return { type: 'seek', session, time: ticks / 1e7 }
    }
  }
}
