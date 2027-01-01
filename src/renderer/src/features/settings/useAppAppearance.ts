import { bindFont, cssFont } from '../../../../shared/registerFont'
import { fontFamily, lyricFamily } from '../../../../shared/fonts'
import { useInsertionEffect, useEffect, useMemo, type CSSProperties } from 'react'
import { privateMode } from '../../../../shared/playHistory'
import { bindSongTheme } from '../../../../shared/playerChoices'
import { active } from '../../../../shared/model'
import { materialOverlay } from '../../../../shared/windowOptions'
import catalog from '../../../../shared/catalog.json'
import { api, role } from '../../audio/audio'
import type { Theme } from '../../../../core/theme'
import { useCover, useAutoLight } from './useCoverTone'
import { resolvePalette } from '../../../../core/palette'
import { useDialogSurface } from '../../ui/useDialogSurface'
import { sceneSource } from '../../../../shared/sceneSource'
import type { Shared } from '../../lib/appContract'

export function useAppAppearance(
  { s, en }: Pick<Shared, 's' | 'en'>,
  preview: string | Theme,
  immersive: boolean,
  suspended: boolean
) {
  const p = s.prefs
  const t = active(s)
  useInsertionEffect(() => {
    const root = document.documentElement
    bindFont('ui', p.uiFont)
    bindFont('lyrics', p.lyricFont)
    root.style.setProperty('--ui-type', cssFont(fontFamily(p.uiFont) || 'Segoe UI'))
    root.style.setProperty('--lyric-type', cssFont(lyricFamily(p) || 'Segoe UI Variable Display'))
    root.lang = en ? 'en' : 'zh-CN'
  }, [p.uiFont, p.lyricFont, en])
  const bindable =
    !!t && !t.video && !privateMode(s) && !s.privateTrack && !Object.hasOwn(Object.prototype, t.id)
  const fixedTheme = p.songThemeMode === 'custom'
  const binding = bindable && !fixedTheme && p.songThemeMode !== 'off' ? p.songThemes[t.id] : ''
  const generated = binding?.startsWith('#') ? binding : ''
  const assigned =
    binding &&
    !generated &&
    binding !== '-' &&
    [...catalog.themes, ...s.themes].find((theme) => theme.id === binding)
  const generate = bindable && p.songThemeMode === 'auto' && !binding && !!t.cover
  const sampleForObs = role==='main' && bindable && !!s.obsCoverRequested
  const sampled = useCover(
    t,
    sampleForObs || generate || immersive || p.coverAccent || p.spectrumColor === 'cover' || p.foliaColor === 'cover'
  )
  useEffect(()=>{
    if (sampleForObs && sampled) api.obsSample(s.session,sampled)
  },[sampleForObs,sampled,s.session])
  const tint = assigned || fixedTheme ? '' : generated || (p.coverAccent || generate ? sampled : '')
  useEffect(() => {
    if (role !== 'main' || !generate || !sampled || !t) return
    const songThemes = bindSongTheme(p.songThemes, t.id, sampled)
    if (songThemes) void api.send({ type: 'settings', patch: { songThemes } })
  }, [generate, t?.id, sampled])
  const selectedTheme: Theme =
    typeof preview === 'object'
      ? preview
      : [...catalog.themes, ...s.themes].find(
          (x) => x.id === (preview || (assigned && assigned.id) || p.theme)
        ) || catalog.themes[0]
  const auto =
    !p.followOS &&
    (p.appearanceMode === 'auto' || (p.appearanceMode === 'theme' && selectedTheme.mode === 'AUTO'))
  const automatic = useAutoLight(
    auto
      ? (!fixedTheme && p.coverAccent && !p.blendCover && t?.cover) ||
          (selectedTheme.image && 'light://theme/' + selectedTheme.image)
      : ''
  )
  const theme = useMemo(
    () =>
      preview
        ? selectedTheme
        : resolvePalette(
            selectedTheme,
            assigned || fixedTheme
              ? { ...p, coverAccent: false }
              : generated || generate
                ? { ...p, coverAccent: true, blendCover: false }
                : p,
            s.dark,
            tint,
            automatic
          ),
    [
      preview,
      selectedTheme,
      p.appearanceMode,
      p.followOS,
      p.blendCover,
      p.coverAccent,
      s.dark,
      tint,
      assigned,
      generated,
      generate,
      fixedTheme,
      automatic
    ]
  )
  const dialogScene = useMemo(
    () => (s.materialActive || suspended ? undefined : sceneSource(s, theme, 'dialog', t?.cover)),
    [s, theme, suspended, t?.cover]
  )
  useDialogSurface(dialogScene, suspended && !s.materialActive)
  const coverColor = sampled
    ? 'oklch(from ' +
      sampled +
      ' ' +
      (theme.mode === 'LIGHT' ? '.51' : '.79') +
      ' min(.16, calc(c * 1.6)) h)'
    : theme.colors.accent
  const style = {
    '--fg': theme.colors.textPrimary,
    '--accent': tint && !p.blendCover ? coverColor : theme.colors.accent,
    '--lyric': tint ? 'var(--accent)' : theme.colors.lyricHighlight || theme.colors.accent,
    '--lyric-ink': tint ? undefined : theme.colors.lyricHighlight,
    '--spectrum-mode': p.spectrumColor,
    '--spectrum':
      p.spectrumColor === 'mono'
        ? theme.colors.textPrimary
        : (p.spectrumColor === 'cover' && sampled) ||
            (p.spectrumColor === 'follow' && tint && !p.blendCover)
          ? coverColor
          : theme.colors.spectrum || theme.colors.accent,
    '--base': theme.background,
    '--art-color': immersive ? sampled || theme.colors.accent : undefined,
    '--material-tint': materialOverlay(p.glassTint),
    '--bar-strength': (p.barGlass - 1) * 18 + '%'
  } as CSSProperties
  return { theme, style, coverColor, sampled, bindable }
}
