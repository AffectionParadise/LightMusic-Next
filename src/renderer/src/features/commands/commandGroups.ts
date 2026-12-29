import type { IconName } from '../../ui/Controls'

// 扩展命令的注册器只描述界面动作，不把页面或主进程实现带入命令组。
export type CommandAdder = (
  id: string,
  icon: IconName,
  zh: string,
  english: string,
  run: () => void,
  disabled?: string,
  detail?: string,
  aliases?: string,
  editing?: boolean
) => void

export type CommandText = (zh: string, english: string) => string
