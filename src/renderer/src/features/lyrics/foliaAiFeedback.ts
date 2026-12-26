const messages: Record<string, [string, string]> = {
  unavailable: ['请在非隐私模式下重新打开当前歌曲。', 'Reopen the current track outside private mode.'],
  stale: ['歌曲、歌词或配置已改变，请重新打开。', 'Track, lyrics or settings changed. Reopen the panel.'],
  capacity: [
    '记录已达上限，请先清理已有绑定或分词。',
    'Storage is full. Remove some bindings or segmentations.'
  ],
  contrast: [
    '请提高对比度，正文至少 4.5∶1，歌词高亮至少 3∶1。',
    'Increase contrast to 4.5∶1 for text and 3∶1 for highlights.'
  ],
  notConfigured: [
    '请检查服务地址、模型及本次运行的 API Key。',
    'Check the endpoint, model and session API key.'
  ],
  invalidConfig: [
    '请使用 HTTPS 或本机回环 HTTP 地址，并检查模型名称。',
    'Check the model and use HTTPS or loopback HTTP.'
  ],
  quota: ['剩余请求次数不足，请检查每日上限。', 'Not enough requests left. Check the daily limit.'],
  denied: ['服务拒绝访问，请核对密钥和模型权限。', 'Access denied. Check your key and model permissions.'],
  rateLimited: [
    '服务繁忙或额度不足，请稍后重试。',
    'Rate limit reached. Check provider usage and try later.'
  ],
  invalidShape: [
    '返回格式或原文校验未通过，已保留现有内容。',
    'Invalid response or changed lyrics. Existing content was preserved.'
  ],
  truncated: [
    '响应过大或被截断，已保留现有内容。',
    'Oversized or truncated response. Existing content was preserved.'
  ],
  noText: ['模型没有返回正文。', 'The model returned no text.'],
  cancelled: ['请求已取消。', 'Request cancelled.'],
  timeout: ['请求超时，请检查连接。', 'Request timed out. Check your connection.'],
  storage: ['无法保存用量，请检查资料目录。', 'Cannot save usage. Check the profile folder.'],
  tooLarge: ['歌词或分词结果超过处理上限。', 'Lyrics or segmentation exceed the size limit.']
}

export function aiFeedback(en: boolean, code?: string) {
  return (
    messages[code ?? '']?.[en ? 1 : 0] ??
    (en ? 'Request failed. Check settings and retry.' : '请求失败，请检查配置后重试。')
  )
}

export function decode<T>(raw: string) {
  try {
    return JSON.parse(raw) as T
  } catch {
    return undefined
  }
}
