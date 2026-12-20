import { obj, rowsOf } from '../media/remote'
import { qualityType } from '../../shared/quality'

type Row = Record<string, unknown>
const positive = (n: unknown) =>
  (typeof n === 'number' || typeof n === 'string') && Number.isFinite(Number(n)) && Number(n) > 0
const hash = (v: unknown) => typeof v === 'string' && /^[a-f\d]{32}$/i.test(v) && !/^0+$/.test(v)
const first = (...tiers: boolean[]) => {
  const index = tiers.indexOf(true)
  return index < 0 ? undefined : index
}
const present = (v: unknown) =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0
const includes = (data: unknown, key: string) =>
  rowsOf(data)
    .slice(0, 64)
    .map((x) => String(x[key] || '').toLowerCase())

// Store only the highest tier advertised by the catalogue, in Java's
// HR/SQ/HQ/MQ/LQ order. It is independent of account access and playback.
export function catalogueQuality(source: string, t: Row): number | undefined {
  const saved = qualityType(t.qualityType)
  if (saved !== undefined) return saved
  switch (source) {
    case 'NC':
      return first(
        present(t.hr) || present(t.hiResMusic),
        present(t.sq) || present(t.sqMusic),
        present(t.h) || present(t.hMusic),
        present(t.m) || present(t.mMusic),
        present(t.l) || present(t.lMusic)
      )
    case 'KG':
      return first(
        [t.ResFileSize, t.res_filesize, t.resFileSize, t.filesize_high].some(positive) ||
          [t.ResFileHash, t.res_hash, t.resHash, t.hrHash, t.hash_high].some(hash),
        [t.SQFileSize, t.sqfilesize, t.filesize_flac].some(positive) ||
          [t.SQFileHash, t.sqhash, t.sqHash, t.hash_flac].some(hash),
        [t.HQFileSize, t['320filesize'], t.filesize_320].some(positive) ||
          [t.HQFileHash, t['320hash'], t.hqHash, t.hash_320].some(hash),
        false,
        [t.FileSize, t.filesize, t.filesize_128].some(positive) || hash(t.hash_128)
      )
    case 'QQ': {
      const f = obj(t.file)
      return first(
        positive(f.size_hires) || positive(t.sizehires),
        positive(f.size_flac) || positive(f.size_ape) || positive(t.sizeflac) || positive(t.sizeape),
        positive(f.size_320mp3) || positive(t.size320),
        positive(f.size_192aac),
        positive(f.size_128mp3) || positive(t.size128) || positive(f.size_96aac)
      )
    }
    case 'KW': {
      const info = String(t.N_MINFO || t.n_minfo || '').toLowerCase()
      const rates = Array.from(info.matchAll(/\bbitrate\s*:\s*(\d+)/g), (m) => m[1])
      const formats = String(t.FORMATS || t.formats || '')
        .toUpperCase()
        .split(/[|,;\s]+/)
      return first(
        rates.includes('4000') || formats.includes('HIRFLAC'),
        rates.includes('2000') || formats.includes('ALFLAC') || formats.includes('AL'),
        rates.includes('320') || formats.includes('MP3H'),
        rates.includes('192'),
        rates.includes('128') || formats.includes('MP3128') || formats.includes('MP3')
      )
    }
    case 'MG': {
      const types = [
        ...includes(t.audioFormats, 'formatType'),
        ...includes(t.rateFormats, 'formatType'),
        ...includes(t.newRateFormats, 'formatType')
      ]
      return first(
        types.includes('zq24'),
        types.includes('sq'),
        types.includes('hq'),
        false,
        types.includes('pq')
      )
    }
    case 'QI': {
      const rates = [...String(t.allRate || '').split(/[^0-9]+/), ...Object.keys(obj(t.rateFileInfo))]
      return first(
        false,
        rates.includes('3000'),
        rates.includes('320'),
        rates.includes('192'),
        rates.includes('128')
      )
    }
    case 'QS': {
      const types = includes(t.bit_rates, 'quality')
      return first(...['hi_res', 'lossless', 'highest', 'higher', 'medium'].map((q) => types.includes(q)))
    }
  }
}
