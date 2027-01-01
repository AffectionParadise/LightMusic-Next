import { useState } from 'react'
import { sourceName } from '../../../../shared/catalogue'
import type { SourceAccount } from '../../../../shared/sourceAccounts'

// 选择仅属于当前登录入口。二维码刷新、登录后的续期均由主进程按原会话处理。
export function useLoginStorage(account: SourceAccount | undefined, en: boolean, disabled: boolean) {
  const [session, temporary] = useState(false)
  const canSave = account?.canPersist !== false
  const option = session || !canSave ? { sessionOnly: true } as const : {}
  const label = en ? 'Keep on this device' : '在本机保留'
  const choice = account && (account.phase === 'guest' || account.phase === 'expired') && (
    canSave ? (
      <label className="login-storage" data-tip={en ? 'Uncheck to sign in for this session only.' : '取消勾选后仅本次登录，退出轻音后失效。'}>
        <input type="checkbox" disabled={disabled} checked={!session} onChange={event => temporary(!event.target.checked)}
          aria-label={sourceName(account.source) + ' · ' + label} />
        {label}
      </label>
    ) : <small>{en ? 'Session only · secure storage unavailable' : '仅本次 · 安全存储不可用'}</small>
  )
  return { option, choice }
}
