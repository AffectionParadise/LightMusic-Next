import type { ReactNode } from 'react'
import type { State } from '../../../../shared/model'
import { miniRows } from '../../../../shared/windowOptions'
import { useOverflowHint } from '../../ui/Tooltip'
import { rubyText } from '../lyrics/RubyText'

export function miniLayout(s: State) {
  const p = s.prefs
  return (p.miniExpandCover ? ' expand-art' : '') + (p.miniTextShade ? ' text-shade' : '') +
    (p.miniLyric && (p.miniNext || p.miniCurrentExtra !== 'off') ? ' mini-pairs' : '')
}

export function MiniLines({ s, index, children }: { s: State; index: number; children: ReactNode }) {
  const rows = miniRows(s.lines, index, s.prefs)
  const hint = useOverflowHint(rows[0]?.text ?? '')
  if (!rows.length) return <span>{children}</span>
  return (
    <span className="mini-lyric" data-lines={rows.length} style={{ fontSize: s.prefs.miniLyricSize }}>
      {rows.map(({ next, extra, text, line, source }) => (
        <b key={Number(next) * 2 + Number(extra)} ref={!next && !extra ? hint : undefined}
          data-next={next || undefined} data-extra={extra || undefined}>
          {source === 'text' ? rubyText(line) : text}
        </b>
      ))}
    </span>
  )
}
