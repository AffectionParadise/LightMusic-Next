// Only request the beginning of the file. Never persist service links, IDs or media.
export async function sampleTracks({
  items,
  source,
  time,
  reason,
  output,
  online,
  javaResolvers = false,
  playbackRestricted,
  qiVideo
}) {
  const { stream, deliveredSource, lyrics } = online
  output.count = items.length
  if (items.some((t) => t.remote?.catalogueMatch))
    output.scope = source === 'BI' ? 'chart excerpt only' : 'public catalogue only'
  if (items.some((t) => t.remote?.suggestion)) output.scope = 'suggestions only'
  for (const song of items.filter((t) => !playbackRestricted(t)).slice(0, source === 'QS' ? 6 : 3)) {
    if (!song.video && !output.lyrics) {
      try {
        output.lyrics = !!(await lyrics(song, time()))?.lyric
      } catch {
        output.lyrics = false
      }
    }
    for (const purpose of ['play', 'download']) {
      if (output[purpose]?.bytes) continue
      try {
        let r
        if (song.video && song.source === 'QI' && purpose === 'play') {
          const text = await (await qiVideo(song, 'index.m3u8', 720, time())).text()
          const token = text
            .split('\n')
            .find((s) => s.startsWith('light://'))
            ?.split('/')
            .pop()
          if (!token) throw Error('schema')
          r = await qiVideo(song, token, 720, time(), 'bytes=0-8191')
        } else
          r = await stream(
            song,
            'bytes=0-8191',
            time(),
            song.video ? 720 : 128000,
            purpose,
            false,
            javaResolvers
          )
        const reader = r.body.getReader()
        try {
          const { value } = await reader.read()
          if (!value?.length) throw new Error('empty')
          const signature = Buffer.from(value.slice(0, 12))
          const media =
            value[0] === 71 && value[188] === 71
              ? 'mpegts'
              : signature.includes('ftyp')
                ? 'mp4'
                : signature.includes('fLaC')
                  ? 'flac'
                  : signature.includes('ID3') || signature[0] === 255
                    ? 'mpeg'
                    : 'unknown'
          output[purpose] = {
            via: deliveredSource(song, r),
            status: r.status,
            mime: r.headers.get('content-type')?.split(';')[0],
            bytes: Math.min(8192, value.length),
            media
          }
        } finally {
          await reader.cancel()
        }
      } catch (e) {
        output[purpose] = reason(e)
      }
    }
    if (output.play?.bytes && output.download?.bytes) break
  }
}
