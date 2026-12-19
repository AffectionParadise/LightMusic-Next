import { useMemo, type Ref } from 'react'
import { bleed, displacement } from './barLens'

// Alpha from local sRGB luma. The clipped result is a blend weight.
// RGB is either a constant veil or a scaled copy of the sampled light.
function response(gain: number, bias: number, reflect = 0, white = 0) {
  return `${reflect} 0 0 0 ${white}
          0 ${reflect} 0 0 ${white}
          0 0 ${reflect} 0 ${white}
          ${0.2126 * gain} ${0.7152 * gain} ${0.0722 * gain} 0 ${bias}`
}

const liftShadows = response(-0.76, 0.57, 0, 1)
const softenHighlights = response(0.68, -0.132)
const illumination = response(1.37, -0.12)
const glint = response(0.8, -0.012, 0.6, 0.45)
const shade = response(0.35, 0.14, 0.32)
const channels = { in: 'SourceGraphic', in2: 'rim', xChannelSelector: 'R', yChannelSelector: 'G' } as const
const bounds = { x: 0, y: 0, width: '100%', height: '100%', colorInterpolationFilters: 'sRGB' } as const

// The shadow extends 9px past the controls. Align its cutout with the
// overscanned glass and use the actual moving contour for both layers.
const offset = 9 - bleed

// Render the two small displacement maps once. The animated surfaces
// scale independently of the hit targets, even at fractional display scales.
const controlScale = 16

function controlMap(width: number, height: number) {
  const canvas = document.createElement('canvas')
  const density = 3
  canvas.width = width * density
  canvas.height = height * density
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const image = ctx.createImageData(canvas.width, canvas.height)
  const radius = height / 2
  const halfFlat = (width - height) / 2
  const k = 255 / controlScale
  for (let y = 0; y < canvas.height; y++) {
    const v = (y + 0.5) / density - radius
    for (let x = 0; x < canvas.width; x++) {
      const u = (x + 0.5) / density - width / 2
      const cap = Math.max(0, Math.abs(u) - halfFlat)
      const edge = Math.min(1, Math.hypot(cap, v) / radius) ** 3
      const i = (y * canvas.width + x) * 4
      if (halfFlat) {
        // Magnify the rail, tapering the effect into the end caps.
        image.data[i] = 127.5 - (u * 0.19 + Math.sign(u) * cap * 0.36 * edge) * k
        image.data[i + 1] = 127.5 - v * (0.51 - 0.55 * edge) * k
      } else {
        // A shallow crown with a steep, inward-turning circular bevel.
        const bend = (0.12 + 0.21 * edge ** 2) * k
        image.data[i] = 127.5 - u * bend
        image.data[i + 1] = 127.5 - v * bend
      }
      image.data[i + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

function ControlFilter({ id, width, height }: { id: string; width: number; height: number }) {
  const href = useMemo(() => controlMap(width, height), [width, height])
  if (!href) return null
  return (
    <filter id={id} {...bounds}>
      <feImage href={href} width={width} height={height} preserveAspectRatio="none" result="lens" />
      <feGaussianBlur in="SourceGraphic" stdDeviation="0.68" edgeMode="duplicate" result="soft" />
      <feDisplacementMap
        in="soft"
        in2="lens"
        scale={controlScale}
        xChannelSelector="R"
        yChannelSelector="G"
      />
    </filter>
  )
}

export function GlassFilters({
  map,
  lightTheme,
  interactive
}: {
  map: Ref<SVGFEImageElement>
  lightTheme: boolean
  interactive: boolean
}) {
  return (
    <>
      <filter id="bar-rim" {...bounds}>
        <feImage ref={map} preserveAspectRatio="none" result="rim" />
        <feGaussianBlur in="SourceGraphic" stdDeviation="12" edgeMode="duplicate" result="frost" />

        {/* Keep the displacement texture independent of the backdrop. Mix two
            depths using broad pools of light so small glyphs don't shimmer. */}
        <feDisplacementMap {...channels} scale={displacement * 1.1} result="far" />
        <feDisplacementMap {...channels} scale={displacement * 0.76} result="near" />
        <feColorMatrix in="frost" values={illumination} result="energy" />
        <feComposite in="far" in2="energy" operator="in" result="lit" />
        <feComposite in="lit" in2="near" operator="over" result="bent" />

        {/* The blue channel encodes proximity to the rim. Preserve sharp
            details there, but limit contrast under labels and controls. */}
        <feColorMatrix in="rim" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1.1 0 0" result="edge" />
        <feComposite in="bent" in2="edge" operator="in" result="reflection" />
        <feComposite in="reflection" in2="frost" operator="over" result="body" />
        <feColorMatrix in="frost" values={lightTheme ? liftShadows : softenHighlights} result="tint" />
        <feComposite in="tint" in2="body" operator="over" result="plate" />

        {/* Catch the color of the refracted light on the outer few pixels. */}
        <feColorMatrix in="rim" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 4 0 -3" result="lip" />
        <feColorMatrix in="bent" values={glint} result="shine" />
        <feComposite in="shine" in2="lip" operator="in" result="sparkle" />
        <feComposite in="sparkle" in2="plate" operator="over" />
      </filter>

      {interactive && (
        <>
          <ControlFilter id="bar-thumb" width={36} height={22} />
          <ControlFilter id="bar-button" width={48} height={48} />
        </>
      )}
      <filter id="bar-depth" {...bounds}>
        <feGaussianBlur in="SourceGraphic" stdDeviation="10" edgeMode="duplicate" result="ambient" />
        <feColorMatrix in="ambient" values={shade} result="shadow" />
        <feComposite in="shadow" in2="SourceGraphic" operator="over" />
      </filter>
      <filter id="bar-penumbra" x="-10%" y="-30%" width="120%" height="160%">
        <feGaussianBlur stdDeviation="3.5" />
      </filter>
      <mask id="bar-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="110%" height="135%">
        <use
          href="#bar-outline"
          fill="white"
          stroke="white"
          strokeWidth="2"
          transform={`translate(${offset} ${offset + 2})`}
          filter="url(#bar-penumbra)"
        />
        <use href="#bar-outline" fill="black" transform={`translate(${offset} ${offset})`} />
      </mask>
    </>
  )
}
