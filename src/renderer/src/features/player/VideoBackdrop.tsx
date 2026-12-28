import { useEffect, useRef, useState } from 'react'
import type { Prefs } from '../../../../shared/model'
import { videoCue } from '../../../../shared/videoCue'

type Props = { id: string; playing: boolean; time: number; speed: number; p: Prefs; failed: () => void }

// 此元素跟随音频主时钟，不发布播放控制事件。
export function VideoBackdrop({ id, playing, time, speed, p, failed }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const deferredCue = useRef<number | undefined>(undefined)
  const onFailure = useRef(failed)
  onFailure.current = failed
  const active = useRef(false)
  function fail() {
    if (!active.current) return
    active.current = false
    onFailure.current()
  }
  useEffect(() => {
    const el = video.current!
    active.current = true
    el.muted = true
    el.volume = 0
    el.src = 'light://backdrop/' + id
    return () => {
      active.current = false
      deferredCue.current = undefined
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
  }, [id])
  useEffect(() => {
    const el = video.current
    if (!ready || !el || !active.current) return
    const cue = videoCue(time, el.duration, el.currentTime, playing)
    // 最后一次拖动可能在跳转未完成时到达，暂停时不再有时钟更新，故在跳转结束后应用最新目标。
    deferredCue.current = el.seeking ? cue : undefined
    if (cue !== undefined && !el.seeking) el.currentTime = cue
    if (el.playbackRate !== speed) el.playbackRate = speed
    if (!playing) el.pause()
    else if (el.paused) {
      void el.play().catch((error) => {
        if (el.isConnected && error.name !== 'AbortError') fail()
      })
    }
  }, [ready, time, playing, speed])
  return (
    <video
      ref={video}
      className="ambient video-backdrop"
      muted
      playsInline
      loop
      tabIndex={-1}
      aria-hidden
      disablePictureInPicture
      disableRemotePlayback
      style={{
        objectFit: p.backdropFit === 'contain' ? 'contain' : 'cover',
        opacity: loaded ? p.backdropOpacity / 100 : 0
      }}
      onLoadedMetadata={({ currentTarget: el }) => {
        // 纯音频 MP4 或 WebM 可能加载成功但没有可用画面。
        if (!el.videoWidth || !el.videoHeight || !Number.isFinite(el.duration) || el.duration <= 0) fail()
        else setReady(true)
      }}
      onLoadedData={() => setLoaded(true)}
      onSeeked={({ currentTarget }) => {
        const cue = deferredCue.current
        deferredCue.current = undefined
        if (cue !== undefined) currentTarget.currentTime = cue
      }}
      onError={({ currentTarget }) => {
        if (currentTarget.isConnected && currentTarget.hasAttribute('src')) fail()
      }}
    />
  )
}
