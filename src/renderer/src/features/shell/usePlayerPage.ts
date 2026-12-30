import { useEffect, useMemo, useRef, useState } from 'react'
import { active, type State } from '../../../../shared/model'
import { foliaContent } from '../../../../shared/folia'
import { usePlaybackPage } from '../../ui/Cover'
import { playerPageLayout } from './playerPageModel'

type PageOptions = {
  s: State
  ready: boolean
  main: boolean
  narrow: boolean
  shortPlayer: boolean
  reduce: boolean
  panel: string
  open: (name: string) => void
  report: (visible: boolean) => void
}

export function usePlayerPage({ s, ready, main, narrow, shortPlayer, reduce, panel, open, report }: PageOptions) {
  const t = active(s)
  const p = s.prefs
  const video = !!t?.video
  const [full, expand] = usePlaybackPage(t?.id, reduce)
  const [browse, setBrowse] = useState(false)
  const [showLyrics, setShowLyrics] = useState(false)
  const initialView = useRef(false)
  useEffect(() => {
    if (!ready || initialView.current || !main) return
    initialView.current = true
    if (p.startupPlayer && t && !s.mini && p.startup !== 'tray' && p.startup !== 'mini') expand(true)
  }, [ready, main])

  const layout = playerPageLayout({
    full, video, browse, graphic: !!s.lyricGraphic, style: p.style,
    immersiveCover: p.immersiveCover, showLyrics, narrow, shortPlayer
  })
  const { playerPage, animated } = layout
  const content = useMemo<ReturnType<typeof foliaContent> | undefined>(() => animated ? foliaContent(s.lines) : undefined, [animated, s.lines])
  useEffect(() => {
    if ((panel === 'foliaTools' && !animated) ||
        (panel === 'foliaReading' && content !== 'reading' && content !== 'mixed')) open('')
  }, [panel, animated, content])
  useEffect(() => {
    if (main) report(playerPage)
  }, [main, playerPage, report])
  useEffect(() => {
    if (!full || video) setBrowse(false)
  }, [full, video])
  useEffect(() => {
    if (!full || !narrow || !p.immersiveCover) setShowLyrics(false)
  }, [full, narrow, p.immersiveCover])

  return { ...layout, full, expand, content, setBrowse, showLyrics, setShowLyrics } as const
}
