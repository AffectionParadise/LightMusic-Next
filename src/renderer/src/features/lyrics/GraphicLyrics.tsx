import { useEffect, useRef, useState } from 'react'
import { CdgDecoder } from '../../../../core/cdg'

export function GraphicLyrics({
  time,
  session,
  revision
}: {
  time: number
  session: number
  revision: number
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [decoder, setDecoder] = useState<CdgDecoder>()
  const [frame] = useState(() => new ImageData(288, 192))
  useEffect(() => {
    let disposed = false
    void window.light.send({ type: 'lyricGraphic', session, revision }).then((value) => {
      if (disposed || !value || value.length % 32 || /[^A-Za-z0-9+/]/.test(value)) return
      const bytes = atob(value)
      const packets = new Uint8Array(bytes.length)
      for (let i = 0; i < bytes.length; i++) packets[i] = bytes.charCodeAt(i)
      setDecoder(new CdgDecoder(packets))
    })
    return () => {
      disposed = true
    }
  }, [session, revision])
  useEffect(() => {
    if (decoder?.advance(time, frame.data)) canvas.current?.getContext('2d')?.putImageData(frame, 0, 0)
  }, [decoder, time, frame])
  return (
    <div className="words">
      <canvas
        aria-label="CD+G"
        ref={canvas}
        width={288}
        height={192}
        style={{ width: '100%', height: '100%', objectFit: 'contain', imageRendering: 'pixelated' }}
      />
    </div>
  )
}
