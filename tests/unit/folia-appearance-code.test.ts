import { expect, it } from 'vitest'
import { decodeFoliaCode, foliaPreferences } from '../../src/main/preferences/foliaPreferences'
import { empty } from '../../src/shared/model'
import { decodeDisplay, transferPlan, selectedPatch } from '../../src/main/preferences/portable'
import { portableIds } from '../../src/shared/portable'
import { update } from '../../src/main/preferences/preferences'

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

// Exercise the transfer allowlist as well as the codec. A recognized name can
// otherwise be silently dropped between decoding and group selection.
const samples: Record<string, [unknown, string]> = {
  t:[{l:{n:'Day',bg:'#ffffff',pc:'#202020',ac:'#112233',sc:'#222222'},
    d:{n:'Night',bg:'#101010',pc:'#ffffff',ac:'#eeeeee',sc:'#dedede'}},'foliaDisplay.pair'],
  vm:['sonnet','style'], rvms:[true,'foliaRandom'], rvm:[['nebbia'],'foliaDisplay.pool'],
  vbm:['latent','foliaDisplay.background'], bo:[0.4,'foliaDisplay.opacity'], ccb:[true,'foliaDisplay.coverColor'],
  dvgb:[true,'foliaDisplay.shapes'], dvv:[true,'foliaDisplay.vignette'], stm:[true,'staticLyrics'],
  vo:[0.63,'foliaProfiles.sonnet.opacity'], lrq:[{scale:0.75},'lyricRenderScale'],
  hpts:[true,'foliaDisplay.subtitles'],sst:[false,'translation'],scm:['romanization','foliaDisplay.content'],
  sovl:['current+translation+next','foliaDisplay.rows'],sob:[false,'foliaDisplay.shade'],
  sulb:[false,'foliaDisplay.blur'],soo:[0.5,'foliaDisplay.subtitleOpacity'],shs:[false,'foliaDisplay.harmony'],
  hsb:[false,'foliaDisplay.harmonyShade'],lfs:['mono','foliaDisplay.fonts.lyricsFontStyle'],
  lfn:[1.2,'foliaProfiles.sonnet.scale'],lfw:[510,'foliaDisplay.fonts.lyricsFontWeight'],
  lff:[['Fallback A'],'foliaDisplay.fonts.lyricsFontFallbackFamilies'],lcf:['Font A','foliaDisplay.fonts.lyricsCustomFontFamily'],
  sfi:[false,'foliaDisplay.fonts.subtitleFontInheritsLyrics'],sfsz:[1.3,'foliaDisplay.subtitleScale'],
  sfs:['serif','foliaDisplay.fonts.subtitleFontStyle'],sfw:[420,'foliaDisplay.fonts.subtitleFontWeight'],
  sff:['Font B','foliaDisplay.fonts.subtitleFontFamily'],sfff:[['Fallback B'],'foliaDisplay.fonts.subtitleFontFallbackFamilies'],
  vt:[{miro:{snowNight:true}},'foliaProfiles.miro.tuning.snowNight'],
  ct:[{hw:true},'foliaProfiles.classic.tuning.handwriting'],cat:[{hw:true},'foliaProfiles.cadenza.tuning.handwriting'],
  pt:[{hw:true},'foliaProfiles.partita.tuning.handwriting'],ft:[{hw:true},'foliaProfiles.fume.tuning.handwriting'],
  clt:[{cst:true},'foliaProfiles.claddagh.tuning.showTranslation'],
  cpt:[{sem:false},'foliaProfiles.cappella.tuning.showEmoMessages'],tt:[{sp:0.2},'foliaProfiles.tilt.tuning.splitProbability'],
  dot:[{spa:true},'foliaProfiles.diorama.tuning.showParticles'],
  mbt:[{mbb:4},'foliaDisplay.backgrounds.monet.backgroundBlurPx'],
  nbt:[{cs:5},'foliaDisplay.backgrounds.nomand.colorSteps'],
  lbt:[{dop:0.23},'foliaDisplay.backgrounds.latent.ditheringOpacity'],
  sbt:[{bl:true},'foliaDisplay.backgrounds.sora.blank'],mt:[{msd:true},'foliaProfiles.monet.tuning.showDescription'],
  pdt:[{sgd:true},'foliaProfiles.pendolo.tuning.showGearDecor'],snt:[{sg:false},'foliaProfiles.sonnet.tuning.showGuide'],
  smb:[{ef:{'nebbia.drizzleRide':[1,1,{rain:0.5}]}},'foliaProfiles.nebbia.beatEffects'],
  tmp:[{sb:true},'foliaProfiles.tempera.tuning.showBlocks'],lmt:[{li:0.8},'foliaProfiles.lumiere.tuning.lightIntensity'],
  fp:[{'visualizer:visualizer52hz:rings':{speed:0.8}},'foliaProfiles.mod:visualizer52hz:rings.params.speed'],
  ubl:[['https://invalid.example/hidden'],''],ubid:['hidden',''],
  stas:[true,'songThemeMode'],stag:[true,'songThemeMode'],tgs:['cover','songThemeMode'],fst:[true,'followOS'],
  atd:[false,'foliaDisplay.icons'],atwc:[false,'foliaDisplay.keywords'],atli:[false,'foliaDisplay.icons'],
  stp:['always','cardMode'],stpt:[17,'cardSeconds'],stph:[false,'cardOnHome'],stpo:[true,'cardInObs'],
  stpp:[{x:0.25,y:0.3},'cardX'],lwse:[true,'wallStack'],lwsc:[true,'wallClear'],lwss:['hatch','wallStyle'],
  lwbl:[true,'wallLyrics'],lwbb:[true,'wallBlur'],lwsd:['vertical','wallDirection'],lbco:[true,'wallBadge'],
  phb:[true,'foliaDisplay.headerBlur'],sphs:['line','scratchHandle']
}
it.each(cases)('round trips the approved preference for %s or explicitly skips a URL', key => {
  const [value, target] = samples[key]
  const input = { ...(['vo','lfn'].includes(key) && {vm:'sonnet'}),
    ...(key === 'stag' && {tgs:'cover'}), ...(key === 'tgs' && {stag:true}),
    ...(!target && {sst:false}), [key]:value }
  const json = decodeDisplay('folia-theme://' + Buffer.from(JSON.stringify(input)).toString('base64'))
  const prefs = empty().prefs
  const plan = transferPlan(json,prefs)
  expect(plan.preview.skipped).toBe(target ? 0 : 1)
  expect(selectedPatch(plan,plan.preview.token,[],prefs)).toEqual({})
  const patch = selectedPatch(plan,plan.preview.token,portableIds,prefs)
  if (target) expect(patch).toHaveProperty(target)
  else {
    expect(json).not.toContain('hidden')
    expect(patch).toEqual({ translation:false })
  }
  update(prefs,patch)
  expect(transferPlan(json,prefs).preview.groups).toEqual([])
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

it('models all four reachable priority states in preview, skip and application',()=>{
  for(const current of ['off','manual','auto','custom']){
    for(const follow of [undefined,true,false]){
      for(const generate of [undefined,true,false]){
        const prefs=empty().prefs
        update(prefs,{songThemeMode:current})
        expect(prefs.songThemeMode).toBe(current)
        const data={stas:follow,stag:generate,tgs:generate?'cover':undefined,stpo:true}
        const plan=transferPlan(decodeDisplay('folia-theme://'+Buffer.from(JSON.stringify(data)).toString('base64')),prefs)
        const patch=selectedPatch(plan,plan.preview.token,portableIds,prefs)
        const skipped=selectedPatch(plan,plan.preview.token,portableIds,prefs,true)
        const fixed=current==='custom'&&follow!==true&&generate!==true
        const linked=follow??(current==='manual'||current==='auto')
        const expected=generate?'auto':fixed?'custom':!linked?'off':
          generate===false||current!=='auto'?'manual':'auto'
        expect(patch.songThemeMode??current).toBe(expected)
        expect(skipped).toEqual({cardInObs:true})
      }
    }
  }
})

it('preserves the linked switching and generation mode as one choice without suppressing other settings', () => {
  const prefs = empty().prefs
  const json = decodeDisplay('folia-theme://' + Buffer.from(
    JSON.stringify({stas:false,stag:true,tgs:'cover',stpo:true})).toString('base64'))
  const plan = transferPlan(json,prefs)
  const {token} = plan.preview
  expect(selectedPatch(plan,token,portableIds,prefs)).toMatchObject({songThemeMode:'auto',cardInObs:true})
  expect(selectedPatch(plan,token,portableIds,prefs,true)).toEqual({cardInObs:true})
  const edited = {...prefs, songThemeMode:'manual'}
  expect(()=>selectedPatch(plan,token,portableIds,edited)).toThrow('Preferences changed')
  expect(selectedPatch(plan,token,portableIds,edited,true)).toEqual({cardInObs:true})
  expect(()=>selectedPatch(plan,token,portableIds,{...edited,cardInObs:true},true)).toThrow('Preferences changed')
  expect(()=>selectedPatch(plan,'wrong',portableIds,prefs,true)).toThrow('Preview expired')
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
