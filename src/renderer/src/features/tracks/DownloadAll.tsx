import { directoryKind } from '../../../../shared/directoryDownload'
import { entityKey, type Entity } from '../../../../shared/model'
import type { DirectoryRequest } from '../../../../shared/downloadCenter'
import type { Send } from '../../App'
import { Icon } from '../../ui/Controls'
import { Choice, MenuButton, Submenu } from '../../ui/Popups'

type Props = { en: boolean; send: Send; toolbar?: boolean } & (
  { item: Entity; loadedMix?: string[] } | { name: string; getIds: () => string[]; enabled?: boolean | (() => boolean) }
)

export function DownloadAll(props: Props) {
  const { send, en } = props
  const item = 'item' in props ? props.item : undefined
  const label =
    item?.source === 'BI' && item.kind === 'rank'
      ? en
        ? 'Download chart MVs'
        : '下载上榜 MV'
      : item?.source === 'ME' && item.kind === 'artist'
        ? en
          ? 'Download drama episodes'
          : '下载参演剧集'
        : item?.source === 'MG' && item.kind === 'radio'
          ? en
            ? 'Download current mix'
            : '下载本批电台歌曲'
          : en
            ? 'Download all'
            : '下载全部'
  if ('item' in props && !directoryKind(props.item)) return null
  // Only inspect list membership when the menu actually mounts.
  if ('enabled' in props && (typeof props.enabled === 'function' ? !props.enabled() : props.enabled === false))
    return (
      <Choice
        icon="download"
        disabled
        hint={en ? 'No online tracks in this list' : '当前列表没有可下载的在线曲目'}
        click={() => {}}
      >
        {label}
      </Choice>
    )
  function submit(destination: DirectoryRequest['destination']) {
    const type = 'downloadDirectory'
    if ('item' in props && props.loadedMix?.length)
      send({
        type,
        destination,
        ids: props.loadedMix,
        name: props.item.name.trim().slice(0, 160) || 'LightMusic'
      })
    else if ('item' in props) send({ type, destination, key: entityKey(props.item) })
    else {
      const ids = props.getIds()
      if (ids.length)
        send({ type, destination, ids, name: props.name.trim().slice(0, 160) || 'LightMusic' })
    }
  }
  const name = 'item' in props ? props.item.name : props.name
  const options = (
    <>
      <Choice
        icon="addFolder"
        click={() => submit('subfolder')}
        hint={(en ? 'Subfolder in Downloads · ' : '下载目录下的子文件夹 · ') + name}
      >
        {en ? 'Separate folder' : '保存到单独文件夹'}
      </Choice>
      <Choice
        icon="locateFile"
        click={() => submit('root')}
        hint={en ? 'Use the configured download folder directly' : '使用已设置的下载目录，不创建子文件夹'}
      >
        {en ? 'Directly in Downloads' : '仅放在下载目录'}
      </Choice>
    </>
  )
  if (props.toolbar)
    return (
      <MenuButton title={label} content={options}>
        <Icon name="download" />
      </MenuButton>
    )
  return (
    <Submenu label={label} icon="download">
      {options}
    </Submenu>
  )
}
