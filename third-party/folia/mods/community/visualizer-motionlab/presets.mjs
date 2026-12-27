// 24 套预设的等价映射：名字沿用旧的「动字 · XX」，参数换算成 Yura 真名；新增水墨补齐 ink 主题。
// 操作台里的「方案」组直接读这份；点一套 = 一次性写入主题/底纹/部件/特效/处理/机位/切句/拍速。
export const PRESETS = [
  {
    id: 'noir', zh: '黑白杂志', theme: 'noir', backdrop: 'halftone-fade',
    decor: ['corners', 'timecode', 'ruler', 'index'], fx: ['flash', 'duotone'],
    treat: ['halftone', 'hard-shadow'], camera: 'dutch', transition: 'shutter', bpm: 110, seed: 1,
  },
  {
    id: 'sumi', zh: '纯墨', theme: 'sumi', backdrop: 'noise',
    decor: ['rules', 'big-punct'], fx: ['bloom'],
    treat: ['ink-bleed'], camera: 'float', transition: 'drip', bpm: 86, seed: 2,
  },
  {
    id: 'washi', zh: '和纸', theme: 'washi', backdrop: 'papercut',
    decor: ['index', 'rules', 'big-punct'], fx: ['bloom', 'light-sweep'],
    treat: ['ink-bleed', 'underline'], camera: 'float', transition: 'bloom', bpm: 92, seed: 3,
  },
  {
    id: 'crimson', zh: '赤', theme: 'crimson', backdrop: 'split-diag',
    decor: ['corners', 'index', 'beat'], fx: ['flash', 'chroma'],
    treat: ['hard-shadow', 'extrude'], camera: 'beat-zoom', transition: 'slash', bpm: 118, seed: 4,
  },
  {
    id: 'broadcast', zh: '播控', theme: 'broadcast', backdrop: 'color-bars',
    decor: ['timecode', 'coords', 'progress', 'barcode'], fx: ['scan-bar', 'strobe'],
    treat: ['marker', 'boxed'], camera: 'whip', transition: 'blinds', bpm: 132, seed: 5,
  },
  {
    id: 'synthwave', zh: '合成波', theme: 'synthwave', backdrop: 'retro-grid',
    decor: ['grid', 'beat', 'ticker'], fx: ['anamorphic', 'rgb-split', 'bloom'],
    treat: ['neon', 'gold'], camera: 'orbit', transition: 'light-leak', bpm: 138, seed: 6,
  },
  {
    id: 'abyss', zh: '深渊', theme: 'abyss', backdrop: 'ripples',
    decor: ['depth', 'waterline', 'spectrum'], fx: ['defocus', 'ripple'],
    treat: ['soft-shadow', 'glow'], camera: 'underwater', transition: 'flood', bpm: 100, seed: 7,
  },
  {
    id: 'gilded', zh: '镀金', theme: 'gilded', backdrop: 'god-rays',
    decor: ['lensflare', 'band'], fx: ['light-rays', 'bloom'],
    treat: ['gold', 'chrome'], camera: 'dolly-in', transition: 'godray', bpm: 108, seed: 8,
  },
  {
    id: 'comic', zh: '漫画', theme: 'comic', backdrop: 'speed-lines',
    decor: ['big-punct', 'slashes'], fx: ['shake', 'zoom-punch'],
    treat: ['outline', 'sticker'], camera: 'whip', transition: 'blinds', bpm: 124, seed: 9,
  },
  {
    id: 'nightrec', zh: '夜录', theme: 'nightrec', backdrop: 'vhs',
    decor: ['timecode', 'static', 'scratches'], fx: ['tracking-noise', 'vhs-roll'],
    treat: ['glitch-split'], camera: 'handheld', transition: 'shutter', bpm: 96, seed: 10,
  },
  {
    id: 'blueprint', zh: '蓝图', theme: 'blueprint', backdrop: 'topo',
    decor: ['coords', 'ruler', 'type-scale'], fx: ['edge-detect'],
    treat: ['outline', 'wide-tracking'], camera: 'dolly-in', transition: 'push', bpm: 104, seed: 11,
  },
  {
    id: 'sakura', zh: '樱', theme: 'sakura', backdrop: 'bokeh',
    decor: ['index', 'big-punct'], fx: ['sparkle', 'bloom'],
    treat: ['soft-shadow', 'glow'], camera: 'float', transition: 'bloom', bpm: 84, seed: 12,
  },
  {
    id: 'aurora', zh: '极光', theme: 'aurora', backdrop: 'stars',
    decor: ['lensflare', 'depth'], fx: ['light-rays', 'anamorphic'],
    treat: ['glow'], camera: 'ascend', transition: 'godray', bpm: 112, seed: 13,
  },
  {
    id: 'hazard', zh: '警戒', theme: 'hazard', backdrop: 'big-stripes',
    decor: ['corners', 'barcode'], fx: ['strobe', 'shake'],
    treat: ['redact', 'boxed'], camera: 'whip', transition: 'slash', bpm: 130, seed: 14,
  },
  {
    id: 'bubblegum', zh: '泡泡糖', theme: 'bubblegum', backdrop: 'polka',
    decor: ['shapes', 'dots'], fx: ['sparkle', 'zoom-punch'],
    treat: ['bubble', 'sticker', 'rainbow'], camera: 'beat-zoom', transition: 'bloom', bpm: 126, seed: 15,
  },
  {
    id: 'chroma', zh: '色度', theme: 'chroma', backdrop: 'duotone-sweep',
    decor: ['grid'], fx: ['rgb-split', 'radial-chroma'],
    treat: ['split-color', 'chrome'], camera: 'dutch', transition: 'prism', bpm: 128, seed: 16,
  },
  {
    id: 'ocean', zh: '海面', theme: 'ocean', backdrop: 'clouds',
    decor: ['waterline', 'spectrum'], fx: ['ripple', 'defocus'],
    treat: ['waterline', 'glow'], camera: 'tide', transition: 'flood', bpm: 96, seed: 17,
  },
  {
    id: 'lagoon', zh: '潟湖', theme: 'lagoon', backdrop: 'sunset',
    decor: ['depth'], fx: ['ripple', 'bloom'],
    treat: ['gradient-v', 'glow'], camera: 'surface-break', transition: 'ripple', bpm: 98, seed: 18,
  },
  {
    id: 'cathedral', zh: '教堂', theme: 'cathedral', backdrop: 'frame',
    decor: ['sigil', 'dust-beam', 'rules'], fx: ['light-rays', 'dust-scratches'],
    treat: ['stencil', 'glow'], camera: 'crane', transition: 'iris', bpm: 88, seed: 19,
  },
  {
    id: 'rain', zh: '雨夜', theme: 'rain', backdrop: 'rain-window',
    decor: ['timecode', 'waterline'], fx: ['defocus', 'tracking-noise'],
    treat: ['soft-shadow', 'underline'], camera: 'float', transition: 'rain', bpm: 90, seed: 20,
  },
  {
    id: 'mapping', zh: '投影', theme: 'mapping', backdrop: 'triangles',
    decor: ['crosshair', 'coords', 'leaders'], fx: ['perspective-tilt', 'light-sweep'],
    treat: ['outline'], camera: 'truck', transition: 'prism', bpm: 106, seed: 21,
  },
  {
    id: 'ruins', zh: '废土', theme: 'ruins', backdrop: 'torn-paper',
    decor: ['scratches', 'cracks', 'dust-beam'], fx: ['dust-scratches', 'posterize'],
    treat: ['eroded', 'stencil'], camera: 'handheld', transition: 'black', bpm: 94, seed: 22,
  },
  {
    id: 'curse', zh: '咒', theme: 'curse', backdrop: 'moire',
    decor: ['sigil', 'eye', 'glyph-lines'], fx: ['negative-ring', 'crt-off'],
    treat: ['eroded', 'redact'], camera: 'vertigo', transition: 'iris', bpm: 82, seed: 23,
  },
  {
    id: 'inkwash', zh: '水墨', theme: 'ink', backdrop: 'noise',
    decor: ['rules', 'big-punct', 'index'], fx: ['bloom', 'light-sweep'],
    treat: ['ink-bleed', 'underline'], camera: 'float', transition: 'drip', bpm: 84, seed: 24,
  },
];
