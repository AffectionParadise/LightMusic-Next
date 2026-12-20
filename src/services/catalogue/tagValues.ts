import {
  ByteVector,
  type File,
  Picture,
  PictureType,
  TagTypes,
  Id3v2Tag,
  Id3v2FrameIdentifiers as Frames,
  Id3v2PopularimeterFrame as Rating,
  Id3v2UserTextInformationFrame as Custom,
  XiphComment,
  Mpeg4AppleTag
} from 'node-taglib-sharp'
import { tagFields, type TagField } from '../../shared/tags'
import type { TagPatch } from '../../shared/model'
const custom = {
  version: 'VERSION',
  lyricist: 'LYRICIST',
  mood: 'MOOD',
  occasion: 'OCCASION',
  language: 'LANGUAGE',
  country: 'COUNTRY',
  rating: 'RATING'
}
const ids = { version: Frames.TIT3, lyricist: Frames.TEXT, mood: Frames.TMOO, language: Frames.TLAN }
function extended(file: File, path: string, field: keyof typeof custom, value?: string) {
  const key = custom[field]
  const writing = value !== undefined
  const type = /\.(flac|ogg|opus)$/i.test(path)
    ? TagTypes.Xiph
    : /\.m4a$/i.test(path)
      ? TagTypes.Apple
      : TagTypes.Id3v2
  const tag = file.getTag(type, writing)
  if (tag instanceof XiphComment) {
    if (writing) {
      if (value) tag.setFieldAsStrings(key, value)
      else tag.removeField(key)
    }
    return tag.getFieldFirstValue(key)
  }
  if (tag instanceof Mpeg4AppleTag) {
    if (writing) tag.setItunesStrings('com.apple.iTunes', key, ...(value ? [value] : []))
    return tag.getFirstItunesString('com.apple.iTunes', key)
  }
  if (tag instanceof Id3v2Tag) {
    if (field === 'rating') {
      let frame = tag.frames.find((f): f is Rating => f instanceof Rating)
      if (writing) {
        if (value) {
          if (!frame) {
            frame = Rating.fromUser('LightMusic')
            tag.addFrame(frame)
          }
          frame.rating = Number(value)
        } else if (frame) tag.removeFrame(frame)
      }
      return frame ? String(frame.rating) : ''
    }
    if (field in ids && (field !== 'mood' || tag.version >= 4)) {
      const id = ids[field as keyof typeof ids]
      if (writing) {
        if (value) tag.setTextFrame(id, value)
        else tag.removeFrames(id)
      }
      return tag.getTextAsString(id)
    }
    let frame = tag.frames.find(
      (f): f is Custom => f instanceof Custom && f.description?.toUpperCase() === key
    )
    if (writing) {
      if (value) {
        if (!frame) {
          frame = Custom.fromDescription(key)
          tag.addFrame(frame)
        }
        frame.text = [value]
      } else if (frame) tag.removeFrame(frame)
    }
    return frame?.text?.[0]
  }
  if (writing) throw Error('Tag format unavailable')
}
function fieldValue(file: File, path: string, key: TagField, value?: string) {
  const tag = file.tag
  switch (key) {
    case 'track':
    case 'trackCount':
    case 'disc':
    case 'discCount':
      if(value!==undefined)tag[key]=Number(value)
      return String(tag[key]||'')
    case 'conductor':
      if(value!==undefined)tag.conductor=value
      return tag.conductor
    case 'albumArtist':
    case 'composer': {
      const field=key==='albumArtist'?'albumArtists':'composers'
      if(value!==undefined)tag[field]=value?[value]:[]
      return tag[field]?.join(' / ')
    }
    case 'artist':
    case 'genre': {
      const list = key === 'artist' ? 'performers' : 'genres'
      if (value !== undefined) tag[list] = value ? [value] : []
      return tag[list]?.join(' / ')
    }
    case 'year':
    case 'bpm': {
      const field = key === 'bpm' ? 'beatsPerMinute' : 'year'
      if (value !== undefined) tag[field] = Number(value)
      return String(tag[field] || '')
    }
    case 'key':
    case 'recordLabel':
    case 'title':
    case 'album':
    case 'lyrics':
    case 'comment':
    case 'copyright': {
      const field = key === 'key' ? 'initialKey' : key === 'recordLabel' ? 'publisher' : key
      if (value !== undefined) tag[field] = value
      return tag[field]
    }
    default:
      return extended(file, path, key, value)
  }
}
export function readFields(file: File, path: string) {
  return Object.fromEntries(tagFields.map(([k]) => [k, fieldValue(file, path, k) || ''])) as Record<
    TagField,
    string
  >
}
function front(type: PictureType) {
  return type === PictureType.FrontCover || type === PictureType.Other
}
export function writeFields(file: File, path: string, patch: TagPatch) {
  // ID3v2.2/3 interpret "/" in TPE1 as an artist separator, even in AC/DC.
  if (patch.artist?.includes('/') && /\.(mp3|aiff?)$/i.test(path)) {
    const id3 = file.getTag(TagTypes.Id3v2, true)
    if (id3 instanceof Id3v2Tag && id3.version < 4) {
      // Older ID3 tags use TXXX:MOOD. Keep it readable after moving to TMOO.
      const mood = extended(file, path, 'mood')
      if (mood) extended(file, path, 'mood', '')
      id3.version = 4
      if (mood && patch.mood === undefined) extended(file, path, 'mood', mood)
    }
  }
  for (const [key] of tagFields) if (patch[key] !== undefined) fieldValue(file, path, key, patch[key])
  if (patch.cover !== undefined) {
    const pics = [...(file.tag.pictures || [])]
    const old = pics.findIndex((x) => x.type === PictureType.FrontCover)
    const index = old >= 0 ? old : pics.findIndex((x) => x.type === PictureType.Other)
    if (index >= 0) pics.splice(index, 1)
    if (patch.cover) {
      const [type, data] = patch.cover.split(',')
      pics.unshift(
        Picture.fromFullData(
          ByteVector.fromByteArray(Buffer.from(data, 'base64')),
          PictureType.FrontCover,
          type.slice(5, -7),
          'Cover'
        )
      )
    }
    file.tag.pictures = pics
  }
}
export function verifyFields(file: File, path: string, patch: TagPatch) {
  const actual = readFields(file, path)
  for (const [k] of tagFields) {
    const expected = patch[k]
    if (expected !== undefined && expected.replaceAll('\r\n', '\n') !== actual[k].replaceAll('\r\n', '\n'))
      throw Error('Failed verification: ' + k)
  }
  if (patch.cover !== undefined) {
    const data = file.tag.pictures?.find((p) => front(p.type))?.data.toBase64String() || ''
    if (data !== (patch.cover.split(',')[1] || '')) throw Error('Cover verification failed')
  }
}
