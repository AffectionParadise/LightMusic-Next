import { light, motions, textures, type Picture, type Scene } from '../shared/appearance'

type Data = Record<string, unknown>
const object = (raw: unknown): raw is Data => !!raw && typeof raw === 'object' && !Array.isArray(raw)
function limit(value: unknown, fallback: number, low: number, high: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(low, Math.min(high, Math.trunc(value)))
    : fallback
}

// Java BackgroundSettings uses signed brightness and RGB integers. Never
// follow an image path from a backup. The user can pick a new local image.
function scene(raw: Data): Picture {
  const texture = textures.find((key) => (key === 'soft' ? 'SOFT_LIGHT' : key.toUpperCase()) === raw.style)
  const motion = motions.find(
    (key) => (key === 'still' ? 'OFF' : key === 'tide' ? 'BREATHE' : key.toUpperCase()) === raw.motion
  )
  const color = Number.isSafeInteger(raw.color) ? Number(raw.color) & 0xffffff : 0x304766
  return {
    ...light,
    source: raw.source === 'THEME' ? 'theme' : raw.source === 'COLOR' ? 'solid' : 'cover',
    motion: motion ?? 'tide',
    texture: texture ?? 'fluid',
    color: '#' + color.toString(16).padStart(6, '0'),
    adaptive: raw.adaptive !== false,
    blur: limit(raw.blur, 45, 0, 100),
    brightness: limit(raw.brightness, 0, -100, 100) + 100,
    contrast: limit(raw.contrast, 0, -100, 100),
    saturation: limit(raw.saturation, 105, 0, 200),
    temperature: limit(raw.temperature, 0, -100, 100),
    vignette: limit(raw.vignette, 15, 0, 100),
    shade: limit(raw.overlay, 0, 0, 95),
    grain: limit(raw.grain, 2, 0, 20),
    zoom: limit(raw.zoom, 105, 100, 150),
    speed: limit(raw.speed, 100, 10, 200),
    strength: limit(raw.strength, 65, 0, 100),
    fade: limit(raw.fade, 800, 0, 2000),
    fps: limit(raw.fps, 24, 10, 60)
  }
}

export function javaBackground(raw: Data) {
  const scenes: Partial<Record<Scene, Picture>> = {}
  const designs: { name: string; value: Picture }[] = []
  const profiles = raw.backgroundProfiles
  if (object(profiles)) {
    const global = object(profiles.GLOBAL) ? scene(profiles.GLOBAL) : undefined
    const main = object(profiles.MAIN) ? scene(profiles.MAIN) : undefined
    if (main || global) scenes.home = main ?? global
    // Electron uses home for inheritance. If Java overrides MAIN alone,
    // other Java scenes inherit GLOBAL, not the main-window override.
    for (const [key, id] of [
      ['player', 'PLAYBACK'],
      ['visual', 'FOLIA'],
      ['dialog', 'DIALOG'],
      ['mini', 'MINI']
    ] as const) {
      const value = profiles[id]
      if (object(value)) scenes[key] = scene(value)
      else if (main && global) scenes[key] = { ...global }
    }
    if (object(profiles.presets)) {
      for (const key in profiles.presets) {
        if (!Object.hasOwn(profiles.presets, key)) continue
        const name = key.trim().slice(0, 40)
        const value = profiles.presets[key]
        if (name && object(value) && !designs.some((p) => p.name === name))
          designs.push({ name, value: scene(value) })
        if (designs.length >= 48) break
      }
    }
  } else if ('backgroundEffect' in raw || 'fluidOn' in raw) {
    const style = ['ORIGINAL', 'ORIGINAL', 'SOLID', 'LINEAR', 'FBM'][limit(raw.backgroundEffect, 1, 0, 4)]
    scenes.home = scene({
      source: raw.backgroundEffect === 0 ? 'THEME' : 'ALBUM',
      style: raw.fluidOn === false ? style : 'FLUID',
      motion: raw.grooveOn === true ? 'ROTATE' : 'OFF',
      blur: raw.gsOn === false ? 0 : [10, 20, 40, 60, 80, 100][limit(raw.gsFactorIndex, 3, 0, 5)],
      overlay: raw.darkerOn === false ? 0 : 20 + 5 * limit(raw.darkerFactorIndex, 1, 0, 5),
      saturation: raw.vibrantOn === false ? 100 : 120,
      zoom: 100,
      grain: 0,
      vignette: 0
    })
  }
  return { scenes, designs }
}
