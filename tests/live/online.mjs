import { search, stream, lyrics } from '../../src/services/online.ts'
await Promise.all(
  ['KG', 'NC'].map(async (key) => {
    try {
      const rows = await search('夜曲', key, 1, AbortSignal.timeout(15000))
      console.log(key, 'results', rows.length)
      if (!rows.length) return
      if (key === 'NC') console.log(key, 'lyric', !!(await lyrics(rows[0]).catch(() => null))?.lyric)
      const audio = await stream(rows[0], 'bytes=0-1023', AbortSignal.timeout(12000))
      console.log(key, 'stream response', audio.status, audio.headers.get('content-type'))
      await audio.body?.cancel()
    } catch (e) {
      console.log(key, e.message.slice(0, 100))
    }
  })
)
