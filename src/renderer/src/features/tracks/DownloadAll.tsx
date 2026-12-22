import { directoryKind } from '../../../../shared/directoryDownload'
import { entityKey, type Entity } from '../../../../shared/model'
import type { DirectoryRequest } from '../../../../shared/downloadCenter'
import type { Send } from '../../App'
import { Icon } from '../../ui/Controls'
import { Choice, MenuButton, Submenu } from '../../ui/Popups'

type Props = { en: boolean; send: Send; toolbar?: boolean } & (
  { item: Entity } | { name: string; getIds: () => string[]; enabled?: boolean }
)

export function DownloadAll(props: Props) {
  const { send, en } = props
  const label = en ? 'Download all' : '下载全部'
  if ('item' in props && !directoryKind(props.item)) return null
  if ('enabled' in props && props.enabled === false)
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
    if ('item' in props) send({ type, destination, key: entityKey(props.item) })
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
