import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOMParser } from '@xmldom/xmldom'
import { afterEach, expect, it, vi } from 'vitest'
import { readV4aProfile } from '../../src/renderer/src/audio/v4aProfile'
import { update } from '../../src/main/preferences/preferences'
import { defaults } from '../../src/shared/model'
import { dynamicModels, fireCurves, viperProfiles, viperLimits } from '../../src/shared/viper'
import { exportV4a, v4aTargets, validV4aExport } from '../../src/shared/v4aExport'

afterEach(() => vi.unstubAllGlobals())
const prf = (...rows: string[]) =>
  ['# ViPER4Android', 'profile_name=Sample', ...rows.map((row) => 'viper4android.headphonefx.' + row)].join(
    '\r\n'
  )

it('converts one SharedPreferences route with panel units without applying external resources', () => {
  vi.stubGlobal('DOMParser', DOMParser)
  const { settings, ir, ddc } = readV4aProfile(`<?xml version="1.0" encoding="utf-8" standalone="yes"?>
    <map>
      <boolean name="viper4android.headphonefx.enable" value="true"/>
      <boolean name="viper4android.headphonefx.fidelity.bass.enable" value="true"/>
      <string name="viper4android.headphonefx.fidelity.bass.mode">1</string>
      <string name="viper4android.headphonefx.fidelity.bass.gain">450</string>
      <string name="viper4android.headphonefx.fidelity.bass.freq">66</string>
      <boolean name="viper4android.headphonefx.convolver.enable" value="true"/>
      <string name="viper4android.headphonefx.convolver.kernel">external.irs</string>
      <boolean name="viper4android.headphonefx.viperddc.enable" value="true"/>
      <string name="viper4android.headphonefx.outvol">50</string>
      <string name="viper4android.headphonefx.channelpan">-20</string>
      <boolean name="effectsOn" value="false"/>
    </map>`)
  expect([ir, ddc]).toEqual([true, true])
  expect(settings).toMatchObject({
    viperBassMode: 'pure',
    viperBass: 14.8,
    viperBassHz: 66,
    viperImpulse: '',
    viperBalance: -20,
    viperTrim: -6,
    viperClarity: 0
  })
  expect(settings).not.toHaveProperty('ddcId')
  expect(settings).not.toHaveProperty('effectsOn')
  const p = structuredClone(defaults)
  update(p, settings)
  expect(p).toMatchObject(settings)
})

it('maps all public EQ and device presets, including the terminal separator', () => {
  for (const curve of fireCurves) {
    const { settings } = readV4aProfile(
      prf('fireq.enable=boolean=true', 'fireq.custom=string=' + curve.values.join(';') + ';')
    )
    expect(settings.viperBands).toEqual(curve.values)
  }
  for (const m of dynamicModels) {
    const { settings } = readV4aProfile(
      prf(
        'dynamicsystem.enable=boolean=true',
        'dynamicsystem.coeffs=string=' + m.values.join(';'),
        'dynamicsystem.bass=string=36'
      )
    )
    expect(settings).toMatchObject({ viperMonitor: m.id, viperDynamic: 36 })
  }
})

it('keeps the speaker route separate and ignores headphone-only values', () => {
  const { settings, speaker } = readV4aProfile(
    'viper4android.speakerfx.enable=boolean=false\nviper4android.speakerfx.spkopt.enable=boolean=true\nviper4android.speakerfx.limiter=string=70\n' +
      prf('tube.enable=boolean=true')
  )
  expect(speaker).toBe(true)
  expect(settings).toMatchObject({
    viperSpeaker: true,
    viperEnabled: false,
    viperTube: 0,
    viperCeiling: -3.1
  })
})

it('converts original depth and width pairs, timing, room scale, gain caps and mode indices', () => {
  const { settings } = readV4aProfile(
    prf(
      'colorfulmusic.enable=boolean=true',
      'colorfulmusic.coeffs=string=160;500',
      'cure.enable=boolean=true',
      'cure.crossfeed=string=2',
      'vhs.enable=boolean=true',
      'vhs.qual=string=4',
      'vse.enable=boolean=true',
      'vse.value=string=0.3',
      'reverb.enable=boolean=true',
      'reverb.roomsize=string=90',
      'diffsurr.enable=boolean=true',
      'diffsurr.delay=string=800',
      'playbackgain.enable=boolean=true',
      'playbackgain.ratio=string=100',
      'playbackgain.maxscaler=string=3000',
      'fidelity.clarity.enable=boolean=true',
      'fidelity.clarity.mode=string=2',
      'fidelity.clarity.gain=string=250'
    )
  )
  expect(settings).toMatchObject({
    viperField: 60,
    viperCenter: 3.5,
    viperCrossfeed: 100,
    viperRoom: 'cinema',
    viperExciter: 30,
    viperArea: 9,
    viperDelay: 8,
    viperAgc: 50,
    viperMaxGain: 10,
    viperClarityMode: 'xhifi',
    viperClarity: 11
  })
})

