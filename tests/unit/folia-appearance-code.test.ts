import { expect, it } from 'vitest'
import { decodeFoliaCode, foliaPreferences } from '../../src/main/preferences/foliaPreferences'
import { empty } from '../../src/shared/model'

// Folia 0.8.6 appearanceCodec.ts at 770fe5c9. Keep these wire names
// independent of the production mapping so omissions cannot hide in a loop.
const cases: [string, string | null][] = [
  ['t', 'theme'],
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
  ['lfs', 'lyricsFontStyle'],
  ['lfn', 'lyricsFontScale'],
  ['lfw', 'lyricsFontWeight'],
  ['lff', 'lyricsFontFallbackFamilies'],
  ['lcf', 'lyricsCustomFontFamily'],
  ['sfi', 'subtitleFontInheritsLyrics'],
  ['sfsz', 'subtitleFontScale'],
  ['sfs', 'subtitleFontStyle'],
  ['sfw', 'subtitleFontWeight'],
  ['sff', 'subtitleFontFamily'],
  ['sfff', 'subtitleFontFallbackFamilies'],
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
  ['fp', 'foliumParams'],
  ['ubl', 'urlBackgroundList'],
  ['ubid', 'urlBackgroundSelectedId'],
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
  ['stpo', 'stageTrackPillInObs'],
  ['stpp', 'stageTrackPillPosition'],
  ['lwse', 'libraryWallStackEdges'],
  ['lwsc', 'libraryWallSeamClear'],
  ['lwss', 'libraryWallSeamStyle'],
  ['lwbl', 'libraryWallBackdropLyrics'],
  ['lwbb', 'libraryWallBackdropBlur'],
  ['lwsd', 'libraryWallSeamDirection'],
  ['lbco', 'latticeBadgeCurrentOnly'],
  ['phb', 'playerHeaderBlur'],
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
  expect(Object.keys(decoded).filter(key => key.startsWith('unknown'))).toHaveLength(0)
  expect(decode({ ['__proto__']: { active: true }, constructor: {}, format: 'folia-settings' }))
    .toEqual({ unknown0: { active: true }, unknown1: {}, unknown2: 'folia-settings' })
})

it('retains wall materials, layer switches and the broadcast card without accepting arbitrary CSS', () => {
  const plan = foliaPreferences(decode({
    stpo: true, lwse: true, lwsc: false, lwss: 'hatch', lwbl: true, lwbb: false, lwsd: 'auto-reverse', lbco: true
  }), empty().prefs)
  expect(plan).toEqual({ skipped: 0, settings: {
    cardInObs: true, wallStack: true, wallClear: false, wallStyle: 'hatch', wallLyrics: true,
    wallBlur: false, wallDirection: 'auto-reverse', wallBadge: true
  } })
  expect(() => foliaPreferences(decode({ lwss: 'url(file:)', lwsd: true }), empty().prefs))
    .toThrow('No compatible settings')
})

it('accepts a readable day and night pair and offline Folium values, omitting URLs and private controls', () => {
  const code = decode({
    t:{l:{n:'Day',bg:'#ffffff',pc:'#202020',ac:'#112233',sc:'#222222'},
      d:{n:'Night',bg:'#101010',pc:'#ffffff',ac:'#eeeeee',sc:'#dedede'}},
    phb:true,ubl:[{url:'https://invalid.example/?private'}],ubid:'private',
    fp:{'visualizer:visualizer52hz:rings':{speed:0.8,apiKey:'ignored',prefetch:true},
      'section:mod:visualizer52hz:rings':{motion:true},'visualizer:unknown':{active:true}}
  })
  expect(JSON.stringify(code)).not.toContain('private')
  const result = foliaPreferences(code,empty().prefs)
  expect(result).toMatchObject({skipped:2,settings:{
    foliaDisplay:{headerBlur:true,pair:{light:{name:'Day'},dark:{name:'Night'}}},
    foliaProfiles:{'mod:visualizer52hz:rings':{params:{speed:0.8},section:{motion:true}}}
  }})
  expect(JSON.stringify(result)).not.toMatch(/ignored|prefetch|unknown/)
  expect(()=>foliaPreferences(decode({ubl:['https://invalid.example/'],ubid:1}),empty().prefs)).toThrow()
})

it('round trips the typed name and fallback fields and skips unsafe font values separately', () => {
  const result = foliaPreferences(decode({lfs:'mono',lfw:510,lff:['测试字体'],lcf:'Face A',
    sfi:false,sfs:'serif',sfw:420,sff:'Face B',sfff:['Face C','Face D']}), empty().prefs)
  expect(result).toMatchObject({skipped:0,settings:{foliaDisplay:{fonts:{
    lyricsFontStyle:'mono',lyricsFontWeight:510,lyricsFontFallbackFamilies:['测试字体'],lyricsCustomFontFamily:'Face A',
    subtitleFontInheritsLyrics:false,subtitleFontStyle:'serif',subtitleFontWeight:420,
    subtitleFontFamily:'Face B',subtitleFontFallbackFamilies:['Face C','Face D']
  }}}})
  expect(foliaPreferences(decode({lfw:22,sfs:'url(x)',lcf:'file:demo',sfff:['a','a'],sst:true}),empty().prefs))
    .toEqual({settings:{translation:true},skipped:4})
})
