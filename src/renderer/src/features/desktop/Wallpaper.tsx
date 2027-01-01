import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { active, type State, type Clock } from '../../../../shared/model'
import { largeCover } from '../../../../shared/picture'
import { lyricFamily } from '../../../../shared/fonts'
import { resolvePalette } from '../../../../core/palette'
import { currentLine } from '../../../../core/lyrics'
import catalog from '../../../../shared/catalog.json'
import { supportsFolia } from '../../../../shared/folia'
import { Ambient } from '../../ui/Ambient'
import { useCover } from '../settings/useCoverTone'
import { Folia } from '../lyrics/Folia'
import { useMotion } from '../../lib/useMotion'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './wallpaper.css'

type Reader = { watchWallpaper: (state: (s: State) => void, clock: (c: Clock) => void) => () => void }
export function Wallpaper() {
  const [s, update] = useState<State>()
  const [clock, tick] = useState<Clock>({ session: -1, time: 0, duration: 0, bins: [], peak: 0 })
  useEffect(() => (window.light as unknown as Reader).watchWallpaper(update, tick), [])
  return s ? <Stage s={s} clock={clock} /> : null
}

function Stage({ s, clock }: { s: State; clock: Clock }) {
  const p = s.prefs,
    t = active(s)
  const sample = useCover(t, p.coverAccent || p.foliaColor === 'cover')
  const theme = useMemo(
    () =>
      resolvePalette(
        [...catalog.themes, ...s.themes].find((v) => v.id === p.theme) ?? catalog.themes[0],
        p,
        s.dark,
        sample
      ),
    [s, p, sample]
  )
  const synced = clock.session === s.session && s.playing
  const time = synced ? clock.time : s.time
  const duration = (synced && clock.duration) || s.duration || t?.duration || 0
  const showLyrics = p.wallpaperStyle !== 'cover' && !t?.video
  const visual = showLyrics && p.wallpaperStyle === 'follow' && !s.lyricGraphic && supportsFolia(p.style)
  const i = showLyrics ? (s.lines[0]?.time < 0 ? 0 : currentLine(s.lines, time + p.offset)) : -1
  const line = s.lines[i]
  const caption = line?.text?.trim()
  const subtitle =
    caption && ((p.translation && line.sub) || (p.romaji && line.roman) || s.lines[i + 1]?.text)
  const dim = !s.playing && p.wallpaperIdle === 'dim'
  const motion = useMotion(p)
  return (
    <main
      className={'desktop-stage corners-' + p.corners + (motion.reduce ? ' reduce' : '')}
      style={
        {
          '--base': theme.background,
          '--fg': theme.colors.textPrimary,
          '--accent': theme.colors.accent,
          '--desk-shade': String(p.wallpaperShade / 100),
          fontFamily: lyricFamily(p)
        } as CSSProperties
      }
    >
      <Ambient
        s={s}
        theme={theme}
        scene={visual ? 'visual' : 'player'}
        bins={synced && !clock.buffering ? clock.bins : undefined}
        binRate={clock.sampleRate}
      />
      <div className="desktop-stage-content" data-dim={dim}>
        {visual ? (
          <Folia
            wallpaper
            s={s}
            coverColor={sample}
            theme={theme}
            clock={clock}
            time={time}
            duration={duration}
            preview={false}
          />
        ) : (
          <div key={s.session} className="desktop-now">
            <img
              alt=""
              src={largeCover(t?.cover) || fallback}
              onError={(e) => {
                if (!e.currentTarget.src.endsWith(fallback)) e.currentTarget.src = fallback
              }}
            />
            <div>
              {caption && <small>{[t?.title, t?.artist].filter(Boolean).join(' · ')}</small>}
              <div key={i} className="wallpaper-line">
                <strong>{caption || t?.title || 'LightMusic'}</strong>
                <span>{subtitle || [t?.artist, t?.album].filter(Boolean).join(' · ')}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
