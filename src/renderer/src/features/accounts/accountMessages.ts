import { memberRestrictionMessage, type AccountResult, type AccountSource } from '../../../../shared/sourceAccounts'
import { sourceName } from '../../../../shared/catalogue'

export function logoutMessage(source: AccountSource, failed: boolean, en: boolean) {
  if (!failed) return en ? 'Platform session ended. Signed out locally.' : '平台会话已结束，本地已退出'
  const name = sourceName(source)
  return en
    ? `Signed out locally. Check ${name} device management to confirm the remote sign-out.`
    : `本地已退出，未能确认${name}会话已结束。请在${name}设备管理中核对。`
}

export function accountFailure(result: AccountResult, sync: boolean, en: boolean) {
  const reason = accountError(result.error, en, result.memberRestriction)
  if (!sync) return reason
  return [
    result.completed ? (en ? 'Verified · ' : '已确认 ') + result.completed : '',
    reason,
    en ? 'Preview remaining changes again.' : '请重新预览剩余差异'
  ].filter(Boolean).join(' · ')
}

const errors: Record<NonNullable<AccountResult['error']>, [string, string]> = {
  vault: ['无法访问本机保存的登录信息，请重试', 'Could not access the saved sign-in. Try again.'],
  expired: ['登录已过期，请重新登录', 'Session expired. Sign in again.'],
  qrLimited: [
    '汽水音乐提示操作频繁，已停止扫码检查。请至少等 1 分钟，再重新登录。',
    'Soda Music rate-limited sign-in. Checking has stopped. Wait at least a minute before trying again.'
  ],
  qrUnconfirmed: [
    '汽水音乐未确认本次登录（7），请在手机端核对后重新扫码。',
    'Soda Music did not confirm sign-in (7). Check your phone before retrying.'
  ],
  qrNotCompleted: [
    '汽水音乐未完成登录（1049），已停止检查。请先核对手机端提示。',
    'Soda Music sign-in did not complete (1049). Checking stopped. Check your phone for details.'
  ],
  qrFailed: [
    '未完成扫码验证，已停止检查。请核对手机端提示后重新登录。',
    'QR sign-in could not be verified. Checking stopped. Check your phone before retrying.'
  ],
  qrRejected: [
    '汽水音乐未接受本次扫码（2156），请稍后重新登录。',
    'Soda Music declined the QR sign-in (2156). Try again later.'
  ],
  folderRestricted: [
    '当前账号无权查看这个收藏夹，其他收藏夹仍可访问。',
    'This account cannot open this folder. You can still open other folders.'
  ],
  maintenance: ['官网正在维护，暂时无法核验账号。请在维护结束后重试。', 'Site under maintenance. Try signing in again later.'],
  privateListUnavailable: [
    '官网未提供可核验的个人列表，请到官网查看。',
    'Could not verify this personal list. Check it on the website.'
  ],
  listRestricted: [memberRestrictionMessage(false), memberRestrictionMessage(true)],
  renewUnchanged: [
    '本人身份仍有效，平台未返回新凭据，无法确认有效期是否延长。',
    'Still signed in. No new credentials were returned, so the extension could not be verified.'
  ],
  renewDenied: [
    '平台未允许续期。已核对当前登录仍有效，失效后请重新登录。',
    'Renewal was declined. Your current session is still valid. Sign in again when it expires.'
  ],
  renewMissingToken: [
    '当前会话没有可续期凭据。请重新扫码登录以启用会话续期。',
    'This session has no refresh credential. Scan the QR code again to enable renewal.'
  ],
  renewInfoRejected: [
    '平台拒绝读取续期状态，当前登录仍有效。请重新扫码登录后重试。',
    'The platform rejected the renewal status check. Sign in again with a QR code and retry.'
  ],
  renewTimestampInvalid: [
    '平台返回的续期时间无效。请重新扫码登录后重试。',
    'The platform returned an invalid renewal timestamp. Scan the QR code again and retry.'
  ],
  renewChallengeRejected: [
    '平台未返回续期挑战令牌。请重新扫码登录后重试。',
    'The platform did not return a renewal challenge token. Scan the QR code again and retry.'
  ],
  renewRefreshRejected: [
    '平台拒绝刷新登录凭据。请重新扫码登录后重试。',
    'The platform rejected the credential refresh. Scan the QR code again and retry.'
  ],
  renewTokenMissingAfterRefresh: [
    '平台刷新成功但未返回新的续期凭据。请重新扫码登录后重试。',
    'The refresh response did not include a replacement credential. Scan the QR code again and retry.'
  ],
  renewConfirmRejected: [
    '平台拒绝确认新的登录凭据。请重新扫码登录后重试。',
    'The platform rejected confirmation of the new credential. Scan the QR code again and retry.'
  ],
  unchanged: ['已回读 QQ 音乐，喜欢状态未改变。', 'QQ Music confirmed no change to your likes.'],
  changed: ['账号或列表已变化，请重新获取', 'Account or list changed. Refresh to continue.'],
  pending: ['等待扫码确认', 'Waiting for confirmation.'],
  qrInterrupted: ['扫码连接已中断，请刷新二维码。', 'Connection lost. Refresh the QR code.'],
  busy: ['正在处理上一个请求', 'Another request is in progress.'],
  network: ['无法验证平台响应，请稍后重试', 'Could not verify the response. Try again later.'],
  unsupported: ['此操作暂不可用', 'Action unavailable.'],
  unavailable: ['平台未提供此内容', 'Content unavailable.'],
  limit: ['平台限制了请求，请稍后重试', 'Request limited. Try later.'],
  uncertain: [
    '平台未确认结果，请先刷新核对，避免重复操作',
    'Result unconfirmed. Refresh before trying again.'
  ]
}
export function accountError(error: AccountResult['error'], en: boolean, restriction?: AccountResult['memberRestriction']) {
  if (error === 'listRestricted') return memberRestrictionMessage(en, restriction)
  return error ? errors[error][Number(en)] : ''
}
