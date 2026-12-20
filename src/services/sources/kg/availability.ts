import { kgCatalogue, kgClient } from '../../catalogue/kgCatalogue'
import { obj, rowsOf } from '../../media/remote'
import { deniesDownload, hasPlaybackBlock } from '../../../shared/access'
import { fileHash, numeric } from './records'

// Advisory metadata only. Never grant a download or cache an address here.
export async function downloadTiers(mix: string, album: string, hash: string, signal: AbortSignal) {
  const { appid, clientver } = kgClient()
  const data = await kgCatalogue(
    '/v2/get_res_privilege/lite',
    signal,
    {},
    {
      appid,
      area_code: 1,
      behavior: 'download',
      clientver,
      need_hash_offset: 1,
      relate: 1,
      support_verify: 1,
      resource: [{ type: 'audio', page_id: 0, hash: hash.toLowerCase(), album_id: album }],
      qualities: ['128', '320', 'flac', 'high']
    },
    'media.store.kugou.com'
  )
  const rows = rowsOf(data.list)
  const row = rows[0]
  if (
    rows.length !== 1 ||
    !mix ||
    !album ||
    !hash ||
    numeric(row.album_audio_id) !== mix ||
    numeric(row.album_id) !== album ||
    fileHash(row.hash).toLowerCase() !== hash.toLowerCase() ||
    Number(row._errno) !== 0 ||
    Number(row.is_publish) !== 1 ||
    ![0, 1].includes(Number(row.status))
  )
    return
  const levels = new Map([
    [2, '128 kbps'],
    [4, '320 kbps'],
    [5, 'FLAC'],
    [6, 'Hi-Res']
  ])
  const found = new Set<string>()
  for (const item of [row, ...rowsOf(row.relate_goods)]) {
    const name = levels.get(Number(item.level))
    if (
      name &&
      numeric(item.album_id) === album &&
      numeric(item.album_audio_id) === mix &&
      fileHash(item.hash) &&
      Number(item._errno) === 0 &&
      Number(item.is_publish) === 1 &&
      Number(item.status) === 1 &&
      Number(item.pay_type) === 0 &&
      Number(obj(item.info).filesize) > 0 &&
      !deniesDownload(item) &&
      !hasPlaybackBlock(item)
    )
      found.add(name)
  }
  return [...found]
}
