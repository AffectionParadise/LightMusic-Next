import { api, role } from './windowBridge'
import { media, setMedia } from './mediaSession'
import { windowAudio } from './windowAudio'
import { startAudio } from './playbackEngine'
import type { Clock } from '../../../shared/model'

export { api, role }
export { media, presentVideoFrames } from './mediaSession'

if (!media) setMedia()

// 保持活动图和播放台。只保留最新工厂，等下次确实需要重新打开媒体时再使用。
const hot: { playback?: ReturnType<typeof windowAudio> } | undefined = import.meta.hot?.data
const playback = hot?.playback ?? windowAudio(startAudio)
if (import.meta.hot) {
  import.meta.hot.accept()
  // 界面只依赖这个稳定入口。引擎热更新不能让使用窗口接口的所有页面一起失效。
  import.meta.hot.accept('./playbackEngine', next => {
    if (next) playback.replace(next.startAudio)
  })
  playback.replace(startAudio)
  import.meta.hot.data.playback = playback
}

export function attachAudio(notify: (c: Clock) => void) {
  if (role !== 'main') return { dispose: api.onClock(notify), apply: undefined }
  return playback.attach(notify)
}
