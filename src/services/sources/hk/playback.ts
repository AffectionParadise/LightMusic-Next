import {
  allowed,
  checkVideoAccess,
  videoRendition,
  checkLength,
  validatedUrl
} from '../../media/mediaPolicy'
import { offFlag, onFlag, setFlag } from '../../../shared/access'
import { type PlaybackRequest } from '../contract'
import { field, obj, mediaRows } from '../../media/remote'
import { get } from '../../catalogue/catalogue'

export async function media({ song, id, purpose, quality, signal }: PlaybackRequest) {
  allowed(song.video && /^\d+$/.test(id))
  const r = await get('https://haokan.baidu.com/v?vid=' + id + '&_format=json', signal)
  const meta = obj(field(r, 'data', 'apiData', 'curVideoMeta'))
  allowed(!setFlag(meta.is_pay_column) && !setFlag(meta.is_preview))
  checkVideoAccess(meta, purpose)
  allowed(meta.id == null || String(meta.id) === id)
  allowed(meta.vid == null || String(meta.vid) === id)
  checkLength(song, meta.duration)
  if (purpose === 'download' && !onFlag(meta.canDownload))
    allowed(offFlag(meta.is_pay_column) && offFlag(meta.video_status) && Number(meta.duration) > 0)
  const levels: Record<string, number> = { '1080p': 1080, sc: 720, hd: 480, sd: 0 }
  const rows = mediaRows(meta.clarityUrl)
    .filter((t) => t.url && levels[String(t.key)] <= quality)
    .sort((a, b) => levels[String(b.key)] - levels[String(a.key)])
  return videoRendition(rows, purpose, (row) => validatedUrl(row.url))
}
