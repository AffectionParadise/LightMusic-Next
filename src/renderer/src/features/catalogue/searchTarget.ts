import { albumInput } from '../../../../shared/album'
import { artistInput } from '../../../../shared/artist'
import { userInput } from '../../../../shared/user'
import { playlistInput } from '../../../../shared/playlist'
import { radioInput, programInput } from '../../../../shared/radio'
import { haokanVideoId } from '../../../../shared/haokan'
import { supports } from '../../../../shared/catalogue'
import { yinyuetaiVideoId } from '../../../../shared/yinyuetai'
import { biliInput } from '../../../../shared/bili'

const openers: Record<string, typeof albumInput> = {
  artistId: artistInput,
  albumId: albumInput,
  userId: userInput,
  playlistId: playlistInput,
  radioId: radioInput,
  programSearch: programInput
}

export function identifyLink(raw: string) {
  const hk = haokanVideoId(raw)
  if (hk && supports('HK', 'mv')) return { kind: 'mv', source: 'HK', id: 'vid:' + hk }
  const yy = yinyuetaiVideoId(raw)
  if (yy && supports('YY', 'mv')) return { kind: 'mv', source: 'YY', id: 'https://www.yinyuetai.com/watch/' + yy }
  const bili = biliInput(raw)
  if (bili && supports('BI', 'biliInfoId')) return { kind: 'biliInfoId', ...bili }
  for (const [kind, parse] of Object.entries(openers)) {
    const match = parse(raw, 'ALL')
    if (match && supports(match.source, kind)) return { kind, ...match }
  }
}

export function validTarget(kind: string, text: string, source: string) {
  if (kind === 'rankId') return /^[a-zA-Z0-9_-]{1,120}$/.test(text)
  return openers[kind]?.(text, source)
}
