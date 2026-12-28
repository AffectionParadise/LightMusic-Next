import { Btn } from './ui/Btn'
import { Icon } from './ui/Controls'
import type { Shared } from './lib/appContract'

export function WindowControls({ s, en, send }: Pick<Shared, 's' | 'en' | 'send'>) {
  const cn = (zh: string, english: string) => en ? english : zh
  return (
    <div className="window-controls">
      <Btn title={cn('最小化', 'Minimize')} click={() => send({ type: 'min' })}>
        <Icon name="minimize" />
      </Btn>
      {!s.windowing?.fullscreen && (
        <Btn
          title={s.maximized ? cn('还原窗口', 'Restore window') : cn('最大化', 'Maximize')}
          click={() => send({ type: 'max' })}
        >
          <Icon name={s.maximized ? 'restoreWindow' : 'maximize'} />
        </Btn>
      )}
      <Btn title={cn('关闭', 'Close')} cls="close" click={() => send({ type: 'close' })}>
        <Icon name="close" />
      </Btn>
    </div>
  )
}
