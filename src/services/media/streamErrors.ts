import { z } from 'zod'
import { NotAvailable } from './mediaPolicy'

export function serviceError(e: unknown, timedOut = false) {
  const message = e instanceof Error ? e.message : ''
  if (timedOut || (e instanceof Error && e.name === 'TimeoutError')) return 'timeout'
  if (
    e instanceof Error &&
    /^(?:ERR_TLS_CERT_ALTNAME_INVALID|CERT_HAS_EXPIRED|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT)$/.test(
      String((e.cause as NodeJS.ErrnoException)?.code)
    )
  )
    return 'certificate'
  if (message === 'HF maintenance') return 'hfMaintenance'
  if (/HTTP (401|402|403|412|451)|restricted|schema (-352|-412|22001)/.test(message)) return 'restricted'
  if (/HTTP 429|schema 2001/.test(message)) return 'limited'
  if (/HTTP 4(04|10)/.test(message)) return 'offline'
  if (e instanceof SyntaxError || e instanceof z.ZodError || /^schema/.test(message)) return 'format'
  return 'network'
}
export function catalogueIssue(source: string, error: unknown, timedOut = false) {
  if (!timedOut && error instanceof Error) {
    if (error.message === 'catalogue missing') return 'missing'
    if (error.message === 'catalogue limited') return 'limited'
    if (source === 'QQ' && error.message === 'QQ radio empty') return 'qqRadioEmpty'
  }
  if (source === 'YY' && !timedOut && error instanceof Error) {
    if (error.message === 'YY website') return 'yyWebsite'
    if (error.message === 'restricted YY 1102') return 'yyProtocol'
    if ((error.cause as NodeJS.ErrnoException)?.code === 'ENOTFOUND') return 'yyDns'
  }
  return serviceError(error, timedOut)
}
export function mediaIssue(e: unknown, en: boolean, timedOut = false) {
  if (e instanceof NotAvailable) {
    if (e.detail === 'preview')
      return en ? 'The source only provided a preview. Full playback and download are unavailable.'
        : '音源仅提供试听片段，无法完整播放或下载'
    if (e.vkeysCode === 2 || e.vkeysCode === 503)
      return en
        ? 'Vkeys is temporarily unavailable (' + e.vkeysCode + '). QQ Music did not return a full track.'
        : '落月服务暂时异常（' + e.vkeysCode + '），QQ 音乐也未返回完整音频'
    if (e.vkeysCode != null)
      return en
        ? 'Vkeys returned ' + e.vkeysCode + '. QQ Music did not provide the full track.'
        : 'Vkeys 返回 ' + e.vkeysCode + '，QQ 音乐也未提供完整音频'
    if (e.detail === 'region')
      return en ? 'Kuwo restricts this track in the current region' : '酷我限制了当前地区对该曲目的访问'
    if (e.detail === 'qq-address')
      return en ? 'QQ Music did not issue a track URL (104003)' : 'QQ 音乐未提供该录音的地址（104003）'
    if (e.detail === 'migu-member')
      return en
        ? 'Migu requires a membership for the full recording.'
        : '咪咕音乐要求会员权限，当前无法获取完整歌曲'
    if (e.detail === 'migu-segment')
      return en ? 'A Migu MV segment is missing. Please retry later.' : '咪咕 MV 分段暂时缺失，请稍后重试'
    if (e.detail === 'migu-login')
      return en ? 'Migu requires sign-in for this quality.' : '咪咕音乐要求登录后才能获取此档音质或画质'
    if (e.detail === 'yy-quality')
      return en
        ? 'YinYueTai has no full video within the selected resolution limit.'
        : '音悦台没有符合当前画质上限的完整视频'
    if (e.detail === 'yy-missing')
      return en ? 'YinYueTai returned no video for this ID.' : '音悦台未返回这个编号的视频详情'
    if (e.detail === 'video-address')
      return en ? 'The source returned no MP4 address for this video' : '来源未返回该 MV 的 MP4 地址'
    if (e.detail === 'audio-download')
      return en ? 'This source does not offer a full download' : '当前来源未开放完整歌曲下载'
    if (e.detail === 'nc-mv-play-only')
      return en
        ? 'NetEase Music allows playback only for this MV in the current session.'
        : '网易云音乐当前仅允许播放此 MV，未开放下载'
    if (e.detail === 'video-download')
      return en ? 'The source does not allow this video to be downloaded.' : '来源未开放该视频的下载权限'
    if (e.detail === 'login')
      return en
        ? 'Sign in on the Li Zhi website to watch this video. Playback unchanged.'
        : '该视频需在李志官网登录后观看，原播放状态已保留'
    if (e.detail === 'programme-access')
      return en
        ? 'This episode requires authorization. Check access on the source site.'
        : '本期节目需要授权，请到原站确认收听权限'
    if (e.detail === 'podcast')
      return en
        ? 'This episode is missing from the public podcast feed. Listen on Ximalaya.'
        : '公开订阅中没有该期完整音频，请到喜马拉雅收听'
    if (e.detail === 'protected')
      return en
        ? 'MissEvan provided a protected audio stream. Open the source page.'
        : '猫耳仅提供受保护的分段音轨，请在原站收听'
    if (e.detail === 'playlist')
      return en
        ? 'Only a streaming playlist is available. Open the source page.'
        : '来源仅提供分段播放列表，可在原站收听'
    return en ? 'No authorized full media' : '来源未提供可用的完整媒体'
  }
  const issue = serviceError(e, timedOut)
  if (issue === 'hfMaintenance')
    return en ? 'HiFiTi is under maintenance. Try again later.' : 'HiFiTi 正在维护，请稍后重试'
  if (issue === 'restricted')
    return en ? 'Access restricted by the source' : '来源限制访问，请在原站检查权限'
  if (issue === 'certificate')
    return en ? 'Source certificate validation failed' : '来源证书验证失败，连接已停止'
  if (issue === 'limited') return en ? 'Rate limited. Try later.' : '请求过于频繁，请稍后重试'
  if (issue === 'offline') return en ? 'Source address no longer available' : '来源地址已失效'
  if (issue === 'timeout') return en ? 'Media request timed out' : '获取媒体超时'
  return ''
}
