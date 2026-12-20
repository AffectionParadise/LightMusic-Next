import { ncRead } from '../../integrations/neteaseRead'
import { obj, remoteTrack, clean } from '../../media/remote'
import { metadata, resultCount } from '../../catalogue/catalogue'
import { providerPlays } from '../../../shared/playCount'

const numeric = (value: unknown) => /^[1-9]\d{0,19}$/.test(String(value))

export function episode(t: Record<string, unknown>, station?: string) {
  const song = obj(t.mainSong),
    radio = obj(t.radio),
    dj = obj(t.dj)
  const audio = song.id ?? t.mainSongId
  if (!numeric(t.id) || !numeric(audio)) return []
  return metadata(
    remoteTrack(
      'NC',
      audio,
      t.name || song.name,
      dj.nickname,
      radio.name,
      Number(song.duration || t.duration) / 1000
    ),
    t.coverUrl || radio.picUrl,
    {
      playCount: providerPlays(t),
      listenerCount: resultCount(t.listenerCount),
      programId: t.id,
      releaseId: radio.id ?? station,
      credits: [{ id: dj.userId, name: clean(dj.nickname) }]
    }
  )
}

export async function program(id: string, signal: AbortSignal) {
  if (!numeric(id)) throw Error('id')
  const value = obj((await ncRead('dj/program/detail?id=' + id, signal)).program)
  if (String(value.id) !== id) throw Error('mismatch')
  return episode(value)
}
