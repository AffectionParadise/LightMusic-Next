import { sourceName } from '../../../../shared/catalogue'
import { Icon } from '../../ui/Controls'
import { BusyIcon } from '../../ui/BusyIcon'
import type { AccountView } from './session'

export function AccountQr({
  account,
  en,
  busy,
  refreshing = busy,
  refresh
}: {
  account: AccountView
  en: boolean
  busy: boolean
  refreshing?: boolean
  refresh: () => void
}) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const { qr, scanned } = account.login ?? {}
  const names = {
    XM: ['喜马拉雅', 'Ximalaya'],
    BI: ['哔哩哔哩', 'Bilibili'],
    NC: ['网易云音乐', 'NetEase Cloud Music'],
    QQ: ['QQ 音乐', 'QQ Music'],
    KG: ['酷狗音乐', 'Kugou Music'],
    QS: ['汽水音乐', 'Soda Music']
  }
  const app =
    Object.hasOwn(names, account.source)
      ? names[account.source as keyof typeof names][Number(en)]
      : sourceName(account.source)
  if (!qr && !refreshing) return null
  return (
    <div className="account-qr" aria-busy={refreshing}>
      <div className="account-qr-code">
        {qr ? (
          <img
            src={qr}
            width="192"
            height="192"
            draggable={false}
            alt={cn('登录二维码', 'Sign-in QR code')}
          />
        ) : (
          <span className="account-qr-placeholder" aria-hidden />
        )}
        {refreshing && <BusyIcon />}
      </div>
      <div className="account-qr-actions">
        <span>{cn('使用' + app + ' App 扫码', 'Scan with the ' + app + ' app')}</span>
        <small role="status">
          {scanned
            ? cn('已扫码，请在手机上确认登录', 'Scanned. Confirm on your phone.')
            : cn('请在手机上核对账号并确认登录', 'Check your account and confirm on your phone.')}
        </small>
        <button type="button" className="pill" disabled={busy} onClick={refresh}>
          <Icon name="refresh" size={16} />
          {refreshing ? cn('正在刷新…', 'Refreshing…') : cn('刷新二维码', 'Refresh QR code')}
        </button>
      </div>
    </div>
  )
}
