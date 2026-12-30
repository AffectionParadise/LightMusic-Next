import type { RefObject } from 'react'
import { Check } from 'lucide-react'
import type { IslandState } from '../../../../shared/island'
import { Icon } from '../../ui/Controls'
import { closeModal } from '../../ui/modalMotion'
import { bridge } from './islandClock'

export function IslandSourcePicker({ picker, s, pickLabel }: {
  picker: RefObject<HTMLDialogElement | null>
  s: IslandState
  pickLabel: string
}) {
  const { media, session } = s
  const cn = (zh: string, en: string) => s.prefs.language === 'en' ? en : zh
  const selectSource = (id: number) => {
    closeModal(picker.current)
    bridge.act('source', session, id)
  }
  return (
    <dialog
      ref={picker}
      className="island-picker"
      onCancel={(e) => {
        e.preventDefault()
        closeModal(e.currentTarget)
      }}
      aria-label={pickLabel}
      onClick={(e) => {
        if (e.target === picker.current) closeModal(picker.current)
      }}
    >
      <div>
        <header>
          {pickLabel}
          <button aria-label={cn('关闭', 'Close')} onClick={() => closeModal(picker.current)}>
            <Icon name="close" />
          </button>
        </header>
        {[
          { id: -1, name: 'LightMusic' },
          {
            id: 0,
            name:
              media?.status === 'unavailable'
                ? cn('重新连接 Windows', 'Reconnect Windows')
                : cn('Windows · 自动跟随', 'Windows · Auto')
          },
          ...(media?.players || [])
        ].map(({ id, name }) => {
          const selected = id === (media?.pin ?? -1)
          return (
            <button
              key={id}
              data-player={id}
              aria-pressed={selected}
              onClick={() => selectSource(id)}
            >
              <span>{name}</span>
              {selected && <Check />}
            </button>
          )
        })}
        {media && (
          <button
            className="island-lookup"
            aria-pressed={media.online}
            data-action="online"
            onClick={() => bridge.act('online', session)}
          >
            <span>
              {cn('联网匹配歌词', 'Find lyrics online')}
              <small>
                {cn(
                  '本地未匹配时，向音源发送歌名和歌手。',
                  'Send title and artist to providers if local lyrics are missing.'
                )}
              </small>
            </span>
            <span className="island-switch" aria-hidden>
              {media.online && <Check />}
            </span>
          </button>
        )}
      </div>
    </dialog>
  )
}
