import { entityKey, type Entity, type List } from '../../../../shared/model'
import { firstParty, isSelectableSource } from '../../../../shared/sources'
import { sourceName } from '../../../../shared/catalogue'
import { validPlaylistId } from '../../../../shared/playlist'
import type { Shared } from '../../lib/appContract'
import { Choice, MenuButton } from '../../ui/Popups'
import { Icon } from '../../ui/Controls'

type Props = Pick<Shared,'en'|'s'|'send'>
export function LinkedPlaylistActions({s,en,send,list}:Props & {list?:List}) {
  if (!list?.origin) return null
  const key=list.id
  const busy=!!s.playlistSync, cancel=s.playlistSync?.list===key
  return <>
    <Choice disabled={busy && !cancel} icon={cancel?'playlistCancel':'playlistRefresh'}
      hint={cancel?undefined:(en?'Keep current tracks and append new songs only.':'只追加新歌曲，保留现有条目。')}
      click={()=>send({type:'playlistSync',action:cancel?'cancel':'refresh',key})}>
      {cancel?(en?'Cancel playlist refresh':'取消刷新歌单'):(en?'Refresh from source':'从原歌单刷新')}
    </Choice>
    <Choice icon="playlistDetach" disabled={busy} click={()=>send({type:'playlistSync',action:'detach',key})}>
      {en?'Unlink source':'解除来源关联'}
    </Choice>
  </>
}

// 仅打开菜单时读取当前曲库，不随播放时钟刷新。
function Targets({s,en,send,item}:Props & {item:Entity}) {
  const source=item.source || 'NC'
  const key=entityKey(item)
  if (s.playlistSync) return <Choice icon="playlistCancel" click={()=>send({
    type:'playlistSync',action:'cancel',key:s.playlistSync!.key
  })}>{en?'Cancel playlist read':'取消读取歌单'}</Choice>
  const destinations = new Set([source])
  const links=new Map<string,List>()
  for (const list of s.lists) {
    if (list.origin?.id===item.id && list.origin.source===source) {
      destinations.add(list.origin.target)
      links.set(list.origin.target,list)
    }
    for (const id of list.ids) {
      const track=s.tracks[id]
      if (!track || track.video || track.missing || track.restricted) continue
      if (!track.source) destinations.add('local')
      else if (firstParty.includes(track.source) && isSelectableSource(track.source)) destinations.add(track.source)
    }
  }
  return <>{[...destinations].map(target=>{
    const list=links.get(target)
    const label=target==='local'?(en?'Local files':'本地文件'):sourceName(target)
    return list?<Choice key={target} icon="playlistRefresh" hint={list.title}
      click={()=>send({type:'playlistSync',action:'refresh',key:list.id})}>
      {en?'Refresh copy':'刷新转存歌单'} · {label}
    </Choice>:<Choice key={target} icon="playlistLink" hint={target===source?
      (en?'Create a linked local playlist without downloading audio.':'新建本地歌单并保留来源，不下载音频。'):
      (en?'Use only unique matching recordings already in the library.':'仅使用已在曲库中且能唯一匹配的版本。')}
      click={()=>send({type:'playlistSync',action:'copy',key,target})}>
      {target===source?(en?'Keep original source':'按原音源转存'):(en?'Match in library':'匹配曲库已有歌曲')} · {label}
    </Choice>
  })}</>
}

export function PlaylistSourceButton(props:Props & {item:Entity}) {
  const {s,en,item}=props
  if(item.kind!=='playlist'||!validPlaylistId(item.source || 'NC',item.id))return null
  const busy=s.playlistSync
  return <MenuButton title={busy?(en?'Reading playlist…':'正在读取歌单…'):(en?'Copy or refresh playlist':'转存或刷新歌单')}
    disabled={!!busy && busy.key!==entityKey(item)} content={<Targets {...props}/>}>
    <Icon name={busy?'playlistCancel':'playlistLink'} size={16}/>
  </MenuButton>
}
