import type { Theme } from '../../../../core/theme'
import type { ReactNode } from 'react'
import { Ambient } from '../../ui/Ambient'
import { Icon } from '../../ui/Controls'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../lib/appContract'

import type { KeyboardEventHandler, RefObject } from 'react'
type Props = Pick<Shared, 's' | 'en'> & {
  dialog: RefObject<HTMLElement | null>
  theme: Theme
  kind: string
  title: string
  close: () => void
  editing?: 'theme' | 'style'
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>
  children: ReactNode
}

export function OptionDialog({
  s,
  en,
  kind,
  title,
  dialog,
  theme,
  editing,
  close,
  onKeyDown,
  children
}: Props) {
  const styleEditor = editing === 'style'
  return (
    <div
      className={'backdrop ' + (styleEditor ? 'style-adjust' : kind)}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        ref={dialog}
        className={editing === 'theme' ? 'dialog editing-theme' : 'dialog'}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-label={title}
      >
        {!s.materialActive && kind !== 'guide' && !editing && (
          <Ambient s={s} scene="dialog" theme={theme} />
        )}
        {!styleEditor && (
          <div className="row">
            <h2>{title}</h2>
            <div className="grow" />
            {['settings', 'theme', 'background', 'spectrum'].includes(kind) &&
              <span className="list-return-slot" aria-hidden />}
            <Btn title={en ? 'Close' : '关闭'} click={close}>
              <Icon name="close" />
            </Btn>
          </div>
        )}

        {children}
      </section>
    </div>
  )
}
