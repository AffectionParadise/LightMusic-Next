import { Reveal } from '../../ui/Disclosure'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Scan } from 'lucide-react'
import { miniLimits } from '../../../../core/mini'
import type { Theme } from '../../../../core/theme'
import type { Send } from '../../lib/appContract'
import { currentLine } from '../../../../core/lyrics'
import { active, type Prefs, type State } from '../../../../shared/model'
import { Icon, PlaybackToggleIcon, SegmentSetting } from '../../ui/Controls'
import { Slider } from '../../ui/Inputs'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import fallback from '../../../../../resources/icon/brand/cover.svg'

export type Controls = {
  s: State
  send: Send
  en: boolean
  time: number
  theme: Theme
  set: (patch: Partial<Prefs>) => void
  check: (key: keyof Prefs, label: string, disabled?: boolean) => ReactNode
}

export function IslandSettings({ s, send, set, en }: Pick<Controls, 's' | 'send' | 'set' | 'en'>) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.islandPosition
  const change = (action: import('../../../../shared/island').IslandSetting) =>
    send({ type: 'islandPosition', action })
  const [confirm, ask] = useState(false)
  const remember = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (confirm) cancel.current?.focus()
  }, [confirm])
  const finish = (clear = false) => {
    ask(false)
    if (clear) change('forget')
    remember.current?.focus()
  }
  return (
    <>
      <SettingRow title={cn('记住位置', 'Remember position')} pref="islandRemember" en={en}>
        <input
          type="checkbox"
          ref={remember}
          checked={p?.remember !== false}
          onChange={(e) => (e.target.checked ? change('remember') : ask(true))}
        />
      </SettingRow>
      {confirm && (
        <div
          className="row wrap"
          role="group"
          aria-labelledby="island-forget"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              finish()
            }
          }}
        >
          <p id="island-forget" className="pref-note">
            {cn(
              '关闭后会清除已保存的位置，本次窗口保持原位。',
              'Clear saved positions? Open windows will stay in place until closed.'
            )}
          </p>
          <button className="pill" onClick={() => finish(true)}>
            {cn('关闭并清除', 'Turn off and clear')}
          </button>
          <button className="pill" ref={cancel} onClick={() => finish()}>
            {cn('取消', 'Cancel')}
          </button>
        </div>
      )}
      <SettingRow title={cn('锁定位置', 'Lock position')} pref="islandLock" en={en}>
        <input
          type="checkbox"
          disabled={!p?.remember && !s.island}
          checked={!!p?.locked}
          onChange={(e) => change(e.target.checked ? 'lock' : 'unlock')}
        />
      </SettingRow>
      <SettingRow title={cn('任务栏仅显示歌词', 'Lyrics only in taskbar')} pref="islandLyricOnly" en={en}>
        <input
          type="checkbox"
          checked={s.prefs.islandLyricOnly}
          onChange={(e) => set({ islandLyricOnly: e.target.checked })}
        />
      </SettingRow>
      <p className="pref-note">
        {cn(
          '仅在音乐岛贴靠任务栏时生效。开启后可设置歌词对齐、字号和背景显示，保留歌词点击展开和拖动操作，展开后的音乐卡片不受影响。',
          'Applies only when Music Island is docked to the taskbar. You can set lyric alignment, size and background visibility. The lyric strip can still expand and be dragged, and the expanded card is unchanged.'
        )}
      </p>
      <Reveal className="island-lyric-options">
        {s.prefs.islandLyricOnly && (
          <>
            <SettingExplanation
              pref="islandLyricAlign"
              title={cn('歌词文字对齐', 'Lyric text alignment')}
              en={en}
            >
              <SegmentSetting
                title={cn('歌词文字对齐', 'Lyric text alignment')}
                value={s.prefs.islandLyricAlign}
                options={[
                  ['left', cn('左对齐', 'Left')],
                  ['center', cn('居中', 'Center')],
                  ['right', cn('右对齐', 'Right')]
                ]}
                change={(value) => set({ islandLyricAlign: value as Prefs['islandLyricAlign'] })}
              />
            </SettingExplanation>
            <SettingRow
              title={cn('显示歌词背景', 'Show lyric background')}
              pref="islandLyricBackground"
              en={en}
            >
              <input
                type="checkbox"
                checked={s.prefs.islandLyricBackground !== false}
                onChange={(e) => set({ islandLyricBackground: e.target.checked })}
              />
            </SettingRow>
            <SettingExplanation
              pref="islandLyricSize"
              title={cn('歌词文字字号', 'Lyric text size')}
              en={en}
            >
              <Slider
                label={cn('歌词文字字号', 'Lyric text size')}
                min={miniLimits.islandLyricSize[0]}
                max={miniLimits.islandLyricSize[1]}
                value={s.prefs.islandLyricSize}
                step={1}
                unit=" px"
                change={(value) => set({ islandLyricSize: Math.round(value) })}
              />
            </SettingExplanation>
          </>
        )}
      </Reveal>
      <div className="row wrap">
        <button className="pill" onClick={() => change('find')}>
          <Icon name="findIsland" />
          {cn('找回音乐岛', 'Move to this display')}
        </button>
        <button className="pill" onClick={() => change('reset')}>
          {cn('重置位置', 'Reset position')}
        </button>
        {p?.undo && (
          <button className="pill" onClick={() => change('undo')}>
            {cn('撤销定位', 'Undo positioning')}
          </button>
        )}
        {p?.back && (
          <button className="pill" onClick={() => change('return')}>
            {cn('返回原屏', 'Return to display')}
          </button>
        )}
        {p?.found && (
          <>
            <button className="pill" onClick={() => change('keep')}>
              {cn('保留此位置', 'Keep position')}
            </button>
            <button className="pill" onClick={() => change('revert')}>
              {cn('还原', 'Restore')}
            </button>
          </>
        )}
        {p?.failed && (
          <button className="pill" onClick={() => change('retry')}>
            {cn('位置保存失败，重试', 'Position not saved. Retry')}
          </button>
        )}
      </div>
    </>
  )
}

