import { gzipSync, gunzipSync } from 'node:zlib'
import { isDeepStrictEqual } from 'node:util'
import { randomUUID } from 'node:crypto'
import { portableIds, shareLimit, type PortableGroup, type TransferPreview } from '../../shared/portable'
import { pageGroups } from '../../shared/settingsDefaults'
import { displayFields, exportDisplay } from './displayTransfer'
import { update } from './preferences'
import { decodeFoliaCode, foliaPreferences } from './foliaPreferences'
import type { Prefs } from '../../shared/model'
import catalog from '../../shared/catalog.json'

// New preference fields stay private until specifically approved here. Never
// carry location, account, network, device or deletion settings across profiles.
const groups: Record<PortableGroup, readonly (keyof Prefs)[]> = {
  ...displayFields,
  appearance: [
    ...displayFields.appearance,
    'cardMode',
    'cardSeconds',
    'cardOnHome',
    'cardInPlayer',
    'cardInObs',
    'wallStack', 'wallClear', 'wallStyle', 'wallLyrics', 'wallBlur', 'wallDirection', 'wallBadge',
    'wallSuite', 'wallCard', 'wallLook', 'wallFinite', 'wallWindows', 'wallFollow', 'wallVignette',
    'wallSquare', 'wallBleed', 'wallMinSize', 'wallMinOpacity', 'wallTint', 'wallColor', 'wallTintAmount',
    'cardX',
    'cardY',
    'barLift',
    'barLayout',
    'hideAudioProgress',
    'hideAudioTools',
    'persistentTransport',
    'persistentBack'
  ],
  lyrics: [...displayFields.lyrics, 'keepWordLyrics', 'hideLyricCredits', 'lyricPreference'],
  general: [
    'language',
    'wheelStep',
    'rememberTabs',
    'rememberScroll',
    'rememberFilters',
    'rememberDetails',
    'rememberSettings',
    'rememberCommandGroup',
    'rememberWindow',
    'rememberLibraryPage',
    'recommendTabEnabled',
    'rankTabEnabled',
    'playlistTabEnabled',
    'albumTabEnabled',
    'artistTabEnabled',
    'radioTabEnabled',
    'mvTabEnabled',
    'userTabEnabled',
    'annualTabEnabled',
    'showMotto'
  ],
  playback: [
    'seekStep',
    'shuffleRoundNoRepeat',
    'queuePlacement',
    'doubleClick',
    'filteredQueue',
    'clickView',
    'smoothPause',
    'pauseFadeMs',
    'resumeFadeMs',
    'fadeStop',
    'stopFadeMs',
    'mixRing',
    'mixCard',
    'crossfadeSeconds',
    'crossfadeCurve',
    'adaptiveMix',
    'videoSeek',
    'videoRemaining',
    'videoHideMs',
    'videoFocus',
    'pipSnap',
    'rememberPip'
  ],
  shortcuts: pageGroups.shortcuts.flatMap((g) => g.keys)
}
const version = 1
const display = 'LightMusic.display',
  portable = 'LightMusic.preferences'
const bytes = 4 * 1024 * 1024
const prefix = 'LM1.'
function safeValue(v: unknown): boolean {
  if (typeof v === 'string') return !/(?:[a-z]+:\/\/|(?:^|\s)[A-Za-z]:[\\/]|^\/|^\\\\|\0)/i.test(v)
  return v === null || typeof v !== 'object' || Object.values(v).every((child) => safeValue(child))
}
function text(v: unknown) {
  const raw = typeof v === 'string' ? v : JSON.stringify(v)
  return raw.length > 180 ? raw.slice(0, 176) + ' …' : raw
}
export function portableFile(prefs: Prefs, ids: PortableGroup[]) {
  const keys = new Set(ids.flatMap((id) => groups[id]))
  const settings = Object.fromEntries(
    [...keys]
      .filter(
        (k) => (k !== 'theme' || catalog.themes.some((t) => t.id === prefs.theme)) && safeValue(prefs[k])
      )
      .map((k) => [k, prefs[k]])
  )
  const json = JSON.stringify({ format: portable, version, settings }, null, 2)
  if (Buffer.byteLength(json) > bytes) throw Error('Too large')
  return json
}

