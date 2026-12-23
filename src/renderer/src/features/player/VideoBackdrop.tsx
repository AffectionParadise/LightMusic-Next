import { useEffect, useRef, useState } from 'react'
import type { Prefs } from '../../../../shared/model'
import { videoCue } from '../../../../shared/videoCue'

type Props = { id: string; playing: boolean; time: number; speed: number; p: Prefs; failed: () => void }

// This element follows the audio master and never publishes a transport event.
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
    // The final drag event can arrive during an outstanding seek. A paused
    // song will not send another tick, so apply the latest target on seeked.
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
        // Audio-only MP4/WebM can load successfully but has no usable picture.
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
