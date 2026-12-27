import type { Prefs } from '../../shared/model'
import { foliaFontCodes, readFoliaFonts } from '../../shared/foliaFonts'
import { songPair, readablePair } from '../../core/foliaPair'
import catalog from '../../shared/catalog.json'
import { validPlayerChoice } from '../../shared/playerChoices'
import { validGraphics } from '../../shared/graphics'
import { effectProfile } from '../../shared/effectProfiles'
import { stageModes, validFoliaDisplay, validStageRows, visualValue, type FoliaDisplay } from '../../shared/foliaPresentation'
import { appearanceTunings, nebbiaChoice, tuningCodes } from './foliaTuningCodes'

// Folia's appearanceCodec and settingsTransfer/settingDestinations at 770fe5c.
// Only equivalent primitive preferences cross formats. Never treat a foreign
// theme, mod, endpoint, URL or localStorage key as an app setting.
const shortFields = {
  ...foliaFontCodes,
  t: 'theme',
  fp: 'foliumParams',
  phb: 'playerHeaderBlur',
  ubl: 'urlBackgroundList',
  ubid: 'urlBackgroundSelectedId',
  vm: 'visualizerMode',
  vo: 'visualizerOpacity',
  lfn: 'lyricsFontScale',
  lrq: 'lyricRenderQuality',
  stas: 'songThemeAutoSwitchEnabled',
  stag: 'songThemeAutoGenerateEnabled',
  tgs: 'themeGenerationSource',
  sphs: 'scratchpadHandleStyle',
  sst: 'showSubtitleTranslation',
  rvms: 'randomVisualizerModePerSong',
  rvm: 'randomVisualizerModes',
  vbm: 'visualizerBackgroundMode',
  bo: 'backgroundOpacity',
  ccb: 'useCoverColorBg',
  dvgb: 'disableVisualizerGeometricBackground',
  dvv: 'disableVisualizerVignette',
  stm: 'staticMode',
  hpts: 'hidePlayerTranslationSubtitle',
  scm: 'subtitleContentMode',
  sovl: 'subtitleOverlayLayout',
  sob: 'subtitleOverlayBackground',
  sulb: 'subtitleUpcomingLyricsBlur',
  soo: 'subtitleOverlayOpacity',
  shs: 'showHarmonySubtitle',
  hsb: 'harmonySubtitleBackground',
  sfsz: 'subtitleFontScale',
  atd: 'aiThemeDecorationsEnabled',
  atwc: 'aiThemeWordColorsEnabled',
  atli: 'aiThemeLyricsIconsEnabled',
  vt: 'visualizerTunings',
  smb: 'smartBeat',
  fst: 'followSystemTheme',
  stp: 'stageTrackPillMode',
  stpt: 'stageTrackPillTimeoutSec',
  stph: 'stageTrackPillOnHome',
  stpo: 'stageTrackPillInObs',
  lwse: 'libraryWallStackEdges',
  lwsc: 'libraryWallSeamClear',
  lwss: 'libraryWallSeamStyle',
  lwbl: 'libraryWallBackdropLyrics',
  lwbb: 'libraryWallBackdropBlur',
  lwsd: 'libraryWallSeamDirection',
  lbco: 'latticeBadgeCurrentOnly',
  stpp: 'stageTrackPillPosition'
} as const
const visual = {
  staticMode: 'staticLyrics',
  stageTrackPillInObs: 'cardInObs',
  libraryWallStackEdges: 'wallStack',
  libraryWallSeamClear: 'wallClear',
  libraryWallBackdropLyrics: 'wallLyrics',
  libraryWallBackdropBlur: 'wallBlur',
  latticeBadgeCurrentOnly: 'wallBadge',
  showSubtitleTranslation: 'translation',
  randomVisualizerModePerSong: 'foliaRandom',
  followSystemTheme: 'followOS',
  stageTrackPillOnHome: 'cardOnHome'
} as const
const fileFields = {
  player: {
    player_bottom_bar_offset: 'barLift',
    hide_player_progress_bar: 'hideAudioProgress',
    progress_bar_chorus_marker: 'showChorus'
  },
  home: {
    library_wall_home_finite: 'wallFinite',
    gridview_full_bleed_cover: 'wallBleed',
    gridview_square_cards: 'wallSquare',
    lattice_vignette: 'wallVignette',
    lattice_auto_focus_on_song_change: 'wallFollow',
    show_home_tab_albums: 'albumTabEnabled',
    show_home_tab_playlist: 'playlistTabEnabled',
    show_home_tab_radio: 'radioTabEnabled'
  },
  lyrics: { lyrics_keep_provider_word_timing: 'keepWordLyrics' },
  playback: {
    folia_shuffle_round_no_repeat: 'shuffleRoundNoRepeat',
    folia_transition_animation: 'mixRing',
    folia_transition_animation_card: 'mixCard',
    folia_playback_fade_enabled: 'smoothPause',
    folia_crossfade_max_sec: 'crossfadeSeconds'
  }
} as const satisfies Record<string, Record<string, keyof Prefs>>

