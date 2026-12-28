type Values = Record<string, unknown>

type Presets = Record<string, Values>
const cocteau = 'visualizer:cocteau-dreams:lyric'

function activePreset(scope: string, current: Values, presets: Presets) {
  if (scope !== cocteau) return
  const key = typeof current.preset === 'string' ? current.preset : 'normal'
  return Object.hasOwn(presets, key) ? presets[key] : undefined
}

// 只覆盖面板读数，预设间切换时保留用户原有的自定义配方。
export function visibleStageParameters(scope: string, current: Values = {}, presets: Presets = {}) {
  const override = activePreset(scope, current, presets)
  return override ? { ...current, ...override } : current
}

// 仅处理用户直接编辑的单个控件。批量写入、恢复预设和重置保留原来的上级选择。
export function editStageParameter(scope: string, patch: Values, current: Values = {}, presets: Presets = {}) {
  if (Object.keys(patch).length !== 1) return patch

  // 科克托之梦在渲染前会用预设覆盖滑动条。编辑单项时从正在显示的配方开始，
  // 同时保留封面、统计等不受预设控制的独立选项。
  const preset = activePreset(scope, current, presets)
  if (preset && Object.hasOwn(preset, Object.keys(patch)[0])) return { ...preset, ...patch, preset: 'custom' }

  if (!scope.startsWith('visualizer:lizi-')) return patch
  if (scope === 'visualizer:lizi-imessage-504:delivered' || scope === 'visualizer:lizi-669-sent-ios26:stage') {
    if (patch.shot !== undefined) return { ...patch, mode: 'hold' }
    if (patch.every !== undefined) return { ...patch, mode: 'auto' }
  }
  if (scope === 'visualizer:lizi-681-kinetic-type:stage' && patch.primaryColor !== undefined)
    return { ...patch, accentMode: 'custom' }
  if (patch.accentColor !== undefined) return { ...patch, followTheme: false }
  return patch
}
