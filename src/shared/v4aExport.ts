import { dynamicModels, viperModes, type ViperSettings } from './viper'
import type { ddcDefaults } from './ddc'

// Android 4.x–5.x expert panel, arrays.xml and ViPER4AndroidService.
// Only public numeric choices are emitted. Device references never use a path.
export const v4aTargets = ['headset', 'bluetooth', 'usb', 'speaker'] as const
export type V4aTarget = (typeof v4aTargets)[number]
type V4aFile = { format: 'xml' | 'prf'; target: V4aTarget; name: string }
export type V4aExport = V4aFile | { format: 'folder'; target: 'all'; name: string }
export const v4aGains = [0, 3.5, 6, 8, 10, 11, 12, 13, 14, 14.8, 15.6, 16.3, 17]

export function validV4aExport(v: unknown): v is V4aExport {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== 3) return false
  const { format, target, name } = v as V4aExport
  return (
    (format === 'folder'
      ? target === 'all'
      : (format === 'xml' || format === 'prf') && v4aTargets.includes(target)) &&
    typeof name === 'string' &&
    !!name &&
    name === name.trim() &&
    name.length <= 60 &&
    !/[<>:"/\\|?*=\x00-\x1f\x7f]/.test(name) &&
    !/[. ]$/.test(name) &&
    !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)
  )
}

const percent = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
const output = [30, 50, 70, 80, 90, 100]
const bassSteps = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 33, 36, 40, 45, 50, 55, 60, 70,
  80, 90, 100
]
const nearest = (x: number, steps: number[]) =>
  steps.reduce((a, b) => (Math.abs(x - b) < Math.abs(x - a) ? b : a))
const db = (v: number) => Math.round(200 * Math.log10(v / 100)) / 10
const scale = (gain: number, steps: number[]) =>
  steps.reduce((a, b) => (Math.abs(gain - db(b)) < Math.abs(gain - db(a)) ? b : a))
export function exportV4a(p: ViperSettings & typeof ddcDefaults, options: V4aFile) {
  if (!validV4aExport(options)) throw Error('Invalid export')
  const { format, target, name } = options
  const speaker = target === 'speaker'
  const values = new Map<string, string | boolean>()
  function put(key: string, value: boolean | string | number, sp = false) {
    values.set(
      'viper4android.' + (sp ? 'speakerfx.' : 'headphonefx.') + key,
      typeof value === 'boolean' ? value : String(value)
    )
  }
  put('enable', p.viperEnabled, speaker)
  put('fireq.enable', p.viperEq)
  put('fireq', 'custom')
  put('fireq.custom', p.viperBands.join(';') + ';')
  // A phone kernel needs to be picked on the phone. Always clear both fields.
  put('convolver.enable', false)
  put('convolver.kernel', '')
  put(
    'convolver.crosschannel',
    nearest(p.viperIrCross, [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 80])
  )
  put('reverb.enable', p.viperVerb)
  put('reverb.roomsize', 10 * Math.round(p.viperArea))
  put('reverb.roomwidth', 10 * Math.round(p.viperRoomWidth))
  put('reverb.damp', nearest(p.viperDamping, percent))
  put('reverb.dry', nearest(p.viperDry, percent))
  put('reverb.wet', nearest(p.viperReverbWet, percent))
  put('playbackgain.enable', p.viperAgc > 0)
  put('playbackgain.ratio', p.viperAgc <= 37.5 ? 50 : p.viperAgc <= 75 ? 100 : 300)
  put('playbackgain.maxscaler', 100 * Math.round(p.viperMaxGain))
  put('playbackgain.volume', scale(p.viperTarget + 16, output))
  put('outvol', scale(p.viperTrim, [1, 5, ...Array.from({ length: 20 }, (_, i) => 10 * (i + 1))]))
  put('limiter', scale(p.viperCeiling, output), speaker)
  if (speaker) put('spkopt.enable', p.viperSpeaker, true)
  else {
    const stock = /^stock:([0-9]{1,10})$/.exec(p.ddcId)?.[1]
    put('viperddc.enable', !!stock && p.ddcEnabled)
    put('viperddc.device', stock ?? '')
    put('vse.enable', p.viperExciter > 0)
    put('vse.value', (Math.max(1, Math.round(p.viperExciter / 10)) / 10).toFixed(1))
    const width = 10 * Math.max(2, Math.round(p.viperField / 10))
    put('colorfulmusic.enable', p.viperField > 0 || p.viperCenter > 0)
    put('colorfulmusic.coeffs', 100 + width + ';' + (50 + 7.5 * width))
    put(
      'colorfulmusic.midimage',
      scale(
        p.viperCenter,
        percent.map((n) => 100 + n)
      )
    )
    put('diffsurr.enable', p.viperSurround > 0)
    put('diffsurr.delay', 100 * nearest(p.viperDelay, [2, 5, 8, 10, 12, 14, 16, 18, 20]))
    put('vhs.enable', p.viperRoom !== 'off')
    put('vhs.qual', Math.max(0, viperModes.viperRoom.indexOf(p.viperRoom) - 1))
    const model =
      dynamicModels.find((m) => m.id === p.viperMonitor) ??
      dynamicModels[p.viperMonitor === 'phones' ? 2 : p.viperMonitor === 'speaker' ? 15 : 4]
    put('dynamicsystem.enable', p.viperDynamic > 0)
    put('dynamicsystem.coeffs', model.values.join(';'))
    put('dynamicsystem.bass', nearest(p.viperDynamic, bassSteps))
    put('tube.enable', p.viperTube > 0)
    put('fidelity.bass.enable', p.viperBass > 0)
    put(
      'fidelity.bass.mode',
      p.viperBassMode === 'pure' || p.viperBassMode === 'harmonic'
        ? 1
        : p.viperBassMode === 'subwoofer' || p.viperBassMode === 'punch'
          ? 2
          : 0
    )
    put('fidelity.bass.freq', nearest(p.viperBassHz, [30, 40, 50, 60, 66, 78, 80, 100]))
    put('fidelity.bass.gain', 50 * v4aGains.indexOf(nearest(p.viperBass, v4aGains.slice(1))))
    put('fidelity.clarity.enable', p.viperClarity > 0)
    put(
      'fidelity.clarity.mode',
      p.viperClarityMode === 'ozone' || p.viperClarityMode === 'air'
        ? 1
        : p.viperClarityMode === 'xhifi'
          ? 2
          : 0
    )
    put('fidelity.clarity.gain', 50 * v4aGains.indexOf(nearest(p.viperClarity, v4aGains.slice(1, 10))))
    put('cure.enable', p.viperCrossfeed > 0)
    put('cure.crossfeed', [30, 60, 100].indexOf(nearest(p.viperCrossfeed, [30, 60, 100])))
    put(
      'channelpan',
      nearest(
        p.viperBalance,
        percent.map((n) => n * 2 - 100)
      )
    )
  }
  const filename = format === 'prf' ? name + '.prf' : 'com.vipercn.viper4android_v2.' + target + '.xml'
  const lines =
    format === 'prf'
      ? ['# ViPER4Android FX', 'profile_name=' + name]
      : ['<?xml version="1.0" encoding="utf-8" standalone="yes" ?>', '<map>']
  for (const [key, value] of values) {
    if (format === 'prf') lines.push(key + '=' + typeof value + '=' + value)
    else if (typeof value === 'boolean') lines.push('<boolean name="' + key + '" value="' + value + '" />')
    else lines.push('<string name="' + key + '">' + value + '</string>')
  }
  if (format === 'xml') lines.push('</map>')
  return { filename, text: lines.join('\n') + '\n' }
}