export function IslandStripPreview({ s, en, time }: Pick<Controls, 's' | 'en' | 'time'>) {
  const p = s.prefs
  const track = active(s)
  const index = track && s.lines.length ? (s.lines[0]?.time < 0 ? 0 : currentLine(s.lines, time + p.offset)) : -1
  const lyric = index >= 0 ? s.lines[index]?.text.trim() : ''
  const cn = (zh: string, english: string) => (en ? english : zh)
  const displayLyric = lyric || (p.islandLyricOnly ? '' : cn('暂无同步歌词', 'No synced lyrics'))
  return (
    <div className="island-setting-preview" aria-hidden="true">
      <div className="island-setting-preview-heading">
        <Scan size={14} />
        {cn('任务栏音乐岛预览', 'Taskbar Music Island preview')}
        <span>348 × 40 px</span>
      </div>
      <div
        className={
          'island-setting-strip' +
          (p.islandLyricOnly ? ' only' : '') +
          (p.islandLyricOnly && p.islandLyricBackground === false ? ' no-background' : '')
        }
        data-align={p.islandLyricOnly ? p.islandLyricAlign : undefined}
        data-lyric-size={p.islandLyricOnly ? p.islandLyricSize : undefined}
      >
        <div className="island-setting-art">
          <img src={track?.cover || fallback} alt="" />
        </div>
        <span
          className="island-setting-lyric"
          dir="auto"
          style={{ fontSize: p.islandLyricOnly ? p.islandLyricSize : undefined }}
        >
          {displayLyric}
        </span>
        <div className="island-setting-controls">
          <Icon name="previousSolid" />
          <PlaybackToggleIcon playing={s.playing} />
          <Icon name="nextSolid" />
        </div>
      </div>
    </div>
  )
}
