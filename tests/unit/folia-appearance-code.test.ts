import { expect, it } from 'vitest'
import { decodeFoliaCode, foliaPreferences } from '../../src/main/preferences/foliaPreferences'
import { empty } from '../../src/shared/model'

// Folia 0.8.6 appearanceCodec.ts at 770fe5c9. Keep these wire names
// independent of the production mapping so omissions cannot hide in a loop.
const cases: [string, string | null][] = [
  ['t', null],
  ['vm', 'visualizerMode'],
  ['rvms', 'randomVisualizerModePerSong'],
  ['rvm', 'randomVisualizerModes'],
  ['vbm', 'visualizerBackgroundMode'],
  ['bo', 'backgroundOpacity'],
  ['ccb', 'useCoverColorBg'],
  ['dvgb', 'disableVisualizerGeometricBackground'],
  ['dvv', 'disableVisualizerVignette'],
  ['stm', 'staticMode'],
  ['vo', 'visualizerOpacity'],
  ['lrq', 'lyricRenderQuality'],
  ['hpts', 'hidePlayerTranslationSubtitle'],
  ['sst', 'showSubtitleTranslation'],
  ['scm', 'subtitleContentMode'],
  ['sovl', 'subtitleOverlayLayout'],
  ['sob', 'subtitleOverlayBackground'],
  ['sulb', 'subtitleUpcomingLyricsBlur'],
  ['soo', 'subtitleOverlayOpacity'],
  ['shs', 'showHarmonySubtitle'],
  ['hsb', 'harmonySubtitleBackground'],
  ['lfs', null],
  ['lfn', 'lyricsFontScale'],
  ['lfw', null],
  ['lff', null],
  ['lcf', null],
  ['sfi', null],
  ['sfsz', 'subtitleFontScale'],
  ['sfs', null],
  ['sfw', null],
  ['sff', null],
  ['sfff', null],
  ['vt', 'visualizerTunings'],
  ['ct', 'classicTuning'],
  ['cat', 'cadenzaTuning'],
  ['pt', 'partitaTuning'],
  ['ft', 'fumeTuning'],
  ['clt', 'claddaghTuning'],
  ['cpt', 'cappellaTuning'],
  ['tt', 'tiltTuning'],
  ['dot', 'dioramaTuning'],
  ['mbt', 'monetBackgroundTuning'],
  ['nbt', 'nomandBackgroundTuning'],
  ['lbt', 'latentBackgroundTuning'],
  ['sbt', 'soraBackgroundTuning'],
  ['mt', 'monetTuning'],
  ['pdt', 'pendoloTuning'],
  ['snt', 'sonnetTuning'],
  ['smb', 'smartBeat'],
  ['tmp', 'temperaTuning'],
  ['lmt', 'lumiereTuning'],
  ['fp', null],
  ['ubl', null],
  ['ubid', null],
  ['stas', 'songThemeAutoSwitchEnabled'],
  ['stag', 'songThemeAutoGenerateEnabled'],
  ['tgs', 'themeGenerationSource'],
  ['fst', 'followSystemTheme'],
  ['atd', 'aiThemeDecorationsEnabled'],
  ['atwc', 'aiThemeWordColorsEnabled'],
  ['atli', 'aiThemeLyricsIconsEnabled'],
  ['stp', 'stageTrackPillMode'],
  ['stpt', 'stageTrackPillTimeoutSec'],
  ['stph', 'stageTrackPillOnHome'],
  ['stpo', null],
  ['stpp', 'stageTrackPillPosition'],
  ['lwse', null],
  ['lwsc', null],
  ['lwss', null],
  ['lwbl', null],
  ['lwbb', null],
  ['lwsd', null],
  ['lbco', null],
  ['phb', null],
  ['sphs', 'scratchpadHandleStyle']
]

function decode(packet: Record<string, unknown>) {
  return JSON.parse(decodeFoliaCode('folia-theme://' + Buffer.from(JSON.stringify(packet)).toString('base64')))
}

it.each(cases)('checks the v0.8.6 decoding boundary for %s', (key, field) => {
  const sample = { unregisteredProperty: 'not an executable command' }
  const result = decode({ [key]: sample })
  if (field) {
    expect(Object.keys(result)).toEqual([field])
    if (field.endsWith('Tuning')) expect(result[field]).toEqual({})
  } else {
    expect(result).toEqual({ unknown0: sample })
    const prefs = empty().prefs
    const before = structuredClone(prefs)
    expect(() => foliaPreferences(result, prefs)).toThrow('No compatible settings')
    const plan = foliaPreferences(decode({ [key]: sample, sst: false }), prefs)
    expect(plan).toEqual({ settings: { translation: false }, skipped: 1 })
    expect(prefs).toEqual(before)
  }
})

it('decodes the complete set without collisions or leaking extra properties into settings', () => {
  const fields = cases.map(([key]) => key)
  const packet = Object.fromEntries(fields.map(key => [key, {}]))
  const decoded = decode(packet)
  expect(new Set(fields).size).toBe(75)
  expect(Object.keys(decoded)).toHaveLength(75)
  expect(Object.keys(decoded).filter(key => key.startsWith('unknown'))).toHaveLength(22)
  expect(decode({ ['__proto__']: { active: true }, constructor: {}, format: 'folia-settings' }))
    .toEqual({ unknown0: { active: true }, unknown1: {}, unknown2: 'folia-settings' })
})
