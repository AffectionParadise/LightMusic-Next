// LightMusic's own tuning parameters. No driver or external preset format is required.
// Numeric controls from the Android 4.x–5.x control panel (res/values/arrays.xml).
// https://github.com/vipersaudio/viper4android_fx/tree/master/android_4.x-5.x
// Only control data is shared. DSP, interpolation and device tuning are local.
export const dynamicModels = [
  { id: 'model1', zh: '参考头戴 II', en: 'Reference II', values: [140, 6200, 40, 60, 10, 80] },
  { id: 'model2', zh: '高端头戴 II', en: 'Premium II', values: [180, 5800, 55, 80, 10, 70] },
  { id: 'model3', zh: '标准头戴 II', en: 'Standard II', values: [300, 5600, 60, 105, 10, 50] },
  { id: 'model4', zh: '基础头戴 II', en: 'Entry II', values: [600, 5400, 60, 105, 10, 20] },
  { id: 'model5', zh: '标准耳塞 II', en: 'Buds II', values: [100, 5600, 40, 80, 50, 50] },
  { id: 'model6', zh: '参考头戴 I', en: 'Reference I', values: [1200, 6200, 40, 80, 0, 20] },
  { id: 'model7', zh: '高端头戴 I', en: 'Premium I', values: [1000, 6200, 40, 80, 0, 10] },
  { id: 'model8', zh: '标准头戴 I', en: 'Standard I', values: [800, 6200, 40, 80, 10, 0] },
  { id: 'model9', zh: '标准耳塞 I', en: 'Buds I', values: [400, 6200, 40, 80, 10, 0] },
  { id: 'model10', zh: 'Apple 耳塞', en: 'Apple', values: [1200, 6200, 50, 90, 15, 10] },
  { id: 'model11', zh: 'Monster 耳塞', en: 'Monster', values: [1000, 6200, 50, 90, 30, 10] },
  { id: 'model12', zh: 'Moto 耳塞', en: 'Moto', values: [1100, 6200, 60, 100, 20, 0] },
  { id: 'model13', zh: 'Philips 耳塞', en: 'Philips', values: [1200, 6200, 50, 100, 10, 50] },
  { id: 'model14', zh: 'SHP2000', en: 'SHP2000', values: [1200, 6200, 60, 100, 0, 30] },
  { id: 'model15', zh: 'SHP9000', en: 'SHP9000', values: [1200, 6200, 40, 80, 0, 30] },
  { id: 'model16', zh: '通用 I', en: 'Generic I', values: [1000, 6200, 60, 100, 0, 0] },
  { id: 'model17', zh: '通用 II', en: 'Generic II', values: [1000, 6200, 60, 120, 0, 0] },
  { id: 'model18', zh: '通用 III', en: 'Generic III', values: [1000, 6200, 80, 140, 0, 0] },
  { id: 'model19', zh: '通用 IV', en: 'Generic IV', values: [800, 6200, 80, 140, 0, 0] }
]