it('rejects ambiguous, malformed and out-of-range profiles before application', () => {
  vi.stubGlobal('DOMParser', DOMParser)
  for (const text of [
    '',
    '<map/>',
    '<!DOCTYPE map><map/>',
    '<map><boolean name="viper4android.headphonefx.enable" value="true"><b/></boolean></map>',
    'profile_name=empty',
    prf('enable=boolean=false', 'enable=boolean=true'),
    prf('vse.enable=boolean=yes'),
    prf('fidelity.bass.enable=boolean=true', 'fidelity.bass.gain=string=999'),
    prf('fireq.enable=boolean=true', 'fireq.custom=string=1;2;NaN;'),
    prf('channelpan=string=Infinity'),
    prf('outvol=string=-50'),
    prf('vhs.enable=boolean=true', 'vhs.qual=string=7'),
    prf('diffsurr.enable=boolean=true', 'diffsurr.delay=string=' + '1'.repeat(65536))
  ])
    expect(() => readV4aProfile(text)).toThrow()
})

it.each(['xml', 'prf'] as const)(
  'round trips the four Android routes in %s with original units',
  (format) => {
    vi.stubGlobal('DOMParser', DOMParser)
    const p = {
      ...defaults,
      viperEnabled: true,
      viperSpeaker: true,
      viperVerb: true,
      viperArea: 8,
      viperDry: 70,
      viperReverbWet: 42,
      viperEq: true,
      viperBands: fireCurves[1].values.slice(),
      viperBass: 14.8,
      viperBassHz: 78,
      viperCrossfeed: 61,
      viperDynamic: 36,
      viperMonitor: dynamicModels[3].id,
      viperTrim: -6,
      viperCeiling: -3.1,
      viperImpulse: 'private.irs',
      ddcId: 'stock:42',
      ddcEnabled: true
    }
    for (const target of v4aTargets) {
      const out = exportV4a(p, { format, name: '试听', target })
      expect(out.filename).toBe(
        format === 'xml' ? 'com.vipercn.viper4android_v2.' + target + '.xml' : '试听.prf'
      )
      expect(out.text).not.toContain('private')
      if (format === 'prf') expect(out.text).toContain('profile_name=试听\n')
      const { settings, ir, ddc, speaker } = readV4aProfile(out.text)
      expect(ir).toBe(false)
      expect(speaker).toBe(target === 'speaker')
      expect(ddc).toBe(!speaker)
      expect(settings).toMatchObject({
        viperEnabled: true,
        viperTrim: -6,
        viperCeiling: -3.1,
        viperEq: true,
        viperBands: p.viperBands,
        viperArea: 8,
        viperDry: 70,
        viperReverbWet: 40
      })
      if (speaker) {
        expect(out.text).not.toMatch(/viperddc|fidelity|headphonefx\.enable/)
        expect(settings.viperSpeaker).toBe(true)
      } else {
        expect(settings).toMatchObject({
          viperBass: 14.8,
          viperBassHz: 78,
          viperCrossfeed: 60,
          viperMonitor: p.viperMonitor,
          viperDynamic: 36
        })
        expect(out.text).toContain(format === 'xml' ? 'viperddc.device">42<' : 'viperddc.device=string=42')
        expect(out.text).toContain(format === 'xml' ? 'bass.gain">450<' : 'bass.gain=string=450')
      }
    }
  }
)

it('rejects ambiguous file names, extra options and personal correction references', () => {
  const options = { format: 'prf', target: 'headset', name: 'Demo' } as const
  for (const name of ['', '../profile', 'a=b', 'COM2', 'A\nB', 'a'.repeat(61)])
    expect(validV4aExport({ ...options, name })).toBe(false)
  expect(validV4aExport({ ...options, path: 'file' })).toBe(false)
  expect(validV4aExport({ ...options, target: 'other' })).toBe(false)
  const out = exportV4a({ ...defaults, ddcId: 'private.vdc', ddcEnabled: true }, options)
  expect(out.text).not.toContain('private')
  expect(readV4aProfile(out.text).ddc).toBe(false)
})

// Optional original Android resources. Keep them out of source distributions.
const resources = process.env.LIGHTMUSIC_V4A_RES
it.runIf(resources)('checks emitted keys and selectable values against both original expert panels', () => {
  const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml')
  const load = (path: string) => parse(readFileSync(join(resources!, path), 'utf8'))
  const choices = new Map(
    Array.from(
      load('values/arrays.xml').getElementsByTagName('string-array'),
      (node) =>
        [
          node.getAttribute('name'),
          Array.from(node.getElementsByTagName('item'), (item) => item.textContent)
        ] as const
    )
  )
  const edge = (index: number) =>
    Object.fromEntries(Object.entries(viperLimits).map(([key, values]) => [key, values[index]]))
  const samples = [...viperProfiles.map(({ values }) => values), edge(0), edge(1)]
  for (const target of v4aTargets) {
    const panel = load('xml/' + (target === 'speaker' ? 'speaker' : 'headset') + '_preferences_l2.xml')
    const fields = new Map(
      Array.from(
        panel.getElementsByTagName('*'),
        (node) => [node.getAttribute('android:key'), node] as const
      )
    )
    for (const sample of samples) {
      const { text } = exportV4a({ ...defaults, ...sample }, { target, name: 'Studio', format: 'xml' })
      const xml = parse(text)
      for (const node of Array.from(xml.getElementsByTagName('*'))) {
        if (node.tagName === 'map') continue
        const key = node.getAttribute('name')
        const entry = fields.get(key)
        expect(entry, String(key)).toBeDefined()
        const steps = entry?.getAttribute('android:entryValues')?.split('/')[1]
        if (steps) expect(choices.get(steps), String(key)).toContain(node.textContent)
      }
    }
  }
})
