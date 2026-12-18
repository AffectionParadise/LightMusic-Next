import { ExactValue } from '../renderer/src/ui/ExactValue'
import { machiApertureFromTrack, machiApertureToTrack } from '@/components/visualizer/machi/cameraControls'

// Keep Folia's own readout, including precision and signs. Its slider may store
// a fraction, a relative scale or an aperture index instead of the displayed number.
export function Numeric({ value, min, max, step = 1, change, format, display, ...props }) {
  if (display.startsWith('f/') && format) {
    return (
      <ExactValue
        {...props}
        display={display}
        min={machiApertureFromTrack(max)}
        max={machiApertureFromTrack(min)}
        step={0.1}
        value={machiApertureFromTrack(value)}
        change={(n) => change(machiApertureToTrack(n))}
      />
    )
  }
  const unit = display.match(/[%°×a-z]+$/i)?.[0] ?? ''
  const factor = unit === '%' && format?.(1).replace(/^\+/, '') === '100%' ? 100 : 1
  const offset = unit === 'x' && format?.(0) === '1.00x' ? 1 : 0
  const shown = (n) => Number((n * factor + offset).toFixed(8))
  return (
    <ExactValue
      {...props}
      display={display}
      unit={unit}
      min={shown(min)}
      max={shown(max)}
      step={Number((step * factor).toFixed(8))}
      value={shown(value)}
      change={(n) => change(Number(((n - offset) / factor).toFixed(8)))}
    />
  )
}
