import { useState } from 'react'
import { PanelBottomClose, PictureInPicture2, Power } from 'lucide-react'
import { DecisionDialog } from './DecisionDialog'
import type { Shared } from '../lib/appContract'
import './closePrompt.css'

export function ClosePrompt({
  en,
  tray,
  send,
  cancel
}: Pick<Shared, 'send' | 'en'> & { tray: boolean; cancel: () => void }) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const choices = [
    [
      'hide',
      PanelBottomClose,
      cn('隐藏到托盘', 'Hide to tray'),
      cn('在后台继续播放，可从托盘恢复窗口。', 'Keep playing in the background. Reopen from the tray.')
    ],
    [
      'mini',
      PictureInPicture2,
      cn('切换到迷你模式', 'Switch to mini player'),
      cn('保留播放控制，让窗口少占一些空间。', 'Keep playback controls in a smaller window.')
    ],
    [
      'exit',
      Power,
      cn('退出应用', 'Quit LightMusic'),
      cn('停止播放并关闭所有窗口。', 'Stop playback and close all windows.')
    ]
  ] as const
  const [action, select] = useState<(typeof choices)[number][0]>(tray ? 'hide' : 'mini')
  const [remember, setRemember] = useState(false)
  const title = cn('关闭主窗口', 'Close the main window')
  return (
    <DecisionDialog
      en={en}
      spec={{
        kind: 'close',
        title,
        description: cn(
          '可在「设置 → 桌面 → 窗口与托盘 → 关闭主窗口」中更改。',
          'Change this in Settings → Desktop → Window & tray → On close.'
        ),
        confirm: choices.find((choice) => choice[0] === action)?.[2],
        danger: action === 'exit'
      }}
      finish={(answer) => {
        cancel()
        if (answer === 'confirm') send({ type: 'closeChoice', action, remember })
      }}
    >
      <div className="decision-choices" role="radiogroup" aria-label={title}>
        {choices.map(([id, Icon, label, hint]) =>
          id === 'hide' && !tray ? null : (
            <label key={id}>
              <input
                type="radio"
                name="window-close"
                value={id}
                checked={id === action}
                onChange={() => select(id)}
              />
              <span>
                <strong>{label}</strong>
                <small>{hint}</small>
              </span>
              <Icon aria-hidden size={19} />
            </label>
          )
        )}
      </div>
      <label className="remember-close">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        {cn('记住选择，下次不再询问', 'Remember my choice')}
      </label>
    </DecisionDialog>
  )
}
