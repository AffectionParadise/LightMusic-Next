import { islandActions, type IslandAction } from '../../shared/island'
import type { IslandRole } from './islandWindow'

/**
 * 校验来自音乐岛渲染窗口的动作和参数。
 * 窗口消息属于不可信输入，角色、平台和数值范围必须在进入状态机前统一检查。
 */
export function acceptsIslandAction(
  role: IslandRole,
  action: unknown,
  time: unknown,
  platform: NodeJS.Platform = process.platform
): action is IslandAction {
  if (!islandActions.includes(action as IslandAction)) return false
  const current = action as IslandAction
  if (role === 'island-menu' && current !== 'ready') return false
  if (role === 'island' && ['focus', 'portrait', 'display', 'dock'].includes(current)) return false
  if (role === 'island-card' && current === 'expand') return false
  if ((current === 'source' || current === 'online') && (role !== 'island-card' || platform !== 'win32'))
    return false
  if (current === 'source')
    return Number.isSafeInteger(time) && (time as number) >= -1 && (time as number) <= 2147483647
  if (current === 'credit')
    return (
      role === 'island-card' && Number.isSafeInteger(time) && (time as number) >= 0 && (time as number) < 30
    )
  if (current === 'seek') return Number.isFinite(time)
  return time === undefined
}