export function displayCode(prefs: Prefs, theme: boolean) {
  const file = JSON.parse(exportDisplay(prefs))
  if (!theme) delete file.settings.theme
  for (const [k, v] of Object.entries(file.settings)) if (!safeValue(v)) delete file.settings[k]
  const code = prefix + gzipSync(JSON.stringify(file)).toString('base64url')
  if (code.length > shareLimit) throw Error('Too large')
  return code
}
export function decodeDisplay(input: string) {
  const code = input.trim()
  if (code.length <= shareLimit && code.startsWith('folia-theme://')) return decodeFoliaCode(code)
  if (code.length <= shareLimit && code.startsWith('{')) {
    const raw = JSON.parse(code)
    if (raw.format === undefined || raw.format === display) return code
  }
  if (code.length > shareLimit || !/^LM1\.[a-zA-Z0-9_-]+$/.test(code)) throw Error('Invalid share code')
  const json = gunzipSync(Buffer.from(code.slice(prefix.length), 'base64url'), {
    maxOutputLength: bytes
  }).toString('utf8')
  if (JSON.parse(json)?.format !== display) throw Error('Invalid display code')
  return json
}
type Plan = { preview: TransferPreview; before: Partial<Prefs>; after: Partial<Prefs> }
export function transferPlan(json: string, prefs: Prefs): Plan {
  if (Buffer.byteLength(json) > bytes) throw Error('Too large')
  const raw = JSON.parse(json.replace(/^\uFEFF/, ''))
  const folia = foliaPreferences(raw, prefs)
  const packet = folia ? { format: portable, version, settings: folia.settings } : raw
  if (
    ![display, portable].includes(packet?.format) ||
    packet?.version !== version ||
    !packet.settings ||
    typeof packet.settings !== 'object' ||
    Array.isArray(packet.settings)
  )
    throw Error('Invalid file')
  const fields = packet.settings
  const allowed = portableIds.filter((id) => packet.format === portable || Object.hasOwn(displayFields, id))
  const keys = (id: PortableGroup): readonly (keyof Prefs)[] =>
    packet.format === display ? displayFields[id as keyof typeof displayFields] : groups[id]
  const known = allowed.flatMap(keys).filter((k) => Object.hasOwn(fields, k))
  const before: Partial<Prefs> = {},
    after: Partial<Prefs> = {}
  const candidate = { ...prefs }
  update(candidate, Object.fromEntries(known.map((k) => [k, fields[k]])))
  const preview: TransferPreview = {
    token: randomUUID(),
    groups: [],
    ...(folia ? { source: 'folia' as const } : {}),
    skipped: (folia?.skipped ?? 0) + Object.keys(fields).length - new Set(known).size
  }
  for (const id of allowed) {
    const changes: TransferPreview['groups'][number]['changes'] = []
    for (const key of keys(id)) {
      if (!Object.hasOwn(fields, key)) continue
      if (
        !isDeepStrictEqual(candidate[key], fields[key]) ||
        !safeValue(fields[key]) ||
        (key === 'theme' && !catalog.themes.some((t) => t.id === fields[key]))
      )
        throw Error('Invalid preference')
      if (isDeepStrictEqual(prefs[key], candidate[key])) continue
      Object.assign(before, { [key]: structuredClone(prefs[key]) })
      Object.assign(after, { [key]: candidate[key] })
      changes.push({ key, from: text(prefs[key]), to: text(candidate[key]) })
    }
    if (changes.length) preview.groups.push({ id, changes })
  }
  return { preview, before, after }
}
export function selectedPatch(plan: Plan, token: string, selected: PortableGroup[], prefs: Prefs, keepSongMode = false) {
  if (token !== plan.preview.token) throw Error('Preview expired')
  const patch: Partial<Prefs> = {}
  for (const group of plan.preview.groups) {
    if (!selected.includes(group.id)) continue
    for (const { key } of group.changes) {
      if (keepSongMode && plan.preview.source === 'folia' && key === 'songThemeMode') continue
      const k = key as keyof Prefs
      if (!isDeepStrictEqual(prefs[k], plan.before[k])) throw Error('Preferences changed')
      Object.assign(patch, { [k]: plan.after[k] })
    }
  }
  const candidate = { ...prefs }
  update(candidate, patch)
  for (const [k, v] of Object.entries(patch))
    if (!isDeepStrictEqual(candidate[k as keyof Prefs], v)) throw Error('Conflict')
  return patch
}
