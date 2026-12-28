import { useEffect, useState } from 'react'
import { Icon } from '../../ui/Controls'
import { type MusicProps } from './MusicTools'
import { type Track, timestamp } from '../../../../shared/model'

export function Chapters({ t, en, send }: { t: Track; en: boolean; send: MusicProps['send'] }) {
  const [marks, setMarks] = useState<{ time: number; label: string }[]>([])
  useEffect(() => {
    let current = true
    void window.light
      .send({ type: 'musicChapters', id: t.id })
      .then((result) => {
        if (current) setMarks(JSON.parse(result))
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [t.id, t.chapterCount])
  return (
    <details className="music-marks">
      <summary>
        {en ? 'Chapters' : '章节播放'} · {t.chapterCount}
      </summary>
      {marks.map(({ time, label }, i) => (
        <button
          key={i}
          disabled={!!t.missing || time >= t.duration}
          onClick={() => send({ type: 'play', ids: [t.id], position: time })}
        >
          <Icon name="play" />
          {timestamp(time)} · {label}
        </button>
      ))}
    </details>
  )
}
