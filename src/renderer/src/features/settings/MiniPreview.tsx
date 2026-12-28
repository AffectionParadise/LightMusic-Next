import { DisclosureLabel } from '../../ui/Disclosure'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Scan } from 'lucide-react'
import { miniCornerRadius } from '../../../../core/mini'
import { Ambient } from '../../ui/Ambient'
import { currentLine } from '../../../../core/lyrics'
import { active, duration, timestamp, trackByline, type Prefs } from '../../../../shared/model'
import { miniLayout, MiniLines } from '../mini/MiniLines'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { type Controls } from './IslandSettings'

export function MiniPreview({ s, en, time, theme }: Pick<Controls, 's' | 'en' | 'time' | 'theme'>) {
  const p = s.prefs
  const track = active(s)
  const id = track?.id
  const liked = useMemo(
    () => !!id && !!s.lists.find((list) => list.id === 'liked')?.ids.includes(id),
    [s.lists, id]
  )
  const index = track && p.miniLyric ? (s.lines[0]?.time < 0 ? 0 : currentLine(s.lines, time + p.offset)) : -1
  const remaining = track?.video ? p.videoRemaining : p.remaining
  const total = s.duration || track?.duration || 0
  const volume = track?.video && p.separateVideoVolume ? p.videoVolume : p.volume
  const area = useRef<HTMLDivElement>(null)
  const [space, measure] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([item]) => measure(item.contentRect.width))
    observer.observe(area.current!)
    return () => observer.disconnect()
  }, [])
  // 即使预览缩小也与实际迷你栏共用容器断点。
  return (
    <div className="mini-preview">
      <div className="mini-preview-heading">
        <Scan size={14} aria-hidden />
        {en ? 'Preview' : '窗口预览'}
        <span>{p.miniWidth} × 88 px</span>
        {p.miniTop && (
          <span>
            <Icon name="miniPin" size={15} />
            {en ? 'Always on top' : '已置顶'}
          </span>
        )}
      </div>
      <div ref={area} className="mini-preview-fit" aria-hidden="true" inert>
        <div
          className="mini mini-sample"
          style={{ width: p.miniWidth, borderRadius: miniCornerRadius(p.corners), zoom: Math.min(1, (space || 240) / p.miniWidth) }}
        >
          <div className={'mini-strip' + miniLayout(s)}>
            <Ambient s={s} theme={theme} scene="mini" preview />
            <div className="mini-art">
              <img
                className="cover"
                alt=""
                src={track?.cover || fallback}
                onError={(e) => {
                  if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback
                }}
              />
            </div>
            <div className="grow song">
              <strong>{track?.title || 'LightMusic'}</strong>
              <MiniLines s={s} index={index}>{track ? trackByline(track) : en ? 'Select a track' : '选择一首歌曲'}</MiniLines>
            </div>
            <span className={liked ? 'btn on heart-button' : 'btn heart-button'}>
              <Icon name={liked ? 'favorited' : 'favorite'} />
            </span>
            <div className="mini-transport">
              <span className="btn">
                <Icon name="previousSolid" />
              </span>
              <span className="btn play">
                <PlaybackToggleIcon playing={s.playing} />
              </span>
              <span className="btn">
                <Icon name="nextSolid" />
              </span>
            </div>
            <span className="btn">
              <Icon name={p.mute || !volume ? 'mute' : 'volume'} />
            </span>
            <span className="btn">
              <Icon name="queue" />
            </span>
            <span className="btn">
              <Icon name="miniTools" />
            </span>
            <span className="btn mini-expand">
              <Icon name="mainWindow" />
            </span>
            <div className="progress">
              <small>{timestamp(time)}</small>
              <div className="mini-sample-time">
                <div style={{ width: (total ? Math.max(0, Math.min(1, time / total)) * 100 : 0) + '%' }} />
              </div>
              <small>
                {remaining && total ? '−' + timestamp(Math.max(0, total - time)) : duration(total)}
              </small>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function DockPreview({ p, en }: { p: Prefs; en: boolean }) {
  const edge = p.miniEdge
  const free = edge === 'free'
  const pos = p.miniPosition / 10
  const x = free ? 50 : edge === 'left' ? 0 : edge === 'right' ? 100 : pos
  const y = free ? 50 : edge === 'top' ? 0 : edge === 'bottom' ? 100 : pos
  return (
    <div className="mini-docking">
      <div className="mini-screen" aria-hidden>
        <div
          style={{
            width: p.miniWidth / 12 + '%',
            left: x + '%',
            top: y + '%',
            transform: 'translate(-' + x + '%, -' + y + '%)'
          }}
        />
      </div>
      <div>
        <strong>
          <DisclosureLabel
            expanded={!free}
            more={en ? 'Free placement' : '自由摆放'}
            less={en ? 'Docked to screen' : '沿屏幕边缘停靠'}
          />
        </strong>
        <p>
          <DisclosureLabel
            expanded={!free}
            more={en
              ? 'Drag the player to an edge or choose one below. Auto-hide only applies when docked.'
              : '将迷你窗口拖到屏幕边缘，或在下方选择停靠位置。自动收起仅在停靠时生效。'}
            less={en
              ? 'Drag away from the edge to undock. The player stays open where two displays meet.'
              : '拖离边缘即可恢复自由摆放。为避免移入相邻屏幕，窗口在两屏交界处会保持展开。'}
          />
        </p>
      </div>
    </div>
  )
}
