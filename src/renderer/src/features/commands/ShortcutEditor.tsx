import { Reveal } from '../../ui/Disclosure'
import { memo, useEffect, useMemo, useState } from 'react'
import { Globe } from 'lucide-react'
import { chord, shortcuts } from '../../../../shared/keys'
import {
  commandForKey,
  commandGroups,
  commandKey,
  defaultPaletteKey,
  displayChord,
  globalAllowed,
  groups,
  legacyBinding,
  validCommandKey,
  type CommandGroup
} from '../../../../shared/commandKeys'
import type { Shared } from '../../lib/appContract'
import { Icon, Segments, type IconName } from '../../ui/Controls'
import { askUser } from '../../ui/DecisionDialog'
import { ClearField } from '../../ui/Inputs'
import { helpTip } from '../settings/settingHelp'
import { loadPhonetics, matchCommands } from './commandQuery'
import { playerCommands, type Action } from './playerCommands'
import './shortcuts.css'
import { EmptyState } from '../../ui/EmptyState'

export const groupIcons = {
  panel: 'commandPanel',
  playback: 'commandPlayback',
  queue: 'commandQueue',
  track: 'commandTrack',
  library: 'commandLibrary',
  lyrics: 'commandCaptions',
  sound: 'commandSound',
  window: 'commandWindow',
  tools: 'commandTools',
  settings: 'commandSettings'
} as const satisfies Record<CommandGroup, IconName>

export const groupNames: Record<CommandGroup, [string, string]> = {
  panel: ['命令面板', 'Command palette'],
  playback: ['播放控制', 'Playback'],
  queue: ['播放队列', 'Queue'],
  track: ['当前曲目', 'Track'],
  library: ['曲库与搜索', 'Library & search'],
  lyrics: ['歌词与字幕', 'Lyrics & captions'],
  sound: ['音效与输出', 'Sound & output'],
  window: ['界面与窗口', 'Window'],
  tools: ['文件与工具', 'Files & tools'],
  settings: ['设置页面', 'Settings pages']
}

