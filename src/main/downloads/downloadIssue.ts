import { EmptyMediaLink, NotAvailable } from '../../services/media/mediaPolicy'
import { PlaybackHttpError } from '../../services/media/mediaResponse'
import { mediaIssue } from '../../services/media/streamErrors'
import type { Job } from '../../shared/model'

// 单独标记已完成的换源搜索，避免用户把最初的拒绝误认为未发起匹配。
export class ExhaustedDownload extends NotAvailable {}
export class LowerDownloadQuality extends Error {}

// 来源拒绝后停止向其请求。即便此前返回试听或登录页，其他来源也须独立允许完整下载。
export function sourceRefused(error: unknown) {
  return (
    error instanceof NotAvailable ||
    (error instanceof Error &&
      /^(?:(?:HTTP|schema) (?:401|402|403|405|412|429|451)|restricted)$/.test(error.message))
  )
}

export function retryDownload(error: unknown) {
  if (error instanceof EmptyMediaLink) return true
  if (!(error instanceof Error) || sourceRefused(error) || error instanceof LowerDownloadQuality) return false
  // 切换来源无法修复磁盘、文件名或权限错误。
  const code = (error as NodeJS.ErrnoException).code
  return (
    error.name === 'TimeoutError' ||
    !code ||
    /^(?:ECONNRESET|ECONNREFUSED|ECONNABORTED|ETIMEDOUT|EHOSTUNREACH|EAI_AGAIN|ENOTFOUND|EPIPE|UND_ERR_.*|ERR_STREAM_PREMATURE_CLOSE)$/.test(
      code
    )
  )
}

// 暂时性连接错误可重试同一连接，其他可恢复错误仍由录音选择逻辑决定是否换源。
export function reconnectDownload(error: unknown) {
  if (!(error instanceof Error) || !retryDownload(error)) return false
  if (error instanceof PlaybackHttpError) return error.retryable
  const code = (error as NodeJS.ErrnoException).code || (error.cause as NodeJS.ErrnoException)?.code
  return (
    error.name === 'TimeoutError' ||
    /^HTTP (408|502|504)$/.test(error.message) ||
    /^(ECONNRESET|ECONNABORTED|ETIMEDOUT|EPIPE|EAI_AGAIN|UND_ERR_(SOCKET|HEADERS_TIMEOUT|BODY_TIMEOUT|CONNECT_TIMEOUT|RES_CONTENT_LENGTH_MISMATCH)|ERR_STREAM_PREMATURE_CLOSE)$/.test(
      code || ''
    )
  )
}

function diagnostic(error: unknown) {
  if (error instanceof EmptyMediaLink) return 'empty'
  if (error instanceof NotAvailable) return error.detail
  if (!(error instanceof Error)) return 'other'
  if (/^HTTP \d{3}$/.test(error.message)) return error.message.slice(5)
  if (error.message === 'incomplete') return 'incomplete'
  if (error.name === 'TimeoutError') return 'timeout'
  if (error.message === 'no matching download') return 'no-match'
  if (error.message === '来源没有提供可用音频') return 'bad-type'
  const code = (error.cause as NodeJS.ErrnoException)?.code
  return code && /^(?:E[A-Z_]+|UND_ERR_[A-Z_]+)$/.test(code) ? code : 'other'
}

export function downloadProblem(job: Job, error: unknown, en: boolean) {
  if (process.env.LIGHTMUSIC_TAG_TEST) console.error('LM_CHECK ' + job.phase + '.' + diagnostic(error))
  const e = error as NodeJS.ErrnoException | undefined
  const code = e?.code
  const say = (zh: string, eng: string) => (en ? eng : zh)
  const problem = mediaIssue(error, en)
  const space = code === 'ENOSPC' || code === 'EDQUOT'
  const permission = code === 'EPERM' || code === 'EACCES' || code === 'EROFS'
  const noMatch = e?.message === 'no matching download'
  const incomplete = e?.message === 'incomplete'
  const unavailable = e instanceof NotAvailable
  function issue(): Job['issue'] {
    if (error instanceof LowerDownloadQuality) return 'source'
    if (space) return 'space'
    if (permission) return 'permission'
    if (unavailable || noMatch) return 'source'
    if (incomplete) return 'invalid'
    return job.kind === 'lyrics' ? 'lyrics' : 'network'
  }
  function reason() {
    if (error instanceof LowerDownloadQuality)
      return say('恢复时音质降低，已保留原下载进度，请稍后重试', 'Quality dropped. Progress saved. Retry later.')
    if (error instanceof ExhaustedDownload)
      return problem + say('，自动换源未找到可下载的同版录音', '. No matching download on other sources')
    if (noMatch) return say('未找到可下载的同版录音', 'No matching download available')
    if (e?.name === 'TimeoutError')
      return say('下载超时，长时间没有收到数据', 'Download timed out waiting for data')
    if (problem && !(unavailable && e.detail === 'unavailable')) return problem
    if (space) return say('磁盘空间不足', 'Insufficient disk space')
    if (permission) return say('保存目录没有写入权限', 'No write permission for download folder')
    if (incomplete) return say('媒体数据不完整，请重试', 'Incomplete transfer, please retry')
    if (unavailable || /^(?:HTTP (?:401|402|403|451)|restricted)$/.test(e?.message || ''))
      return say('来源未提供可下载的完整媒体', 'No authorized full media')
    if (e && /^HTTP \d{3}$/.test(e.message)) return say('来源返回 ', 'Provider returned ') + e.message
    if (job.kind === 'lyrics') return say('未取得歌词', 'Lyrics unavailable')
    return say('请检查音源可用性、网络和保存目录', 'Check availability, connection and storage')
  }
  return { issue: issue(), reason: reason() }
}
