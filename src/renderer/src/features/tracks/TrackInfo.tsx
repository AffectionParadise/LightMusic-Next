import { BusyIcon } from '../../ui/BusyIcon'
import { useOverflowHint } from '../../ui/Tooltip'
import { tileCover } from '../../../../shared/picture'
import { imageAction } from '../../ui/ResourceTools'
import { NetEasePanel } from './NetEaseInfo'
import { PlayCount } from './PlayCount'
import { mediaTitle } from './mediaTitle'
import { outputPresentation, streamFormat } from '../../../../shared/streamFormat'
import { settingHelp } from '../settings/settingHelp'
import { ChevronDown, Headphones } from 'lucide-react'
import { Icon } from '../../ui/Controls'
import { sourceName } from '../../../../shared/catalogue'
import { active, duration, timestamp, trackByline } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { engine } from '../../audio/dsp'
import { Slider } from '../../ui/Inputs'
import { EmptyState } from '../../ui/EmptyState'
import { SourceBadge, QualityBadge } from './TrackBadges'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './trackInfo.css'
import { TrackLinks } from './TrackLinks'

type Props = Pick<Shared, 's' | 'en' | 'set' | 'send' | 'open'> & { time: number }

export function TrackInfo({ s, en, send, set, time, open }: Props) {
  const t = active(s)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const title = t ? mediaTitle(t.title, en, t.video) : ''
  const titleHint = useOverflowHint(title)
  if (!t)
    return (
      <EmptyState
        compact
        icon={Headphones}
        title={cn('当前没有播放的曲目', 'No track selected')}
        description={cn('播放一首歌曲后，这里会显示音频与来源信息。', 'Play a track to see its audio and source details here.')}
      />
    )
  const total = s.duration || t.duration
  const stream = streamFormat(s, s.actualRecording || t, en)
  const origin = t.source
  const source = s.embeddedSource || s.actualSource || origin
  const quality = s.actualQuality?.split(' · ') || []
  // 在线曲目格式字段中的音源代码不能当作编码格式。
  const format = origin
    ? quality.find((part) => !part.includes('kbps'))
    : t.format.replace(/^\./, '').toUpperCase()
  const rate =
    quality.find((part) => part.includes('kbps')) ||
    (t.bitrate ? Math.round(t.bitrate / 1000) + ' kbps' : '')
  const { mode, info, warning, provider } = outputPresentation(s, en)
  const plays = t.plays ?? t.videoPlays
  const metrics = [
    [cn('采样率', 'Sample rate'), t.sampleRate && t.sampleRate / 1000 + ' kHz'],
    [cn('位深', 'Bit depth'), t.bitDepth && t.bitDepth + ' bit'],
    [cn('码率', 'Bitrate'), rate],
    [
      cn('声道', 'Channels'),
      t.channels === 2
        ? cn('立体声', 'Stereo')
        : t.channels === 1
          ? cn('单声道', 'Mono')
          : t.channels && t.channels + ' ch'
    ],
    [
      cn('文件大小', 'File size'),
      t.bytes &&
        (t.bytes < 1048576 ? Math.ceil(t.bytes / 1024) + ' KiB' : (t.bytes / 1048576).toFixed(1) + ' MiB')
    ]
  ].filter(([, value]) => value)
  const by = trackByline(t)
  const states: Record<string, string> = {
    active: '运行中',
    loading: '加载中',
    failed: '启动失败',
    unavailable: '不可用'
  }
  return (
    <div className="track-info">
      <div className="info-record">
        <img
          {...imageAction(t.cover, title, en)}
          src={tileCover(t.cover) || fallback}
          alt=""
          onError={(e) => {
            if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback
          }}
        />
        <div>
          <h3 ref={titleHint}>{title}</h3>
          {by && <p className="credit-line">
            <TrackLinks track={t} en={en} navigate={(_, slot) =>
              send({ type: 'trackCredit', id: t.id, session: s.session, slot })} />
          </p>}
          {(plays != null || t.videoPublished) && (
            <div className="info-audience">
              <PlayCount value={plays} en={en} video={t.video} exact />
              {t.videoPublished && (
                <span>
                  {cn('发行于 ', 'Published ')}
                  {t.videoPublished}
                </span>
              )}
            </div>
          )}
          <div className="info-time">
            <time>{timestamp(time)}</time>
            <progress
              aria-label={cn('播放进度', 'Playback progress')}
              value={total > 0 ? time / total : 0}
              max={1}
            />
            <time>{duration(total)}</time>
          </div>
        </div>
      </div>
      <section className="info-media" aria-label={cn('媒体参数', 'Media properties')}>
        <div className="info-origin">
          <SourceBadge source={source} en={en} />
          <QualityBadge track={t} quality={s.actualQuality} en={en} />
          <strong>{source ? sourceName(source) : cn('本地文件', 'Local file')}</strong>
          {format && <b>{format}</b>}
          {!origin ? (
            <button onClick={() => send({ type: 'reveal', id: t.id })}>
              <Icon name="locateFile" />
              {cn('打开所在位置', 'Show in folder')}
            </button>
          ) : (
            !t.video && (
              <button onClick={() => open('sourceChoice')}>
                <Icon name="sourceSwitch" />
                {cn('手动换源', 'Switch source')}
              </button>
            )
          )}
        </div>
        {!!metrics.length && (
          <dl className="info-specs">
            {metrics.map(([label, value]) => (
              <div key={String(label)}>
                <dt>{String(label)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <NetEasePanel key={t.id} track={t} en={en} send={send} />
      <details className="info-output">
        <summary>
          <Headphones />
          {cn('播放与输出', 'Playback and output')}
          <span>{mode}</span>
          <ChevronDown />
        </summary>
        <dl>
          {t.filename && (
            <div className="info-long">
              <dt>{cn('文件名', 'File name')}</dt>
              <dd>{t.filename}</dd>
            </div>
          )}
          {s.lxPlayback && (
            <div className="info-long">
              <dt>{cn('LX 解析', 'LX resolution')}</dt>
              <dd>
                {s.lxPlayback.name} · {s.lxPlayback.httpStatus && 'HTTP ' + s.lxPlayback.httpStatus + ' · '}
                {s.lxPlayback.used
                  ? cn('正在使用此音源', 'Using this source')
                  : cn('已回退至内置音源', 'Using built-in fallback')}
              </dd>
            </div>
          )}
          {origin && origin !== source && (
            <div>
              <dt>{cn('原音源', 'Original source')}</dt>
              <dd>{sourceName(origin)}</dd>
            </div>
          )}
          {(provider || warning) && (
            <div className="info-long">
              <dt>{cn('当前输出', 'Current output')}</dt>
              <dd>{provider || warning}</dd>
            </div>
          )}
          {info && (
            <div className="info-long">
              <dt>{cn('协商流格式', 'Negotiated stream')}</dt>
              <dd>{[info, stream].filter(Boolean).join(' · ')}</dd>
            </div>
          )}
          <div>
            <dt>Web Audio</dt>
            <dd>{!provider && engine.sampleRate ? engine.sampleRate / 1000 + ' kHz' : '—'}</dd>
          </div>
          <div>
            <dt>{cn('处理延迟估计', 'Est. processing delay')}</dt>
            <dd>{!provider && engine.latency ? Math.round(1000 * engine.latency) + ' ms' : '—'}</dd>
          </div>
          <div>
            <dt>DSP</dt>
            <dd>{!provider && engine.state === 'loading' && <BusyIcon />}
              {provider ? cn('已旁路', 'Bypassed') : en ? engine.state : states[engine.state] || engine.state}</dd>
          </div>
          {t.replayGain != null && (
            <div>
              <dt>ReplayGain</dt>
              <dd>{t.replayGain} dB</dd>
            </div>
          )}
          <div>
            <dt>{cn('已缓冲', 'Buffered')}</dt>
            <dd>{engine.buffered.toFixed(1)} s</dd>
          </div>
          <div>
            <dt>{cn('重试次数', 'Retries')}</dt>
            <dd>{engine.attempt}</dd>
          </div>
        </dl>
      </details>
      <div className="info-sync" data-tip={settingHelp('offset', en)}>
        <Icon name="lyricTiming" />
        <Slider
          label={cn('歌词偏移', 'Lyric offset')}
          min={-10}
          max={10}
          step={0.1}
          neutral={0}
          unit=" s"
          value={s.prefs.offset}
          change={(offset) => set({ offset })}
        />
        <button
          data-tip={cn('重置偏移', 'Reset offset')}
          aria-label={cn('重置偏移', 'Reset offset')}
          disabled={!s.prefs.offset}
          onClick={() => set({ offset: 0 })}
        >
          <Icon name="lyricReset" />
        </button>
      </div>
    </div>
  )
}
