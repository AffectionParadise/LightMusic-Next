import type { Shared } from '../../lib/appContract'
import { useState, useEffect } from 'react'
import { media } from '../../audio/audio'
import { streamInfo } from '../../audio/videoStream'
import { active, duration } from '../../../../shared/model'
import { biliQualityNote, biliLevel } from '../../../../shared/bili'
import { sourceName } from '../../../../shared/catalogue'
import { engine } from '../../audio/dsp'
import { Btn } from '../../ui/Btn'
import { Icon, Segments } from '../../ui/Controls'

export function VideoStats({
  s,
  en,
  set,
  first,
  stalls,
  close
}: Pick<Shared, 's' | 'en' | 'set'> & {
  first: { current: number | undefined }
  stalls: { current: number }
  close: () => void
}) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [, tick] = useState(0)
  const [fps, measure] = useState<number>()
  useEffect(() => {
    const source = media
    let origin: { time: number; frames: number } | undefined
    let handle = 0
    const frame: VideoFrameRequestCallback = (now, meta) => {
      if (!source.paused && !source.seeking) {
        if (!origin) origin = { time: now, frames: meta.presentedFrames }
        if (now - origin.time >= 800) {
          const rate = ((meta.presentedFrames - origin.frames) * 1000) / (now - origin.time)
          measure(rate > 0 ? rate : undefined)
          origin = { time: now, frames: meta.presentedFrames }
        }
      }
      handle = source.requestVideoFrameCallback(frame)
    }
    const reset = () => {
      origin = undefined
      measure(undefined)
    }
    const events = ['pause', 'waiting', 'seeking', 'emptied']
    for (const type of events) source.addEventListener(type, reset)
    handle = source.requestVideoFrameCallback(frame)
    const id = setInterval(() => tick((v) => v + 1), 500)
    return () => {
      clearInterval(id)
      source.cancelVideoFrameCallback(handle)
      for (const type of events) source.removeEventListener(type, reset)
    }
  }, [s.session])
  const quality = media.getVideoPlaybackQuality()
  const hls = streamInfo(media)
  const level = hls?.levels[hls.currentLevel]
  const track = active(s)
  const delivery=track?.source==='BI'?s.biliDelivery:undefined
  const qualityNote=delivery?biliQualityNote(delivery,s.prefs.mvQuality,media.videoWidth,media.videoHeight,en):''
  const modes = ['stop', 'repeat', 'next']
  let ahead = 0
  for (let i = 0; i < media.buffered.length; i++) {
    if (media.buffered.start(i) <= media.currentTime && media.currentTime < media.buffered.end(i))
      ahead = media.buffered.end(i) - media.currentTime
  }
  const tracks = Array.from(
    (
      media as HTMLVideoElement & {
        audioTracks?: ArrayLike<{ enabled: boolean; language: string; label: string }>
      }
    ).audioTracks ?? []
  )
  const audio = hls?.audioTracks[hls.audioTrack] ?? tracks.find((a) => a.enabled)
  const captions =
    s.tools?.captionLabels[s.tools.primary] ||
    hls?.subtitleTracks[hls.subtitleTrack]?.name ||
    Array.from(media.textTracks).find((v) => v.mode === 'showing')?.label
  const stage = media.error
    ? [
        cn('媒体异常', 'Media error'),
        cn('请求中断', 'Aborted'),
        cn('网络传输', 'Network'),
        cn('解码', 'Decode'),
        cn('地址或格式', 'URL or format')
      ][media.error.code]
    : s.error ||
      (media.seeking
        ? cn('定位中', 'Seeking')
        : media.readyState < 1
          ? cn('读取元数据', 'Loading metadata')
          : media.readyState < 3 && s.playing
            ? cn('缓冲中', 'Buffering')
            : media.paused
              ? cn('暂停', 'Paused')
              : cn('播放中', 'Playing'))
  const rows = [
    [
      cn('来源', 'Source'),
      track?.source && /^[A-Z]{2}$/.test(track.source) ? sourceName(track.source) : cn('本地', 'Local')
    ],
    [cn('播放管线', 'Pipeline'), delivery?.transport === 'DASH' ? 'DASH · MediaSource' : hls ? 'HLS · MediaSource' : 'HTMLVideoElement'],
    [
      cn('输出偏好', 'Output preference'),
      s.prefs.output === 'browser'
        ? cn('浏览器', 'Browser')
        : s.prefs.output === 'exclusive'
          ? cn('WASAPI 独占', 'WASAPI exclusive')
          : cn('WASAPI 共享', 'WASAPI shared')
    ],
    [cn('当前阶段', 'Stage'), stage],
    [cn('引擎重试', 'Engine retries'), String(engine.attempt)],
    [cn('画质上限', 'Resolution limit'), active(s)?.source ? s.prefs.mvQuality + 'p' : '—'],
    ...(delivery ? [
      [cn('请求档位','Requested tier'),biliLevel(delivery.requested)],
      [cn('返回档位','Returned tier'),delivery.returned?biliLevel(delivery.returned):'—'],
      [delivery.transport === 'DASH' ? cn('DASH 可选档位','DASH tiers') : cn('MP4 可选档位','MP4 tiers'),[...new Set(delivery.available.map(biliLevel))].join(' / ') || '—'],
      [cn('片源尺寸','Source size'),delivery.sourceSize?.join(' × ') || '—'],
      ...(qualityNote?[[cn('画质说明','Quality note'),qualityNote]]:[])
    ]:[]),
    [cn('时长', 'Duration'), duration(media.duration)],
    [
      cn('视频编码', 'Video codec'),
      level?.videoCodec && /^[a-z0-9. -]{1,48}$/i.test(level.videoCodec) ? level.videoCodec : '—'
    ],
    [
      cn('源帧率', 'Source frame rate'),
      level?.frameRate && level.frameRate > 0 ? level.frameRate + ' fps' : '—'
    ],
    [cn('实际绘制帧率', 'Presented frames'), fps && !media.paused ? fps.toFixed(1) + ' fps' : '—'],
    [cn('实际尺寸', 'Decoded size'), media.videoWidth ? media.videoWidth + ' × ' + media.videoHeight : '—'],
    [
      cn('进入画面到首帧', 'View to first frame'),
      first.current === undefined ? '—' : first.current + ' ms'
    ],
    [cn('丢帧 / 总帧', 'Dropped / total'), quality.droppedVideoFrames + ' / ' + quality.totalVideoFrames],
    [cn('前向缓冲', 'Buffered ahead'), ahead.toFixed(1) + ' s'],
    [cn('缓冲次数', 'Buffering events'), String(stalls.current)],
    [cn('音轨数量', 'Audio tracks'), String(hls?.audioTracks.length || tracks.length || '—')],
    [
      cn('音轨', 'Audio'),
      (audio && ('label' in audio ? audio.label || audio.language : audio.name || audio.lang)) ||
        cn('默认', 'Default')
    ],
    [cn('字幕', 'Captions'), captions || '—']
  ]
  return (
    <section
      className="video-stats"
      onKeyDown={(e) => {
        // 从两端离开时先将焦点交还触发器，避免键盘落到浮层遮住的控制栏。
        const edge = e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey &&
          (e.target as HTMLElement).matches(e.shiftKey ? '.row > button' : '.segments > button')
        if (e.key === 'Escape' || edge) {
          e.preventDefault()
          e.stopPropagation()
          close()
        }
      }}
    >
      <div className="row">
        <strong>{cn('播放统计', 'Playback statistics')}</strong>
        <span className="grow" />
        <Btn title={cn('关闭统计', 'Close statistics')} click={close}>
          <Icon name="close" />
        </Btn>
      </div>
      <dl tabIndex={0} aria-label={cn('播放统计明细', 'Playback statistics details')}>
        {rows.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Segments
        label={cn('视频播放模式', 'Video playback mode')}
        items={[cn('停止', 'Stop'), cn('单条循环', 'Repeat'), cn('连续观看', 'Next')]}
        keys={modes}
        value={modes.indexOf(s.prefs.videoMode)}
        change={(i) => set({ videoMode: modes[i] })}
      />
    </section>
  )
}
