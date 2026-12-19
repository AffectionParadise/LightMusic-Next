import { dynamicModels, viperDefaults, viperModes } from '../../../shared/viper'
import { v4aGains as gains } from '../../../shared/v4aExport'
import { validCurve } from '../../../shared/effects'

// ViPER4Android FX 4.x–5.x, Utils.loadProfileV1 and ViPER4Android.saveProfile.
// Read one route at a time. Never follow a path or apply arbitrary preferences.
export const profileLimit = 64 * 1024
function invalid(): never {
  throw new Error('Invalid ViPER4Android profile')
}

function fields(source: string) {
  const values = new Map<string, string>()
  function add(name: string, value: string | null) {
    const key = name.replace(/^viper4android\.(?:headphonefx\.|(?=speakerfx\.))/, '')
    if (key === name) return
    if (values.has(key) || value === null || values.size >= 256) invalid()
    values.set(key, value.trim())
  }
  if (!source || source.length > profileLimit || /[\0\uFFFD]/.test(source)) invalid()
  if (source.startsWith('<')) {
    if (/<!|<\?(?!xml\s)/i.test(source)) invalid()
    const doc = new DOMParser().parseFromString(source, 'application/xml')
    const root = doc.documentElement
    if (root?.tagName !== 'map' || doc.getElementsByTagName('parsererror').length) invalid()
    for (let i = 0; i < root.childNodes.length; i++) {
      const node = root.childNodes[i] as Element
      if (node.nodeType !== 1) continue
      if (node.getElementsByTagName('*').length) invalid()
      const name = node.getAttribute('name') || ''
      if (node.tagName === 'string') add(name, node.textContent)
      else if (['boolean', 'int', 'float'].includes(node.tagName)) add(name, node.getAttribute('value'))
    }
  } else {
    for (const line of source.split(/\r?\n/)) {
      const key = line.trim()
      if (!key || key.startsWith('#') || /^profile_name\s*=/i.test(key)) continue
      const match = /^([^=]+)=(?:boolean|string)=(.*)$/i.exec(key)
      if (!match) invalid()
      add(match[1].trim(), match[2])
    }
  }
  return values
}

function decimal(value: string) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) invalid()
  const n = Number(value)
  return Number.isFinite(n) ? n : invalid()
}
const db = (percent: number) => Math.round(200 * Math.log10(percent / 100)) / 10

export function readV4aProfile(text: string) {
  const data = fields(text.trim())
  const seen = new Set<string>()
  function read(key: string, fallback: string) {
    if (data.has(key)) seen.add(key)
    return data.get(key) ?? fallback
  }
  function flag(key: string, fallback = false) {
    const value = read(key, String(fallback)).toLowerCase()
    if (value !== 'true' && value !== 'false') invalid()
    return value === 'true'
  }
  function number(key: string, fallback: number, min: number, max: number) {
    const value = decimal(read(key, String(fallback)))
    return value >= min && value <= max ? value : invalid()
  }
  function choice<T>(key: string, fallback: number, items: T[]) {
    return items[number(key, fallback, 0, items.length - 1)] ?? invalid()
  }
  const list = (key: string, fallback: string) =>
    read(key, fallback)
      .replace(/;$/, '')
      .split(';')
      .map((s) => decimal(s.trim()))

  const speaker =
    data.has('speakerfx.enable') || (!data.has('enable') && data.has('speakerfx.spkopt.enable'))
  const p = { ...viperDefaults, viperBass: 0, viperClarity: 0, viperTrim: 0 }
  p.viperEnabled = flag(speaker ? 'speakerfx.enable' : 'enable', true)
  if (flag('fireq.enable')) {
    const key = data.has('fireq.custom') ? 'fireq.custom' : 'fireq'
    const bands = list(key, '0;0;0;0;0;0;0;0;0;0')
    if (!validCurve('viperBands', bands)) invalid()
    p.viperEq = true
    p.viperBands = bands
  }
  if (flag('reverb.enable')) {
    p.viperVerb = true
    p.viperArea = Math.round(number('reverb.roomsize', 0, 0, 100) / 10)
    p.viperRoomWidth = Math.round(number('reverb.roomwidth', 0, 0, 100) / 10)
    p.viperDamping = number('reverb.damp', 0, 0, 100)
    p.viperReverbWet = number('reverb.wet', 0, 0, 100)
    p.viperDry = number('reverb.dry', 50, 0, 100)
  }
  if (flag('playbackgain.enable')) {
    const ratio = number('playbackgain.ratio', 50, 50, 300)
    p.viperAgc = ({ 50: 25, 100: 50, 300: 100 } as Record<number, number>)[ratio] ?? invalid()
    // Translate the panel's output ratio to a local RMS target, with a
    // conservative 10x cap even for the old 3000 ("infinite") setting.
    p.viperMaxGain = Math.min(10, number('playbackgain.maxscaler', 400, 100, 3000) / 100)
    p.viperTarget = db(number('playbackgain.volume', 80, 30, 100)) - 16
  }
  p.viperTrim = Math.min(6, db(number('outvol', 100, 1, 200)))
  p.viperCeiling = db(number(speaker ? 'speakerfx.limiter' : 'limiter', 100, 30, 100))
  if (speaker) p.viperSpeaker = flag('speakerfx.spkopt.enable')
  else {
    p.viperBalance = number('channelpan', 0, -100, 100)
    if (flag('vse.enable')) p.viperExciter = Math.round(number('vse.value', 0.1, 0, 1) * 100)
    if (flag('tube.enable')) p.viperTube = 50
    if (flag('cure.enable')) p.viperCrossfeed = choice('cure.crossfeed', 0, [30, 60, 100])
    if (flag('vhs.enable')) p.viperRoom = choice('vhs.qual', 0, viperModes.viperRoom.slice(1))
    if (flag('diffsurr.enable')) {
      p.viperDelay = number('diffsurr.delay', 500, 100, 3000) / 100
      p.viperSurround = 50
    }
    if (flag('colorfulmusic.enable')) {
      const pair = list('colorfulmusic.coeffs', '120;200')
      const width = pair[0] - 100
      if (pair.length !== 2 || width < 20 || width > 100 || pair[1] !== 50 + width * 7.5) invalid()
      p.viperField = width
      p.viperCenter = Math.min(6, db(number('colorfulmusic.midimage', 150, 100, 200)))
    }
    if (flag('dynamicsystem.enable')) {
      const model = list('dynamicsystem.coeffs', '100;5600;40;80;50;50')
      p.viperMonitor = dynamicModels.find((m) => m.values.join() === model.join())?.id ?? invalid()
      p.viperDynamic = number('dynamicsystem.bass', 0, 0, 100)
    }
    if (flag('fidelity.bass.enable')) {
      p.viperBassMode = choice('fidelity.bass.mode', 0, viperModes.viperBassMode.slice(0, 3))
      p.viperBassHz = number('fidelity.bass.freq', 40, 30, 200)
      p.viperBass = gains[number('fidelity.bass.gain', 50, 0, 600) / 50] ?? invalid()
    }
    if (flag('fidelity.clarity.enable')) {
      p.viperClarityMode = choice('fidelity.clarity.mode', 0, viperModes.viperClarityMode.slice(0, 3))
      p.viperClarity = gains[number('fidelity.clarity.gain', 50, 0, 450) / 50] ?? invalid()
    }
  }
  if (!seen.size) invalid()
  const ir = flag('convolver.enable')
  if (ir) p.viperIrCross = number('convolver.crosschannel', 0, 0, 80)
  return { settings: p, speaker, ir, ddc: flag('viperddc.enable'), count: seen.size }
}
