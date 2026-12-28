import { useState } from 'react'
import type { State } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { ListViewport } from '../../ui/ListViewport'
import { Layer, useDialogFocus } from '../../ui/Popups'
import { iconHint } from '../../ui/Tooltip'
import { LxSourceSettings } from './LxSourceSettings'
import './sources.css'
import './sourceConfig.css'

type Props = { s: State; en: boolean }

export function SourceConfigEntry({ s, en }: Props) {
  const [visible, show] = useState(false)
  return (
    <>
      <button type="button" className="source-config-entry" aria-haspopup="dialog"
        aria-label={en ? 'Open source configuration' : '打开音源配置'}
        aria-expanded={visible} onClick={() => show(true)}>
        <Icon name="sourceConfig" size={22} />
        <span>
          <strong dir="auto">{s.lxSource?.enabled ? s.lxSource.name : en ? 'Built-in resolver' : '内置解析'}</strong>
          <small>{en ? 'Import, verify and manage sources' : '导入、校验与管理音源'}</small>
        </span>
        <span>{en ? 'Configure' : '配置'}</span>
        <Icon name="open" size={16} />
      </button>
      <Layer portal>
        {visible && <SourceConfigDialog s={s} en={en} close={() => show(false)} />}
      </Layer>
    </>
  )
}

export function SourceConfigDialog({ s, en, close }: Props & { close: () => void }) {
  const dialog = useDialogFocus<HTMLElement>('sourceConfig', '.source-config-entry, header .main-menu-trigger')
  return (
    <div className="backdrop" onClick={event => {
      event.stopPropagation()
      if (event.target === event.currentTarget) close()
    }} onKeyDown={event => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing ||
          document.querySelector('.popup-menu,dialog:modal')) return
      event.stopPropagation()
      event.preventDefault()
      close()
    }}>
      <section className="dialog source-config-dialog" ref={dialog} tabIndex={-1}
        role="dialog" aria-modal="true" aria-labelledby="source-config-title">
        <div className="source-login-title">
          <h2 id="source-config-title">{en ? 'Source configuration' : '音源配置'}</h2>
          <button type="button" className="btn" {...iconHint(en ? 'Close' : '关闭')} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <ListViewport en={en} className="body">
          <LxSourceSettings sources={s.lxSources} source={s.lxSource} en={en} />
        </ListViewport>
      </section>
    </div>
  )
}
