export function container(start: Buffer, video: boolean) {
  if (start.toString('ascii', 4, 8) === 'ftyp') return video ? 'video/mp4' : 'audio/mp4'
  if (video) return ''
  const magic = start.toString('ascii', 0, 4)
  if (magic === 'OggS') return 'audio/ogg'
  if (magic === 'FORM' && ['AIFF', 'AIFC'].includes(start.toString('ascii', 8, 12))) return 'audio/aiff'
  if (magic === 'RIFF' && start.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav'
  if (magic === 'fLaC') return 'audio/flac'
  if (start[0] === 255 && (start[1] & 246) === 240) return 'audio/aac'
  if (magic.startsWith('ID3') || (start[0] === 255 && (start[1] & 224) === 224)) return 'audio/mpeg'
  return ''
}
