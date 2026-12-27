import type { MenuItemConstructorOptions } from 'electron'

export function nativeWayland(platform: string, ozone: string, env: NodeJS.ProcessEnv) {
  return platform === 'linux' && (ozone === 'wayland' ||
    (ozone !== 'x11' && (env.XDG_SESSION_TYPE === 'wayland' || !!env.WAYLAND_DISPLAY)))
}

export function shortcutPortal(enabled: string, disabled: string) {
  const feature = 'GlobalShortcutsPortal'
  const has = (value: string) => value.split(',').some(entry => entry.trim().split(/[<:]/)[0] === feature)
  if (has(enabled) || has(disabled)) return
  return [enabled,feature].filter(Boolean).join(',')
}

export type DockState = {
  name: string
  playing: boolean
  mode: number
  available: boolean
  en: boolean
}
export function dockItems(state:DockState, play:(action:'previous'|'next'|'toggle'|'main')=>void,
  mode:(value:number)=>void): MenuItemConstructorOptions[] {
  const t = (zh:string,en:string)=>state.en ? en : zh
  const names = state.en ? ['Stop after track','Repeat track','In order','Repeat all','Shuffle'] :
    ['单曲结束','单曲循环','顺序播放','列表循环','随机播放']
  const action = (label:string,key:'toggle'|'next'|'previous')=>({
    label,enabled:state.available,click:()=>play(key)
  })
  return [
    {label:state.name.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,128) || 'LightMusic',click:()=>play('main')},
    {type:'separator'},
    action(t('上一首','Previous'),'previous'),
    action(state.playing?t('暂停','Pause'):t('播放','Play'),'toggle'),
    action(t('下一首','Next'),'next'),
    {label:t('播放模式','Play mode'),submenu:names.map((label,i)=>({
      type:'radio' as const,label,checked:state.mode===100+i,click:()=>mode(100+i)
    }))}
  ]
}
