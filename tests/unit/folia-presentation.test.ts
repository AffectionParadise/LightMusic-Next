import { expect, it } from 'vitest'
import { nebbiaPreset } from '../../src/shared/nebbiaPresets'
import { empty } from '../../src/shared/model'
import { nextFoliaStyle } from '../../src/shared/folia'
import { commandSchema } from '../../src/main/commands'
import { decodeDisplay, transferPlan, selectedPatch } from '../../src/main/preferences/portable'
import { update } from '../../src/main/preferences/preferences'
import { changeStageRow, foliaDisplayDefaults as initial, stagePresentation, validFoliaDisplay, stageModes } from '../../src/shared/foliaPresentation'

const code = (data: unknown) => 'folia-theme://' + Buffer.from(JSON.stringify(data)).toString('base64')
const plan = (data: unknown) => transferPlan(decodeDisplay(code(data)), empty().prefs)
it('maps the resolved cover theme and render quality to independently selectable groups', () => {
  const value = plan({ stas:false, stag:true, tgs:'cover', lrq:{scale:1.5,antialias:'on'}, sphs:'line' })
  expect(value.preview.skipped).toBe(0)
  expect(value.after).toMatchObject({songThemeMode:'auto',lyricRenderScale:1.5,lyricAntialias:'on',scratchHandle:'slim'})
  const restored = empty().prefs
  update(restored,selectedPatch(value,value.preview.token,['appearance'],restored))
  expect(restored).toMatchObject({songThemeMode:'auto',lyricRenderScale:1,scratchHandle:'slim'})
  expect(plan({stas:true,stag:true,tgs:'ai'}).after.songThemeMode).toBe('manual')
  expect(plan({stas:true,stag:false,sphs:'shapes'}).after.scratchHandle).toBe('shapes')
  expect(plan({stas:true,lrq:{scale:999,antialias:'unknown'}}).preview.skipped).toBe(1)
})
it('cycles every Nebbia preset and keeps custom combinations until the user clicks', () => {
  for (const key of ['appear', 'fade'] as const) {
    const start = nebbiaPreset(key, ['custom'], true)
    expect(start.label).toBe('Custom')
    let current = start.next
    const labels = new Set()
    for (let i = 0; i < (key === 'appear' ? 4 : 3); i++) {
      const preset = nebbiaPreset(key, current, false)
      labels.add(preset.label)
      current = preset.next
    }
    expect(labels.size).toBe(key === 'appear' ? 4 : 3)
    expect(current).toEqual(start.next)
  }
})
it('keeps both new renderers, random range and dependent fields in the same portable preview', () => {
  expect(stageModes.length).toBeGreaterThanOrEqual(59)
  expect(new Set(stageModes).size).toBe(stageModes.length)
  expect(stageModes.filter(id => !id.startsWith('mod:'))).toHaveLength(20)
  for (const vm of ['classic','miro','still']) {
    const value = plan({ rvms:true, rvm:['classic','miro'], vm, vo:0.6, lfn:1.2, sst:true })
    expect(value.preview.skipped).toBe(0)
    const restored = empty().prefs
    const patch = selectedPatch(value,value.preview.token,['lyrics'],restored)
    update(restored, patch)
    expect(restored).toMatchObject({ foliaRandom:true, style:vm,
      foliaDisplay:{pool:['classic','miro']}, foliaProfiles:{[vm]:{scale:1.2,opacity:0.6}} })
  }
  expect(nextFoliaStyle('miro',()=>0,['miro'])).toBe('miro')
  expect(nextFoliaStyle('miro',()=>0,['classic','miro'])).toBe('classic')
  expect(nextFoliaStyle('normal',()=>0,['classic'])).toBe('normal')
})
it('round-trips active subtitle layers, background, independent decorations and reduced motion',()=>{
  const value = plan({vbm:'common',ccb:true,bo:0.25,dvv:true,dvgb:true,stm:true,
    shs:false,hsb:false,sob:false,soo:0.5,sulb:false,sfsz:1.25,scm:'romanization',
    sovl:'current+romanization+translation|only',atd:false,atli:true})
  expect(value.preview.skipped).toBe(0)
  expect(value.after.staticLyrics).toBe(true)
  expect(value.after.foliaDisplay).toMatchObject({keywords:false,icons:true,content:'romanization'})
  expect(stagePresentation(value.after.foliaDisplay!, 'romanization')).toMatchObject({
    background:{transparent:false,mode:'common',common:{opacity:0.25,useCoverColorBg:true,disableGeometricBackground:true,disableVignette:true}},
    showHarmonySubtitle:false,harmonySubtitleBackground:false,subtitleOverlayBackground:false,
    subtitleUpcomingLyricsBlur:false,subtitleOverlayOpacity:0.5,subtitleFontScale:1.25,
    subtitleOverlayLayout:'current+romanization+translation|only'
  })
  expect(stagePresentation(initial,'translation')).toMatchObject({background:{transparent:true},subtitleOverlayLayout:'translation|only'})
})
it('converts bundled tuning and per-part strengths without enabling analyses or remote sources',()=>{
  const value=plan({ct:{hw:true,cws:2},cat:{hw:true},ft:{hw:true},pt:{hw:true},
    vt:{miro:{snowNight:true,extra:true,secret:'abc',url:'https://private.invalid'},
      nebbia:{directWrite:true,appear:['write','fade'],fade:['unrecognized']}},
    lbt:{dop:0.23},smb:{md:'on',ef:{'nebbia.drizzleRide':[1,1,{rain:0.5}]}},ubl:['https://private.invalid']})
  expect(value.preview.skipped).toBe(1)
  expect(value.after.foliaDisplay?.backgrounds.latent.ditheringOpacity).toBe(0.23)
  for(const id of ['classic','cadenza','fume','partita'])expect(value.after.foliaProfiles?.[id].tuning?.handwriting).toBe(true)
  expect(value.after.foliaProfiles?.nebbia.beatEffects?.['nebbia.drizzleRide'].parts?.rain).toBe(0.5)
  expect(value.after.foliaProfiles?.miro.tuning).toEqual({snowNight:true})
  expect(value.after.foliaProfiles?.nebbia.tuning).toEqual({directWrite:true,appear:['write','fade']})
  expect(value.after.foliaAnalysis).toBeUndefined()
  expect(JSON.stringify(value)).not.toContain('private.invalid')
})
it('rejects malformed stage preferences at both the command and reload boundaries',()=>{
  const valid = {...initial, pool:['still','miro']}
  const command = (foliaDisplay:unknown)=>commandSchema.safeParse({type:'settings',patch:{foliaDisplay}}).success
  expect(command(valid)).toBe(true)
  for(const entry of [{background:'url'},{opacity:1.01},{pool:['normal']},{pool:['miro','miro']},{rows:'next+next'},
    {rows:'current+next+next+next'},{content:'javascript'},{backgrounds:{monet:{src:'file:///secret'}}}]) {
    const bad={...valid,...entry}
    expect(validFoliaDisplay(bad)).toBe(false)
    expect(command(bad)).toBe(false)
    const p=empty().prefs
    update(p,{foliaDisplay:bad})
    expect(p.foliaDisplay).toEqual(initial)
  }
})

it('respects the preview switch in auto layout, even when there are no subtitles', () => {
  for (const track of ['translation', 'romanization']) {
    expect(stagePresentation(initial,track).subtitleOverlayLayout).toBe(track+'|only')
    expect(stagePresentation({...initial,upcoming:true},track).subtitleOverlayLayout).toBe(track)
  }
})

it('keeps successive upcoming lines distinct without offering duplicate language rows', () => {
  expect(changeStageRow('current+translation',0,'translation')).toBe('translation+romanization')
  expect(changeStageRow('current+translation+romanization',0,'romanization')).toBe('romanization+translation+next')
  expect(changeStageRow('current+next',2,'next')).toBe('current+next+next')
  expect(changeStageRow('current+translation',2,'translation')).toBe('current+translation')
  expect(changeStageRow('current+translation+next',1,'off')).toBe('current')
  expect(changeStageRow('current',2,'next')).toBe('current')
})