const scopes = ['all', 'assigned', 'global']
const noop = () => {}
export const Shortcuts = memo(
  function Shortcuts({ s, en, set, send }: Omit<Shared, 'open'>) {
    const [, reindex] = useState(false)
    useEffect(() => {
      let mounted = true
      void loadPhonetics()
        .then(() => {
          if (mounted) reindex(true)
        })
        .catch(() => {})
      return () => {
        mounted = false
      }
    }, [])
    const [filter, search] = useState('')
    const [scope, switchScope] = useState('all')
    const [feedback, notify] = useState<{ id: string; text: string }>()
    const p = s.prefs,
      mac = s.windowing?.platform === 'darwin'
    const tr = (zh: string, english: string) => (en ? english : zh)
    const actions = useMemo(() => {
      const items = playerCommands(
        {
          s,
          en,
          set,
          send,
          open: noop,
          visit: noop,
          playPage: noop,
          time: s.time,
          total: s.duration,
          liked: false
        },
        { id: undefined, text: '' },
        noop
      )
      const palette: Action = {
        id: 'palette',
        zh: '打开命令面板',
        en: 'Open command palette',
        aliases: '快捷命令 mlmb',
        icon: 'commandPalette',
        run: noop
      }
      // 对应动作关闭时标签保持稳定。
      const names: Record<string, [string, string]> = {
        toggle: ['播放或暂停', 'Play or pause'],
        like: ['收藏或取消收藏', 'Toggle favorite'],
        mute: ['静音或取消静音', 'Toggle mute'],
        desktop: ['桌面歌词', 'Desktop lyrics'],
        island: ['音乐岛', 'Music Island'],
        volume: ['设置音量', 'Set volume'],
        speed: ['设置播放速度', 'Set speed'],
        maximize: ['最大化或还原窗口', 'Maximize or restore']
      }
      return [palette, ...items].map((item) =>
        names[item.id] ? { ...item, zh: names[item.id][0], en: names[item.id][1] } : item
      )
    }, [s, en])
    const label = (item: Action) => (en ? item.en : item.zh)
    const names = new Map(actions.map((item) => [item.id, label(item)]))
    const matched = new Map(
      matchCommands(
        actions.map((a) => ({ ...a, aliases: (a.aliases ?? '') + ' ' + commandKey(p, a.id, mac) })),
        filter
      ).map((item) => [item.id, item])
    )
    const keyOf = (id: string) => commandKey(p, id, mac)
    const failed = (id: string) => s.shortcutFailures?.includes(id)
    const byGroup = groups
      .map((group) => ({
        group,
        items: commandGroups[group].split(' ').flatMap((id) => {
          const item = matched.get(id)
          if (
            !item ||
            (scope === 'assigned' && !keyOf(id)) ||
            (scope === 'global' && !p.commandKeys[id]?.global)
          )
            return []
          return [item]
        })
      }))
      .filter((block) => block.items.length)
    function bind(id: string, key: string, global = false, reset = false) {
      const conflict = commandForKey(p, key, mac)
      if (conflict && conflict !== id) {
        notify({
          id,
          text: tr('已绑定给「' + names.get(conflict) + '」', 'Already assigned to ' + names.get(conflict))
        })
        return
      }
      if (key && (!validCommandKey(key) || (id === 'palette' && key === (mac ? 'Meta+D' : 'Ctrl+D')))) {
        notify({ id, text: tr('系统或应用保留的按键，请换一个组合', 'Unavailable or reserved shortcut') })
        return
      }
      const commandKeys = { ...p.commandKeys }
      const legacy = legacyBinding(id)
      if (reset || (legacy && !global)) delete commandKeys[id]
      else commandKeys[id] = global ? { key, global: true } : { key }
      set(legacy ? { commandKeys, [legacy]: key } : { commandKeys })
      notify(undefined)
    }
    return (
      <div className="shortcut-editor" data-pref="commandKeys">
        <p>
          {tr(
            '点击按键框后按下新组合，退格键解除绑定。勾选「全局」后，窗口在后台时也能使用该组合。',
            'Focus a field and press a combination. Backspace clears it. Global keys also work when LightMusic is in the background.'
          )}
        </p>
        {s.windowing?.platform === 'linux' && (
          <p>
            {tr(
              'Wayland 需要桌面支持全局快捷键。请在系统提示时允许绑定，切到其他应用后试按。若没有响应，请检查系统快捷键设置与门户版本，或使用 X11 会话。',
              'Wayland needs desktop support for global shortcuts. Approve any system prompt, then test in another app. If nothing happens, check system shortcuts and the desktop portal version or use an X11 session.'
            )}
          </p>
        )}
        <div className="shortcut-filters">
          <ClearField
            searchIcon="commandFind"
            value={filter}
            change={search}
            clearLabel={tr('清空搜索', 'Clear search')}
            placeholder={tr('搜索命令或按键', 'Find command or key')}
            aria-label={tr('搜索命令或按键', 'Find command or key')}
          />
          <Segments
            className="shortcut-scopes"
            label={tr('显示范围', 'Show')}
            keys={scopes}
            items={[tr('全部', 'All'), tr('已绑定', 'Assigned'), tr('全局', 'Global')]}
            value={scopes.indexOf(scope)}
            change={(i) => switchScope(scopes[i])}
          />
        </div>
        {!byGroup.length && (
          <EmptyState
            compact
            title={tr('没有符合条件的命令', 'No matching commands')}
            description={tr('换一个关键词或清除筛选。', 'Try another keyword or clear the filter.')}
          />
        )}
        {byGroup.map(({ group, items }) => (
          <section key={group}>
            <h4>
              <Icon name={groupIcons[group]} size={16} />
              {tr(...groupNames[group])} <small>{items.length}</small>
            </h4>
            {items.map((item) => {
              const id = item.id,
                key = keyOf(id),
                legacy = legacyBinding(id),
                global = !!p.commandKeys[id]?.global
              const base = legacy ? shortcuts[legacy] : id === 'palette' ? defaultPaletteKey(mac) : ''
              const error =
                feedback?.id === id
                  ? feedback.text
                  : failed(id)
                    ? tr('系统注册失败，当前仅能在应用内使用', 'OS registration failed. In-app only.')
                    : undefined
              const title = label(item)
              return (
                <div key={id} className="shortcut-entry" data-pref={legacy} data-binding={id}>
                  <label className="shortcut-field">
                    <Icon name={item.icon} size={17} />
                    <span>{title}</span>
                    <input
                      readOnly
                      className="hotkey"
                      aria-label={title}
                      aria-invalid={!!error}
                      value={displayChord(key)}
                      placeholder={tr('未绑定', 'Not set')}
                      onKeyUp={e=>{
                        // 使用系统键后 Windows 可能仅发送松开事件。
                        if (e.code==='Space' && chord(e)==='Alt+Space' && !e.nativeEvent.isComposing &&
                            !e.currentTarget.hasAttribute('data-space-down')) {
                          e.preventDefault()
                          e.stopPropagation()
                          bind(id,'Alt+Space',false)
                        }
                        e.currentTarget.removeAttribute('data-space-down')
                      }}
                      onBlur={e=>e.currentTarget.removeAttribute('data-space-down')}
                      onKeyDown={(e) => {
                        if (e.key === 'Tab' || e.key === 'Escape') return
                        e.preventDefault()
                        e.stopPropagation()
                        if (
                          e.repeat ||
                          e.nativeEvent.isComposing ||
                          e.keyCode === 229 ||
                          e.key === 'Dead' ||
                          e.getModifierState('AltGraph') ||
                          ['Shift', 'Meta', 'Alt', 'Control'].includes(e.key)
                        )
                          return
                        if (['Backspace', 'Delete'].includes(e.key)) {
                          bind(id, '')
                          return
                        }
                        const value = chord(e)
                        if (value==='Alt+Space') {
                          e.currentTarget.setAttribute('data-space-down','')
                          if (e.repeat) return
                        }
                        if (!value) {
                          notify({
                            id,
                            text: tr(
                              '请使用字母、数字、方向键或功能键',
                              'Use a letter, number, arrow or function key'
                            )
                          })
                          return
                        }
                        bind(id, value, global && globalAllowed(value))
                      }}
                    />
                  </label>
                  <label
                    className="shortcut-global"
                    data-tip={tr(
                      '使用 Ctrl、Alt 或系统修饰键，避开复制、粘贴、撤销等常用编辑按键',
                      'Use Ctrl, Alt or Meta. Common editing shortcuts are reserved.'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={global}
                      disabled={!globalAllowed(key)}
                      aria-label={title + tr(' · 全局', ' · Global')}
                      onChange={() => bind(id, key, !global)}
                    />
                    <Globe size={14} aria-hidden />
                    {tr('全局', 'Global')}
                  </label>
                  <button
                    type="button"
                    className="btn"
                    disabled={key === base && !global}
                    aria-label={(base ? tr('恢复默认 · ', 'Reset · ') : tr('解除绑定 · ', 'Clear · ')) + title}
                    data-tip={base ? displayChord(base) : tr('解除绑定', 'Clear')}
                    onClick={() => bind(id, base, false, true)}
                  >
                    {base ? <Icon name="resetKey" size={15} /> : <Icon name="unbindKey" size={15} />}
                  </button>
                  <Reveal>{error && <div role="alert">{error}</div>}</Reveal>
                  <Reveal>
                    {global && !error && p.shortcutsOn && (
                      <small className="shortcut-receipt">
                        {s.shortcutReceived?.includes(id)
                          ? tr('本次启动已收到系统按键', 'System hotkey received this session')
                          : tr(
                              '等待首次按键 · 请切换到其他应用后试按',
                              'Waiting for first key · Try from another app'
                            )}
                      </small>
                    )}
                  </Reveal>
                </div>
              )
            })}
          </section>
        ))}
        <button
          type="button"
          className="pill"
          {...helpTip('resetShortcuts', en)}
          onClick={async () => {
            const result = await askUser({
              kind: 'settings',
              title: tr('恢复默认快捷键？', 'Reset shortcuts?'),
              description: tr(
                '所有自定义组合和全局快捷键将清除，恢复播放器默认按键。',
                'Restore default player keys and clear all custom and global bindings.'
              ),
              confirm: tr('恢复默认', 'Reset shortcuts')
            })
            if (result === 'confirm') {
              set({ ...shortcuts, commandKeys: {} })
              notify(undefined)
            }
          }}
        >
          <Icon name="resetKeys" size={16} />
          {tr('恢复默认快捷键', 'Reset shortcuts')}
        </button>
      </div>
    )
  },
  (a, b) => a.s === b.s && a.en === b.en
)
