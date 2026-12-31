import type { Shared } from '../../lib/appContract'
import { useState, useRef, useEffect } from 'react'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import { Icon, SegmentSetting } from '../../ui/Controls'
import { HardDrive } from 'lucide-react'
import { Reveal } from '../../ui/Disclosure'
import { Spinner } from '../../ui/Inputs'
import { streamLimit } from '../../../../shared/storage'

export type Part = Pick<Shared, 's' | 'en' | 'set'>

function CacheFolder({ en }: { en: boolean }) {
  const [location, show] = useState<{
    active: string
    next: string
    custom: boolean
    unavailable: boolean
  }>()
  const [busy, wait] = useState(false)
  const choose = useRef<HTMLButtonElement>(null)
  const [message, notify] = useState('')
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  async function request(
    type: 'cacheLocation' | 'chooseCacheFolder' | 'defaultCacheFolder' | 'openCacheFolder' | 'copy'
  ) {
    wait(true)
    notify('')
    try {
      if (type === 'copy' && location) {
        await navigator.clipboard.writeText(location.active)
        notify(cn('已复制路径', 'Path copied'))
      } else if (type === 'openCacheFolder') {
        if (await window.light.send({ type }))
          notify(cn('无法打开当前目录', 'Cannot open the current folder'))
      } else if (type !== 'copy') {
        show(JSON.parse(await window.light.send({ type })))
      }
    } catch {
      notify(
        type === 'copy'
          ? cn('请选中路径后手动复制。', 'Select the path to copy it manually.')
          : cn('无法使用该目录，请检查读写权限。', 'Cannot access the folder. Check permissions.')
      )
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void request('cacheLocation')
  }, [])
  return (
    <>
      <SettingExplanation
        pref="cacheLocation"
        title={cn('缓存目录', 'Cache folder')}
        en={en}
        action={
          <div className="row storage-buttons">
            <button
              type="button"
              className="pill"
              ref={choose}
              aria-disabled={busy}
              onClick={() => { if (!busy) void request('chooseCacheFolder') }}
            >
              <Icon name="chooseCache" size={15} />
              {cn('选择目录', 'Choose')}
            </button>
            <Reveal mode="inline">
              {(location?.custom || location?.unavailable) && (
                <button
                  type="button"
                  className="pill"
                  disabled={busy}
                  onClick={() => {
                    choose.current?.focus({ preventScroll: true })
                    void request('defaultCacheFolder')
                  }}
                >
                  <Icon name="resetPath" size={15} />
                  {cn('恢复默认', 'Reset')}
                </button>
              )}
            </Reveal>
          </div>
        }
      />
      <Reveal>
        {location && (
          <div className="storage-path">
            <HardDrive aria-hidden size={17} />
            <div>
              <strong>{cn('当前目录', 'Active folder')}</strong>
              <span>{location.active}</span>
            </div>
            <div className="storage-buttons">
              <button type="button" className="pill" disabled={busy} onClick={() => void request('copy')}>
                <Icon name="copyPath" size={14} />
                {cn('复制', 'Copy')}
              </button>
              <button
                type="button"
                className="pill"
                disabled={busy}
                onClick={() => void request('openCacheFolder')}
              >
                <Icon name="cacheFolder" size={14} />
                {cn('打开', 'Open')}
              </button>
            </div>
          </div>
        )}
      </Reveal>
      <div className="storage-notice" aria-live="polite">
        <Reveal>
          {location && location.next !== location.active && (
            <p>
              {cn('重启后使用', 'After restart')} · {location.next}
            </p>
          )}
        </Reveal>
        <Reveal>
          {location?.unavailable && (
            <p>{cn('所选目录不可用，已使用默认目录。', 'Selected folder unavailable. Using default.')}</p>
          )}
        </Reveal>
        <Reveal>{message && <p>{message}</p>}</Reveal>
      </div>
      <p>
        {cn(
          '切换目录需重启，旧文件不会移动或删除。',
          'Folder changes take effect after restart. Old files stay in place.'
        )}
      </p>
    </>
  )
}

