import { useId, useLayoutEffect, useRef, useState } from 'react'
import { LxBatchManager } from './LxBatchManager'
import type { LxFilter } from './lxLibrary'
import type { State } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { ListViewport } from '../../ui/ListViewport'
import { Layer, useDialogFocus } from '../../ui/Popups'
import { iconHint } from '../../ui/Tooltip'
import { LxSourceSettings } from './LxSourceSettings'
import './sources.css'
import './sourceConfig.css'
import './lxBatch.css'

type Props = { s: State; en: boolean }

export function SourceConfigEntry({ s, en }: Props) {
  const [visible, show] = useState(false)
  const hint = useId()
  return (
    <>
      <div className="source-config-card">
        <button type="button" className="source-config-entry" aria-haspopup="dialog"
          aria-label={en ? 'Open source configuration' : '打开音源配置'} aria-describedby={hint}
          aria-expanded={visible} onClick={() => show(true)}>
          <Icon name="sourceConfig" size={22} />
          <strong dir="auto">{s.lxSource?.enabled ? s.lxSource.name : en ? 'Built-in resolver' : '内置解析'}</strong>
          <span>{en ? 'Configure' : '配置'}</span>
          <Icon name="open" size={16} />
        </button>
        <small id={hint}>{en ? 'Import, verify and manage sources' : '导入、校验与管理音源'}</small>
      </div>
      <Layer portal>
        {visible && <SourceConfigDialog s={s} en={en} close={() => show(false)} />}
      </Layer>
    </>
  )
}

export function SourceConfigDialog({ s, en, close }: Props & { close: () => void }) {
  const [batch, manage] = useState<LxFilter>()
  const previous = useRef(false)
  const dialog = useDialogFocus<HTMLElement>('sourceConfig', '.source-config-entry, header .main-menu-trigger')
  useLayoutEffect(() => {
    if (previous.current === !!batch) return
    previous.current = !!batch
    const target = dialog.current?.querySelector<HTMLElement>(batch ? '.lx-batch-body' : '.lx-batch-entry:not(:disabled)')
      ?? dialog.current?.querySelector<HTMLElement>('.source-login-title .btn')
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest' })
  }, [batch, dialog])
  return (
    <div className="backdrop" onClick={event => {
      event.stopPropagation()
      if (event.target === event.currentTarget) close()
    }} onKeyDown={event => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing ||
          document.querySelector('.popup-menu,dialog:modal')) return
      event.stopPropagation()
      event.preventDefault()
      if (batch) manage(undefined)
      else close()
    }}>
      <section className="dialog source-config-dialog" data-batch={!!batch} ref={dialog} tabIndex={-1}
        role="dialog" aria-modal="true" aria-labelledby="source-config-title">
        <div className="source-login-title">
          {batch && <button type="button" className="btn lx-batch-back"
            {...iconHint(en ? 'Back to source configuration' : '返回音源配置')} onClick={() => manage(undefined)}>
            <Icon name="back" />
          </button>}
          <h2 id="source-config-title">{batch
            ? en ? 'Manage sources' : '批量管理音源'
            : en ? 'Source configuration' : '音源配置'}</h2>
          <span className="list-return-slot" aria-hidden />
          <button type="button" className="btn" {...iconHint(en ? 'Close' : '关闭')} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <ListViewport en={en} returnDock="toolbar" className="body" hidden={!!batch} enabled={!batch}>
          <LxSourceSettings sources={s.lxSources} source={s.lxSource} en={en} manage={manage} />
        </ListViewport>
        {batch && <LxBatchManager sources={s.lxSources ?? []} en={en} initial={batch} />}
      </section>
    </div>
  )
}
