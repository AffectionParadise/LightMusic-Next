// 查看器和命令面板均可能收到仅供预览的网址，主进程只能解析内部图片句柄。
export function canSaveArtwork(src: unknown): src is string {
  return typeof src === 'string' && src.length <= 650 && /^light:\/\/(cover|theme|art)\/[^/?#\\\s]+$/.test(src)
}
