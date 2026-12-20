import { ncRead } from '../../integrations/neteaseRead'
import { obj, remoteTrack, clean } from '../../media/remote'
import { metadata, resultCount } from '../../catalogue/catalogue'
import { providerPlays } from '../../../shared/playCount'
import { onFlag } from '../../../shared/access'

const numeric = (value: unknown) => /^[1-9]\d{0,19}$/.test(String(value))

export function episode(t: Record<string, unknown>, station?: string) {
  const song = obj(t.mainSong),
    radio = obj(t.radio),
    dj = obj(t.dj)
  const audio = song.id ?? t.mainSongId
  if (!numeric(t.id) || !numeric(audio)) return []
  const result = metadata(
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
  // A paid episode can contain a mainSong with fee=0. The audio ID alone grants no access.
  if (
    Number(t.programFeeType) > 0 &&
    (Number(radio.price) > 0 || Number(radio.radioFeeType) > 0) &&
    ![t.buyed, t.buyedNew, radio.buyed].some(onFlag)
  )
    for (const track of result) track.restricted = true
  return result
}

export async function program(id: string, signal: AbortSignal) {
  if (!numeric(id)) throw Error('id')
  const value = obj((await ncRead('dj/program/detail?id=' + id, signal)).program)
  if (String(value.id) !== id) throw Error('mismatch')
  return episode(value)
}