function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
const prefix = 'folia-theme://'
export function decodeFoliaCode(code: string) {
  const encoded = code.slice(prefix.length)
  if (!code.startsWith(prefix) || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 === 1)
    throw Error('Invalid Folia code')
  const bytes = Buffer.from(encoded, 'base64')
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  if (!object(value)) throw Error('Invalid Folia settings')
  // Unknown short names cannot become a format marker or a file command.
  const fields = Object.entries(value).map(([k, v], i) => {
    // Report unsupported URL fields as skipped without retaining any address.
    if (k === 'ubl' || k === 'ubid') return [shortFields[k], null]
    if (k === 't' && object(v)) {
      const unpack = (face: unknown) => object(face) ? {
        name: face.n || 'Folia', backgroundColor: face.bg, primaryColor: face.pc,
        accentColor: face.ac, secondaryColor: face.sc, fontStyle: face.tfs,
        animationIntensity: face.ai, wordColors: face.wc, lyricsIcons: face.li
      } : undefined
      return ['theme', { light: unpack(v.l), dark: unpack(v.d) }]
    }
    if (Object.hasOwn(tuningCodes, k) && object(v)) {
      const { mode, fields } = tuningCodes[k]
      return [mode + 'Tuning', Object.fromEntries(Object.entries(v)
        .filter(([key, val]) => Object.hasOwn(fields, key) && visualValue(val))
        .map(([key, val]) => [fields[key], val]))]
    }
    return [Object.hasOwn(shortFields, k) ? shortFields[k as keyof typeof shortFields] : 'unknown' + i, v]
  })
  return JSON.stringify(Object.fromEntries(fields))
}
export function foliaPreferences(packet: unknown, prefs: Prefs) {
  if (!object(packet)) return
  const bundle = packet.format === 'folia-settings'
  if (!bundle && packet.format !== undefined) return
  if (bundle && (packet.version !== 1 || !object(packet.settings))) throw Error('Unsupported Folia bundle')
  const view = bundle ? (packet.appearance ?? {}) : packet
  if (!object(view)) throw Error('Invalid Folia appearance')
  const settings: Partial<Prefs> = {}
  let skipped = Object.keys(view).length
  const quality = view.lyricRenderQuality
  if (object(quality)) {
    const { scale, antialias } = quality
    if (typeof scale === 'number' && validGraphics('lyricRenderScale', scale)) settings.lyricRenderScale = scale
    if (typeof antialias === 'string' && validGraphics('lyricAntialias', antialias)) settings.lyricAntialias = antialias
    if (settings.lyricRenderScale !== undefined || settings.lyricAntialias !== undefined) skipped--
  }
  const handle = view.scratchpadHandleStyle
  if (handle === 'dot' || handle === 'line' || handle === 'shapes') {
    settings.scratchHandle = handle === 'line' ? 'slim' : handle
    skipped--
  }
  // Resolve switching before generation as in Folia. A theme code alone
  // cannot start an AI service. Only an explicit cover source selects Auto.
  const switching = view.songThemeAutoSwitchEnabled
  const generating = view.songThemeAutoGenerateEnabled
  if (typeof switching === 'boolean') {
    settings.songThemeMode = switching ? (prefs.songThemeMode === 'auto' ? 'auto' : 'manual') :
      prefs.songThemeMode==='custom'?'custom':'off'
    skipped--
  }
  if (generating === false) {
    const resolved=settings.songThemeMode ?? prefs.songThemeMode
    settings.songThemeMode = resolved==='auto'?'manual':resolved
    skipped--
  } else if (generating === true && view.themeGenerationSource === 'cover') {
    settings.songThemeMode = 'auto'
    skipped -= 2
  }
  const display = (patch: Partial<FoliaDisplay>) => {
    const next = { ...(settings.foliaDisplay ?? prefs.foliaDisplay), ...patch }
    if (validFoliaDisplay(next)) {
      settings.foliaDisplay = next
      skipped--
    }
  }
  if (typeof view.playerHeaderBlur === 'boolean') display({headerBlur:view.playerHeaderBlur})
  const pair = songPair(view.theme)
  if (pair && readablePair(pair)) display({ pair })
  const fonts = readFoliaFonts(view)
  const count = Object.keys(fonts).length
  if (count) {
    display({ fonts: { ...prefs.foliaDisplay.fonts, ...fonts } })
    skipped -= count - 1
  }
  const candidates = view.randomVisualizerModes
  if (Array.isArray(candidates) && candidates.length && candidates.length <= stageModes.length &&
    candidates.every(id => typeof id === 'string' && stageModes.includes(id)))
    display({ pool: [...new Set(candidates)] })
  if (typeof view.aiThemeDecorationsEnabled === 'boolean')
    display({ keywords: view.aiThemeDecorationsEnabled, icons: view.aiThemeDecorationsEnabled })
  const fields = {
    visualizerBackgroundMode: 'background', backgroundOpacity: 'opacity', useCoverColorBg: 'coverColor',
    showHarmonySubtitle: 'harmony', harmonySubtitleBackground: 'harmonyShade', subtitleContentMode: 'content',
    subtitleFontScale: 'subtitleScale', subtitleOverlayOpacity: 'subtitleOpacity',
    subtitleOverlayBackground: 'shade', subtitleUpcomingLyricsBlur: 'blur',
    aiThemeWordColorsEnabled: 'keywords', aiThemeLyricsIconsEnabled: 'icons'
  } as const
  for (const [key, target] of Object.entries(fields))
    if (Object.hasOwn(view, key) && !(target === 'background' && view[key] === 'host'))
      display({ [target]: view[key] })
  const inverted = { disableVisualizerGeometricBackground: 'shapes', disableVisualizerVignette: 'vignette',
    hidePlayerTranslationSubtitle: 'subtitles' }
  for (const [key, target] of Object.entries(inverted))
    if (typeof view[key] === 'boolean') display({ [target]: !view[key] })
  const layout = view.subtitleOverlayLayout
  if (typeof layout === 'string') {
    const rows = layout.replace(/\|only$/, '')
    if (validStageRows(rows)) display({ rows, upcoming: !layout.endsWith('|only') })
  }
  for (const [field, key] of [['libraryWallSeamDirection', 'wallDirection'], ['libraryWallSeamStyle', 'wallStyle']] as const) {
    const value = view[field]
    if (typeof value === 'string' && validPlayerChoice(key, value)) {
      settings[key] = value
      skipped--
    }
  }
  for (const [key, target] of Object.entries(visual)) {
    if (typeof view[key] === 'boolean') {
      settings[target] = view[key]
      skipped--
    }
  }
  const card = view.stageTrackPillMode
  if (card === 'auto' || card === 'never' || card === 'always') {
    settings.cardMode = card === 'auto' ? 'timed' : card === 'never' ? 'off' : 'always'
    skipped--
  }
  const seconds = view.stageTrackPillTimeoutSec
  if (typeof seconds === 'number' && validPlayerChoice('cardSeconds', seconds)) {
    settings.cardSeconds = seconds
    skipped--
  }
  const point = view.stageTrackPillPosition
  const ratio = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1
  if (object(point) && ratio(point.x) && ratio(point.y)) {
    settings.cardX = Math.round(point.x * 100)
    settings.cardY = Math.round(point.y * 100)
    skipped--
  }
  const mode = view.visualizerMode
  if (typeof mode === 'string' && mode !== 'normal' && catalog.styles.some((s) => s.id === mode)) {
    settings.style = mode
    skipped--
    const scale = view.lyricsFontScale,
      opacity = view.visualizerOpacity
    const patch: { scale?: number; opacity?: number } = {}
    if (typeof scale === 'number' && scale >= 0.5 && scale <= 2) patch.scale = scale
    if (typeof opacity === 'number' && opacity >= 0.1 && opacity <= 1) patch.opacity = opacity
    const next = effectProfile(mode, { ...prefs.foliaProfiles[mode], ...patch })
    if (next && Object.keys(patch).length) {
      settings.foliaProfiles = { ...prefs.foliaProfiles, [mode]: next }
      skipped -= Object.keys(patch).length
    }
  }
  function mergeTuning(id: string, raw: unknown, allowed: string[]) {
    if (!object(raw) || !stageModes.includes(id) || id.startsWith('mod:') || id === 'tune') return false
    const entries = Object.entries(raw).filter(([k, v]) =>
      /^[a-z][a-zA-Z0-9]{0,63}$/.test(k) && !/(?:key$|secret|passwor|url|path|file|token|endpoint|prototype|constructor)/i.test(k) &&
      ((allowed.includes(k) && visualValue(v)) || (id === 'nebbia' && nebbiaChoice(k, v))))
    if (!entries.length) return false
    const current = settings.foliaProfiles ?? prefs.foliaProfiles
    const profile = effectProfile(id, { ...current[id], tuning: { ...current[id]?.tuning, ...Object.fromEntries(entries) } })
    if (!profile) return false
    settings.foliaProfiles = { ...current, [id]: profile }
    return true
  }
  for (const { mode: id, fields } of Object.values(tuningCodes)) {
    const raw = view[id + 'Tuning']
    if (!object(raw)) continue
    const allowed = Object.values(fields)
    if (id.endsWith('Background')) {
      const background = id.slice(0, -10)
      const current = (settings.foliaDisplay ?? prefs.foliaDisplay).backgrounds
      const values = Object.entries(raw).filter((entry): entry is [string, string | number | boolean] =>
        allowed.includes(entry[0]) && visualValue(entry[1]))
      if (values.length) display({ backgrounds: { ...current, [background]: { ...current[background], ...Object.fromEntries(values) } } })
    } else if (mergeTuning(id, raw, allowed)) skipped--
  }
  if (object(view.visualizerTunings)) {
    let mapped = false
    for (const [id, params] of Object.entries(view.visualizerTunings)) {
      const fields = Object.values(tuningCodes).find(item => item.mode === id)?.fields
      const allowed = fields ? Object.values(fields) : Object.hasOwn(appearanceTunings, id) ? appearanceTunings[id] : []
      if (mergeTuning(id, params, allowed)) mapped = true
    }
    if (mapped) skipped--
  }
  // Import strengths without enabling analysis, installing models or changing network permissions.
  if (object(view.smartBeat)) {
    const effects = view.smartBeat.ef ?? view.smartBeat.effects
    let mapped = false
    if (object(effects)) for (const [key, item] of Object.entries(effects)) {
      const id = key.split('.')[0]
      if (!stageModes.includes(id) || id.startsWith('mod:') || ['latent.pulse', 'pendolo.gearBeats'].includes(key)) continue
      const effect = Array.isArray(item) ? { on: item[0] === 1, strength: item[1], parts: item[2] ?? {} } : item
      if (!object(effect) || typeof effect.on !== 'boolean' || typeof effect.strength !== 'number') continue
      const current = settings.foliaProfiles ?? prefs.foliaProfiles
      const profile = effectProfile(id, { ...current[id], beatEffects: { ...current[id]?.beatEffects, [key]: effect } })
      if (!profile?.beatEffects?.[key]) continue
      settings.foliaProfiles = { ...current, [id]: profile }
      mapped = true
    }
    if (mapped) skipped--
  }
  if (object(view.foliumParams)) {
    let used = false
    for (const id of stageModes) {
      if (!id.startsWith('mod:')) continue
      for (const [scope, name] of [['visualizer:'+id.slice(4),'params'], ['section:'+id,'section']] as const) {
        const values = view.foliumParams[scope]
        if (!object(values)) continue
        const fields = Object.entries(values).filter(([key,value]) =>
          /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(key) && visualValue(value) &&
          !/(?:key$|secret|passwor|url|path|file|token|endpoint|prototype|constructor|prefetch|network|^ai$|auth|cookie|sync|remote)/i.test(key))
        if (!fields.length || fields.length > 64) continue
        const current = settings.foliaProfiles ?? prefs.foliaProfiles
        const profile = effectProfile(id, { ...current[id], [name]: { ...current[id]?.[name], ...Object.fromEntries(fields) } })
        if (!profile) continue
        settings.foliaProfiles = { ...current, [id]:profile }
        used = true
      }
    }
    if (used) skipped--
  }
  if (bundle && object(packet.settings)) {
    for (const [name, group] of Object.entries(packet.settings)) {
      if (!object(group)) throw Error('Invalid Folia group')
      skipped += Object.keys(group).length
      if (!Object.hasOwn(fileFields, name)) continue
      if (name === 'home') {
        const card = group.grid3d_card_style
        if (card === 'image' || card === 'card') {
          settings.wallCard = card === 'card'
          skipped--
        }
        const suite = group.library_suite
        if (suite === 'grid' || suite === 'bravais') {
          settings.wallSuite = suite
          skipped--
        }
        const windows = group.library_wall_windows_per_block
        if (typeof windows === 'number' && validPlayerChoice('wallWindows', windows)) {
          settings.wallWindows = windows
          skipped--
        }
        for (const [field, target] of [['library_wall_look', 'wallLook'], ['lattice_poster_tint_color', 'wallColor']] as const) {
          const value = group[field]
          if (typeof value !== 'string' || !validPlayerChoice(target, value)) continue
          settings[target] = value
          skipped--
        }
        for (const [field, target] of [['gridview_min_card_scale','wallMinSize'], ['gridview_min_card_opacity','wallMinOpacity'],
          ['lattice_poster_tint_intensity','wallTintAmount']] as const) {
          const value = group[field]
          if (!ratio(value) || !validPlayerChoice(target, Math.round(value * 100))) continue
          settings[target] = Math.round(value * 100)
          skipped--
        }
        const enabled = group.lattice_poster_tint_enabled
        const custom = group.lattice_poster_tint_use_custom_color
        if (typeof enabled === 'boolean') {
          settings.wallTint = enabled ? (custom === true || (custom === undefined && prefs.wallTint === 'custom')
            ? 'custom' : 'accent') : 'none'
          skipped--
          if (enabled && typeof custom === 'boolean') skipped--
        } else if (typeof custom === 'boolean' && prefs.wallTint !== 'none') {
          settings.wallTint = custom ? 'custom' : 'accent'
          skipped--
        }
      }
      for (const [key, target] of Object.entries(fileFields[name as keyof typeof fileFields])) {
        const v = group[key]
        if (target === 'barLift' || target === 'crossfadeSeconds') {
          if (typeof v !== 'number' || !Number.isInteger(v)) continue
          if (target === 'barLift' ? v < 0 || v > 96 : v < 1 || v > 12) continue
          settings[target] = v
        } else if (typeof v === 'boolean') settings[target] = v
        else continue
        skipped--
      }
    }
  }
  if (!bundle && !Object.keys(settings).length) throw Error('No compatible settings')
  return { settings, skipped }
}
