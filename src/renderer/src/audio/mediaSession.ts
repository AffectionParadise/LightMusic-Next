// 播放页、画中画和引擎共享实时绑定。热替换引擎模块不会让旧组件继续引用上一台解码器。
export function playbackElement() {
  const element = document.createElement('video')
  element.crossOrigin = 'anonymous'
  element.playsInline = true
  element.preload = 'auto'
  return element
}

export let media: HTMLVideoElement
export function setMedia(next = playbackElement()) {
  media = next
}

// 即使 Chromium 判定源元素隐藏，传送门也可能在出帧，仅绑定当前解码会话。
export let pictureSession: { session: number } | undefined
export function presentVideoFrames(session: number) {
  const owner = { session }
  pictureSession = owner
  return () => { if (pictureSession === owner) pictureSession = undefined }
}
