import { ArrowUpRight, Check, Keyboard } from 'lucide-react'
import { type State } from '../../../../shared/model'
import type { Guide } from './useQuickStart'

export type Props = { s: State; en: boolean; guide: Guide }
export const translate = (en: boolean) => (zh: string, english: string) => (en ? english : zh)

export function Steps({
  en,
  step,
  complete,
  select
}: {
  en: boolean
  step: number
  complete: number
  select?: (step: number) => void
}) {
  const labels = en
    ? ['Add music', 'Play a track', 'Lyrics & favorites']
    : ['选择音乐', '播放歌曲', '歌词与收藏']
  return (
    <ol className="qs-steps" aria-label={en ? 'Getting started' : '入门步骤'}>
      {labels.map((label, i) => (
        <li key={i} aria-current={i === step ? 'step' : undefined}>
          <button type="button" onClick={() => select?.(i)} disabled={!select}>
            <b aria-hidden>{i < complete && i !== step ? <Check size={14} /> : i + 1}</b>
            {label}
          </button>
        </li>
      ))}
    </ol>
  )
}

export function Shortcuts({ s, en, guide }: Props) {
  const cn = translate(en)
  const p = s.prefs
  const keys = [
    [p.keyToggle, cn('播放或暂停', 'Play or pause')],
    [p.keyDesktop, cn('桌面歌词', 'Desktop lyrics')],
    [p.keyMini, cn('迷你模式', 'Mini player')]
  ].filter(([key]) => key)
  return (
    <details className="guide-keys">
      <summary>
        <Keyboard size={16} /> {cn('常用快捷键', 'Shortcuts')}
      </summary>
      {p.shortcutsOn && keys.length ? (
        <dl>
          {keys.map(([key, name]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <kbd>{key}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>{cn('还没有可用的快捷键，可在设置中启用或绑定。', 'Enable or assign shortcuts in Settings.')}</p>
      )}
      <button onClick={() => guide.settings('shortcuts')}>
        {cn('快捷键设置', 'Shortcut settings')}
        <ArrowUpRight />
      </button>
    </details>
  )
}

export function feedback(guide: Guide, en: boolean) {
  const cn = translate(en)
  if (guide.task.busy) return cn('正在选择或读取音乐…', 'Choosing or reading music…')
  switch (guide.task.result?.kind) {
    case 'cancelled':
      return cn(
        '已取消选择。可以重新选择，或将歌曲拖到这里。',
        'Selection canceled. Choose again or drop a file here.'
      )
    case 'empty':
      return cn('没有可导入的音乐。请换一个文件或文件夹。', 'No music found. Try another file or folder.')
    case 'failed':
      return cn(
        '暂时读不到文件。请检查文件位置和访问权限。',
        'Check the file location and access permissions.'
      )
    case 'listMissing':
      return cn('歌单已不可用，请返回本地音乐。', 'Playlist unavailable. Return to Local music.')
    case 'imported':
      return cn(
        '没有可播放的曲目，请检查文件或换一首。',
        'No playable tracks. Check the files or choose another.'
      )
  }
}
