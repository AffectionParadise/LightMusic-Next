import type { Shared } from '../../lib/appContract'
import { type Prefs, defaults } from '../../../../shared/model'
import { settingHelp } from '../settings/settingHelp'
import { Segments, Icon } from '../../ui/Controls'
import { SettingExplanation } from '../settings/SettingExplanation'
import { type ReactNode, useRef } from 'react'
import { iconHint } from '../../ui/Tooltip'
import { Layer } from '../../ui/Popups'

export function DesktopChoices({
  en,
  p,
  set,
  explain
}: Pick<Shared, 'en' | 'set'> & { p: Prefs; explain?: boolean }) {
  const cn = (a: string, b: string) => (en ? b : a)
  const choices = (
    key: 'deskMode' | 'deskAlign' | 'deskBackground',
    title: string,
    values: string[],
    items: string[]
  ) => {
    const control = (
      <div className="desk-choice" data-tip={explain ? undefined : settingHelp(key, en)}>
        <span>{title}</span>
        <Segments
          label={title}
          items={items}
          value={values.indexOf(p[key])}
          change={(i) => set({ [key]: values[i] })}
        />
      </div>
    )
    return explain ? (
      <SettingExplanation pref={key} title={title} en={en}>
        {control}
      </SettingExplanation>
    ) : (
      control
    )
  }
  return (
    <>
      {choices(
        'deskMode',
        cn('布局', 'Layout'),
        ['single', 'dual', 'next'],
        en ? ['Single', 'Bilingual', 'Next'] : ['单行', '双语', '跟唱']
      )}
      {choices(
        'deskAlign',
        cn('对齐', 'Align'),
        ['left', 'center', 'right'],
        en ? ['Left', 'Center', 'Right'] : ['靠左', '居中', '靠右']
      )}
      {choices(
        'deskBackground',
        cn('背景', 'Backdrop'),
        ['clear', 'soft', 'contrast'],
        en ? ['Clear', 'Soft', 'Contrast'] : ['透明', '柔和', '高对比']
      )}
    </>
  )
}

export function DesktopToolbar({
  expanded,
  expand,
  p,
  en,
  set,
  send,
  children
}: Pick<Shared, 'set' | 'send' | 'en'> & {
  p: Prefs
  children: ReactNode
  expanded: boolean
  expand: (open: boolean) => void
}) {
  const more = useRef<HTMLButtonElement>(null)
  const cn = (a: string, b: string) => (en ? b : a)
  return (
    <div
      className="desk-tools"
      role="toolbar"
      aria-label={cn('桌面歌词工具栏', 'Desktop lyrics')}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && expanded) {
          e.preventDefault()
          e.stopPropagation()
          expand(false)
          more.current?.focus()
        }
      }}
    >
      <div className="desk-bar">
        <div className="desk-font">
          <button
            className="btn"
            {...iconHint(cn('缩小字号', 'Smaller text'))}
            disabled={p.deskSize <= 16}
            onClick={() => set({ deskSize: Math.max(16, p.deskSize - 2) })}
          >
            <Icon name="deskSmaller" />
          </button>
          <button
            className="btn desk-reset-size"
            aria-label={cn('恢复默认字号', 'Reset text size') + ' · ' + p.deskSize}
            data-tip={cn('恢复默认字号', 'Reset text size')}
            onClick={() => set({ deskSize: defaults.deskSize })}
          >
            <span>{p.deskSize}</span>
          </button>
          <button
            className="btn"
            {...iconHint(cn('放大字号', 'Larger text'))}
            disabled={p.deskSize >= 70}
            onClick={() => set({ deskSize: Math.min(70, p.deskSize + 2) })}
          >
            <Icon name="deskLarger" />
          </button>
        </div>
        <div className="desk-playback">{children}</div>
        <div className="desk-actions">
          <button
            className="btn"
            aria-label={p.deskTop ? cn('取消置顶', 'Unpin') : cn('置顶', 'Keep on top')}
            data-tip={p.deskTop ? cn('取消置顶', 'Unpin') : cn('置顶', 'Keep on top')}
            aria-description={settingHelp('deskTop', en)}
            aria-pressed={p.deskTop}
            onClick={() => set({ deskTop: !p.deskTop })}
          >
            <Icon name={p.deskTop ? 'unpinWindow' : 'pinWindow'} />
          </button>
          <button
            className="btn"
            ref={more}
            aria-expanded={expanded}
            {...iconHint(cn('显示选项', 'Display options'))}
            onClick={() => expand(!expanded)}
          >
            <Icon name="deskOptions" />
          </button>
          <button
            className="btn"
            aria-label={cn('锁定', 'Lock')}
            data-tip={cn('锁定', 'Lock')}
            aria-description={settingHelp('lock', en)}
            onClick={() => set({ lock: true })}
          >
            <Icon name="lock" />
          </button>
          <button className="btn" {...iconHint(cn('关闭', 'Close'))} onClick={() => send({ type: 'desktop' })}>
            <Icon name="close" />
          </button>
        </div>
      </div>
      <Layer>
        {expanded && (
          <div className="desk-choices">
            <DesktopChoices en={en} p={p} set={set} />
            <button type="button" className="pill" onClick={() => { expand(false); send({ type: 'musicAccounts' }) }}>
              <Icon name="users" size={16} />
              {cn('在主窗口管理音源账号', 'Manage music accounts in main window')}
            </button>
          </div>
        )}
      </Layer>
    </div>
  )
}