export const fireCurves = [
  { zh: '原声', en: 'Acoustic', values: [4.5, 4.5, 3.5, 1.2, 1, 0.5, 1.4, 1.75, 3.5, 2.5] },
  { zh: '增强低频', en: 'Bass lift', values: [10, 6.5, 4, 0, 0, 0, 0, 0, 0, 0] },
  { zh: '削弱低频', en: 'Bass cut', values: [-10.5, -6.5, -4, 0, 0, 0, 0, 0, 0, 0] },
  { zh: '古典', en: 'Classical', values: [4, 4, 3.25, 1, 0, 0, -1, -0.5, 2, 3.5] },
  { zh: '深沉', en: 'Deep', values: [4, 4, 0.5, 0, 0, 0, 0, 1.5, -4, -4.5] },
  { zh: '平坦', en: 'Flat', values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { zh: '节奏蓝调', en: 'R&B', values: [5.5, 5.5, 3.5, 0, 0, 0, 0, -1.75, 1.5, 2.5] },
  { zh: '摇滚', en: 'Rock', values: [4.5, 4.5, 2.75, 0, 0, 0, 0, -0.5, 2.75, 4] },
  { zh: '小音箱', en: 'Compact', values: [6.5, 6.5, 4, 0, 0, 0, 0, 0, -6.5, -4] },
  { zh: '增强高频', en: 'Treble lift', values: [0, 0, 0, 0, 0, 0, 0, 0, 4, 6.5] },
  { zh: '削弱高频', en: 'Treble cut', values: [0, 0, 0, 0, 0, 0, 0, 0, -6.5, -4] },
  { zh: '突出人声', en: 'Vocals', values: [-2.5, -2.5, 0, 0, 0, 0, 0.6, 3.5, 1.5, -2] }
]

export const roomAreas = [25, 36, 49, 64, 81, 100, 121, 203, 347, 652, 1200]
export const roomWidths = [5, 6, 7, 8, 9, 10, 11, 14, 19, 26, 36]

export const viperDefaults = {
  viperEq: false,
  viperBands: Array<number>(10).fill(0),
  viperBalance: 0,
  viperSpeaker: false,
  viperSpeakerLow: 140,
  viperSpeakerHigh: 6000,
  viperIrCross: 0,
  viperVerb: false,
  viperArea: 5,
  viperRoomWidth: 5,
  viperDamping: 32,
  viperReverbWet: 24,
  viperDry: 45,
  viperKnee: 6,
  viperKneeGain: 0,
  viperMakeup: 0,
  viperCrest: 0,
  viperAdapt: 0,
  viperAutoAttack: false,
  viperAutoRelease: false,
  viperAutoKnee: false,
  viperAutoGain: false,
  viperEnabled: false,
  viperReference: true,
  viperLatency: false,
  viperBassMode: 'natural',
  viperBassHz: 95,
  viperBass: 3,
  viperClarityMode: 'natural',
  viperClarity: 2,
  viperTube: 0,
  viperCrossfeed: 0,
  viperSurround: 0,
  viperDelay: 12,
  viperAnalog: 0,
  viperExciter: 0,
  viperField: 0,
  viperCenter: 0,
  viperMonoBass: 0,
  viperRoom: 'off',
  viperDynamic: 0,
  viperMonitor: 'buds',
  viperAgc: 0,
  viperMaxGain: 4,
  viperTarget: -18,
  viperFet: false,
  viperThreshold: -18,
  viperRatio: 4,
  viperAttack: 3,
  viperRelease: 120,
  viperCeiling: 0,
  viperImpulse: '',
  viperWet: 100,
  viperTrim: -3
}
export type ViperSettings = typeof viperDefaults
export const viperLimits = {
  viperBalance: [-100, 100],
  viperSpeakerLow: [100, 220],
  viperSpeakerHigh: [3000, 8000],
  viperIrCross: [0, 80],
  viperArea: [0, 10],
  viperRoomWidth: [0, 10],
  viperDamping: [0, 100],
  viperReverbWet: [0, 100],
  viperDry: [0, 100],
  viperKnee: [0, 24],
  viperKneeGain: [0, 100],
  viperMakeup: [-12, 12],
  viperCrest: [0, 24],
  viperAdapt: [0, 1000],
  viperBassHz: [30, 200],
  viperBass: [0, 17],
  viperClarity: [0, 14.8],
  viperTube: [0, 100],
  viperCrossfeed: [0, 100],
  viperSurround: [0, 100],
  viperDelay: [1, 30],
  viperAnalog: [0, 100],
  viperExciter: [0, 100],
  viperField: [0, 100],
  viperCenter: [-6, 6],
  viperMonoBass: [0, 100],
  viperDynamic: [0, 100],
  viperAgc: [0, 100],
  viperMaxGain: [1, 10],
  viperTarget: [-30, -10],
  viperThreshold: [-48, 0],
  viperRatio: [1, 20],
  viperAttack: [0.1, 30],
  viperRelease: [20, 800],
  viperCeiling: [-12, 0],
  viperWet: [0, 100],
  viperTrim: [-40, 6]
} satisfies Record<string, [number, number]>

// Keep legacy choices addressable so loading a previous preset never remaps its sound.
export const viperModes = {
  viperBassMode: ['natural', 'pure', 'subwoofer', 'punch', 'harmonic'],
  viperClarityMode: ['natural', 'ozone', 'xhifi', 'vocal', 'air'],
  viperRoom: ['off', 'near', 'studio', 'stage', 'hall', 'cinema'],
  viperMonitor: ['buds', 'phones', 'speaker', ...dynamicModels.map((m) => m.id)]
}

// Every quick choice describes the whole stage, independent of the previous choice.
function profile(zh: string, en: string, values: Partial<ViperSettings>) {
  return { zh, en, values: { ...viperDefaults, ...values, viperEnabled: true } }
}
export const viperProfiles = [
  profile('经典', 'Classic', {
    viperBassMode: 'pure',
    viperBassHz: 80,
    viperBass: 4.5,
    viperClarityMode: 'ozone',
    viperDynamic: 33,
    viperTube: 18,
    viperField: 22,
    viperCenter: 0.5,
    viperCeiling: -1,
    viperTrim: -5
  }),
  profile('均衡', 'Balanced', {}),
  profile('鼓点', 'Impact', {
    viperBassMode: 'punch',
    viperBassHz: 80,
    viperBass: 6,
    viperTube: 15,
    viperTrim: -5
  }),
  profile('人声', 'Vocals', {
    viperBass: 1,
    viperClarityMode: 'vocal',
    viperClarity: 3,
    viperTube: 25,
    viperCrossfeed: 18
  }),
  profile('开阔', 'Wide', {
    viperBass: 2,
    viperClarityMode: 'air',
    viperClarity: 3,
    viperSurround: 40,
    viperDelay: 9,
    viperTrim: -4
  }),
  profile('耳机', 'Headphones', {
    viperBassMode: 'harmonic',
    viperBass: 3,
    viperClarity: 1.5,
    viperCrossfeed: 50,
    viperTube: 12
  })
]
