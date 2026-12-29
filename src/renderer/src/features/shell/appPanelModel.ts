export type AppPanelSelection = {
  tool: string
  toolId: string
  scoreInstrument: number
}

const trackTools = new Set(['sheets', 'mv', 'comments'])

// 曲谱面板的编号只在来源为酷狗且格式为一到四时生效，其余片段保持原样传递。
export function parseAppPanel(panel: string): AppPanelSelection {
  const [tool, ...idParts] = panel.split(':')
  const scoreInstrument =
    tool === 'sheets' && idParts.length === 2 && /^[1-4]$/.test(idParts[0]) && idParts[1].startsWith('KG-')
      ? Number(idParts[0])
      : 0
  return {
    tool,
    scoreInstrument,
    toolId: scoreInstrument ? idParts[1] : idParts.join(':')
  }
}

export function isTrackTool(tool: string) {
  return trackTools.has(tool)
}

// 设置面板使用稳定的缓存键，避免切换同一分组时反复卸载表单。
export function optionsPanelKey(panel: string) {
  return panel.startsWith('settings:') ? panel : panel === 'theme' ? 'theme' : 'options'
}
