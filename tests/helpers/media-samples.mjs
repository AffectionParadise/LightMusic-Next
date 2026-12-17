// Public catalogue IDs only. All links and media come from the actual provider.
export const publicSamples = { XM: ['1026360152', '446127266'], YY: ['2156035', '2347947', '3199990'] }
export function savedSamples(source, remoteTrack) {
  return (publicSamples[source] || []).flatMap((id, i) =>
    remoteTrack(source, id, 'Public sample ' + (i + 1), '', '', 0, source === 'YY')
  )
}
