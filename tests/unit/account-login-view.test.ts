import { describe, expect, it } from 'vitest'
import { accountSources } from '../../src/shared/sourceAccounts'
import { accountAppName, accountMatches, loginProgress } from '../../src/renderer/src/features/accounts/loginView'

describe('source account picker', () => {
  it('matches compact source codes, both languages and current nicknames without interpreting patterns', () => {
    const account = { source: 'NC', phase: 'active', name: ' 小雨 （测试）' } as const
    for (const query of ['   ', ' nc ', 'ＮＣ', '网易云', 'neteasecloud', 'NetEase Music', '(测试)', 'nc 小雨'])
      expect(accountMatches(account, query)).toBe(true)
    for (const query of ['酷狗', '小雨 qq', '.*', '(['])
      expect(accountMatches(account, query)).toBe(false)
    expect(accountMatches({ ...account, phase: 'expired' }, '小雨')).toBe(false)
    expect(accountMatches({ source: 'QQ', phase: 'guest' }, 'qq音乐')).toBe(true)
    expect(accountMatches({ source: 'YY', phase: 'public' }, 'yinyuetai')).toBe(true)
    for (const source of accountSources)
      for (const en of [false, true])
        expect(accountMatches({ source, phase: 'guest' }, accountAppName(source, en))).toBe(true)
  })

  it('only advances beyond phone confirmation when the provider consumed the QR', () => {
    const qr = { source: 'QQ', phase: 'pending', login: { qr: 'sample' } } as const
    expect(loginProgress({ ...qr, login: undefined, issuingQr: true }, false)?.current).toBe('scan')
    expect(loginProgress(qr, true)?.current).toBe('scan')
    expect(loginProgress({ ...qr, login: { ...qr.login, scanned: true } }, true)?.current).toBe('phone')
    const confirmed = { ...qr, login: undefined, confirmedQr: true }
    expect(loginProgress(confirmed, false)).toEqual({ steps: ['scan', 'phone', 'read'], current: 'read' })
    expect(loginProgress(confirmed, true)).toEqual({ steps: ['scan', 'phone', 'read', 'check'], current: 'check' })
    for (const phase of ['active', 'expired', 'guest', 'public'] as const)
      expect(loginProgress({ ...qr, phase }, false)).toBeUndefined()
  })

  it('separates website steps, restore checks and interruptions', () => {
    const view = { source: 'NC', phase: 'pending' } as const
    expect(loginProgress({ ...view, officialLogin: 'pending' }, false))
      .toEqual({ steps: ['website', 'check'], current: 'website' })
    expect(loginProgress({ ...view, source: 'MG' }, true)?.current).toBe('check')
    expect(loginProgress({ ...view, restoring: true }, false)?.current).toBe('check')
    expect(loginProgress({ ...view, restoring: true, retryAt: 5000 }, false)).toBeUndefined()
    expect(loginProgress({ ...view, login: { error: 'qrInterrupted' } }, false)).toBeUndefined()
  })
})