export function Policy({ en, s, set }: Part) {
  const p = s.prefs
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const separate = p.streamCacheLimit >= 0
  const limited = p.cachePolicy === 'trim' || p.cachePolicy === 'overflow'
  const shared = p.diskCache && !separate
  const title = cn('转码音频清理策略', 'Converted audio cleanup')
  const convertedTitle = limited
    ? cn('转码容量上限（MiB）', 'Converted limit (MiB)')
    : cn('默认容量上限（MiB）', 'Default limit (MiB)')
  const onlineTitle = cn('单独限制在线音频容量', 'Separate online limit')
  const spinner = (key: 'cacheLimit' | 'streamCacheLimit', label: string) => (
    <Spinner
      label={label}
      min={0}
      max={4096}
      rejectInvalid
      value={p[key]}
      change={(value) => set({ [key]: value })}
    />
  )
  const capacity = (
    <SettingExplanation
      en={en}
      title={convertedTitle}
      pref="cacheLimit"
      action={spinner('cacheLimit', convertedTitle)}
    />
  )
  const limitTitle = cn('在线容量上限（MiB）', 'Online limit (MiB)')
  const memoryTitle = separate ? limitTitle : convertedTitle
  return (
    <>
      <SettingExplanation pref="cachePolicy" title={title} en={en}>
        <SegmentSetting
          title={title}
          value={p.cachePolicy}
          options={[
            ['trim', cn('按上限', 'Limit')],
            ['overflow', cn('超限清空', 'If over')],
            ['exit', cn('退出清空', 'On exit')],
            ['manual', cn('仅手动', 'Manual')]
          ]}
          change={(cachePolicy) => set({ cachePolicy })}
        />
      </SettingExplanation>
      <Reveal>{limited && capacity}</Reveal>
      <SettingRow pref="memoryReplay" title={cn('同音质重播使用内存缓存', 'Replay from memory at the same quality')} en={en}>
        <input
          type="checkbox"
          checked={p.memoryReplay}
          disabled={p.diskCache}
          onChange={(e) => set({ memoryReplay: e.target.checked })}
        />
      </SettingRow>
      <SettingRow pref="lyricMemory" title={cn('短时缓存公开歌词','Cache public lyrics briefly')} en={en}>
        <input type="checkbox" checked={p.lyricMemory} onChange={e=>set({lyricMemory:e.target.checked})} />
      </SettingRow>
      <SettingRow pref="diskCache" title={cn('将在线音频缓存到磁盘', 'Cache online audio on disk')} en={en}>
        <input
          type="checkbox"
          checked={p.diskCache}
          onChange={(e) => set({ diskCache: e.target.checked })}
        />
      </SettingRow>
      <Reveal>
        {p.diskCache && (
          <>
            <SettingExplanation
              pref="streamCacheLimit"
              title={onlineTitle}
              en={en}
              detail={
                <Reveal className="storage-online-limit">
                  {separate && (
                    <div className="setting-line">
                      <span>{limitTitle}</span>
                      {spinner('streamCacheLimit', limitTitle)}
                    </div>
                  )}
                </Reveal>
              }
            >
              <label>
                <span>{onlineTitle}</span>
                <input
                  type="checkbox"
                  checked={separate}
                  onChange={(e) => set({ streamCacheLimit: e.target.checked ? p.cacheLimit : -1 })}
                />
              </label>
            </SettingExplanation>
            <Reveal>{!limited && shared && capacity}</Reveal>
            <p>
              {streamLimit(p) === 0
                ? cn('上限为 0，在线音频不会缓存。', 'Zero capacity disables online caching.')
                : cn(
                    '本次运行最多缓存 ' + streamLimit(p) + ' MiB 在线音频，退出时清除。',
                    'Up to ' + streamLimit(p) + ' MiB of online audio is kept until you quit.'
                  )}
            </p>
          </>
        )}
      </Reveal>
      {/* 磁盘和内存重播沿用同一在线上限。切回内存时仍需能调整已隐藏的上限。 */}
      <Reveal>
        {!p.diskCache && p.memoryReplay && (
          <>
            <Reveal>
              {(separate || !limited) && (
                <div className="setting-line storage-memory-limit">
                  <span>{memoryTitle}</span>
                  {spinner(separate ? 'streamCacheLimit' : 'cacheLimit', memoryTitle)}
                </div>
              )}
            </Reveal>
            <p role="status" className="storage-memory-status">
              {streamLimit(p) === 0
                ? cn('容量为 0，内存重播缓存已停用。调高上方容量即可启用。', 'Memory replay is inactive. Raise the limit above zero to enable it.')
                : cn('内存重播最多使用 ' + Math.min(64, streamLimit(p)) + ' MiB，退出时释放。',
                    'Memory replay uses up to ' + Math.min(64, streamLimit(p)) + ' MiB until you quit.')}
            </p>
          </>
        )}
      </Reveal>
      <CacheFolder en={en} />
    </>
  )
}
