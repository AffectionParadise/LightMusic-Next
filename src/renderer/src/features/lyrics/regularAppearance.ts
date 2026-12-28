import type { CSSProperties } from 'react'
import { unsungOpacity, type RegularAppearance } from '../../../../shared/regularAppearance'

// 预览和普通播放器共用这些单位。Folia 只读浮层与桌面窗口各自排版。
export function regularStyle(p: RegularAppearance, size: number) {
  return {
    '--size': size + 'px',
    '--lr-weight': p.weight,
    '--lr-tracking': p.tracking / 1000 + 'em',
    '--lr-leading': p.leading / 100,
    '--lr-spacing': p.spacing / 100,
    '--lr-secondary': p.secondary / 100 + 'em',
    '--lr-secondary-gap': p.secondaryGap / 100 + 'em',
    '--lr-column': p.column + '%',
    '--lr-anchor': p.anchor + '%',
    '--lr-fade-top': p.fadeTop + '%',
    '--lr-fade-bottom': p.fadeBottom + '%',
    '--lr-opacity': p.opacity / 100,
    '--lr-blur': p.blur / 100,
    '--lr-scale': p.scale / 100,
    '--lr-shift': p.shift / 1000 + 'em',
    '--lr-focus': p.focus + 'ms',
    '--lr-contrast': p.contrast + '%',
    '--lr-dark-rest': unsungOpacity(p, false) + '%',
    '--lr-light-rest': unsungOpacity(p, true) + '%',
    '--lr-next-dark': p.spacious ? 0.60 : 0.56,
    '--lr-feather': p.feather / 100 + 'em',
    '--lr-duet-spacing': p.duetSpacing / 100 + 'em'
  } as CSSProperties
}
