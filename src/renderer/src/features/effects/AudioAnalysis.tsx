import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { Square as StopAnalysis, Disc3 as ActionDisc3 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { PlaybackNotes } from '../../../../shared/playbackTools'
import type { Shared } from '../../lib/appContract'
import { active } from '../../../../shared/model'
import { albumMembers } from '../../../../shared/albumAnalysis'
import { targetGain, integratedLoudness } from '../../../../core/loudness'
import { ToolHeading } from '../player/ToolHeading'
import { helpTip } from '../settings/settingHelp'

export function AudioAnalysis({ s, en, send }: Pick<Shared, 's' | 'en' | 'send'>) {
  const track = active(s)!
  const [progress, update] = useState('')
  const members = albumMembers(track, s.tracks)
  const [busy, wait] = useState(false)
  const [error, message] = useState('')
  const current = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => current.current?.abort(), [s.session])
  const cn = (a: string, b: string) => (en ? b : a)
  const notes = s.tools!.notes
  const meter = notes.measurement
  const album = notes.albumAnalysis
  async function analyse(whole = false) {
    const controller = (current.current = new AbortController())
    const { signal } = controller
    wait(true)
    message('')
    let worker: Worker | undefined
    try {
      const ids = whole ? members : [track.id]
      let peak = -Infinity
      const powers: number[] = []
      for (const [index, id] of ids.entries()) {
        signal.throwIfAborted()
        const item = s.tracks[id]
        if (whole) update(index + 1 + ' / ' + ids.length)
        if (!item.duration || item.duration > 900 || (item.channels && item.channels > 2)) throw Error()
        const r = await fetch('light://media/' + id + '?session=' + s.session, { signal })
        if (!r.ok || !r.body || Number(r.headers.get('content-length')) > 128 * 1024 * 1024) throw Error()
        const reader = r.body.getReader()
        const parts: Uint8Array<ArrayBuffer>[] = []
        let bytes = 0
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          if ((bytes += value.length) > 128 * 1024 * 1024) {
            await reader.cancel()
            throw Error()
          }
          parts.push(value as Uint8Array<ArrayBuffer>)
        }
        const decoded = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(
          await new Blob(parts).arrayBuffer()
        )
        signal.throwIfAborted()
        if (decoded.numberOfChannels > 2 || decoded.duration > 900) throw Error()
        const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) =>
          decoded.getChannelData(i)
        )
        worker = new Worker(new URL('../../audio/meter.worker.ts', import.meta.url), { type: 'module' })
        const result = await new Promise<NonNullable<PlaybackNotes['measurement']> & { blocks: number[] }>(
          (ok, fail) => {
            const cancel = () => fail(Error())
            signal.addEventListener('abort', cancel, { once: true })
            worker!.onerror = fail
            worker!.onmessage = (e) => {
              signal.removeEventListener('abort', cancel)
              ok(e.data)
            }
            worker!.postMessage(
              channels,
              channels.map((c) => c.buffer)
            )
          }
        )
        if (!result) throw Error()
        signal.throwIfAborted()
        worker.terminate()
        const { blocks, ...meter } = result
        if (whole) {
          for (const block of blocks) powers.push(block)
          peak = Math.max(peak, meter.peak)
        } else send({ type: 'measurement', session: s.session, ...meter })
      }
      if (whole)
        send({
          type: 'albumMeasurement',
          session: s.session,
          members: ids,
          lufs: integratedLoudness(powers),
          peak
        })
    } catch {
      if (!signal.aborted)
        message(
          cn(
            '未能分析。请使用 0.4 秒至 15 分钟、128 MiB 以内的本地单声道或双声道文件。',
            'Use a local mono or stereo file, 0.4 seconds to 15 minutes, up to 128 MiB.'
          )
        )
    } finally {
      worker?.terminate()
      update('')
      wait(false)
    }
  }
  return (
    <section className="tool-section">
      <ToolHeading pref="trackAnalysis" title={cn('响度与波形', 'Loudness and waveform')} en={en} />
      <div className="media-actions">
        <button onClick={() => (busy ? current.current?.abort() : void analyse())}>
          {busy
            ? <StopAnalysis size={15} aria-hidden="true" className="action-symbol" />
            : <Icon name="analyzeTrack" size={15} cls="action-symbol" />}
          {busy ? cn('取消分析', 'Cancel') : cn('分析响度与波形', 'Analyze loudness')}
        </button>
        {!!members.length && (
          <button {...helpTip('albumAnalysis', en)} disabled={busy} onClick={() => void analyse(true)}><ActionDisc3 size={15} aria-hidden="true" className="action-symbol" />
            {cn('测量同艺人专辑', 'Analyze artist album')} · {members.length}
          </button>
        )}
        {progress && <span role="status">{progress}</span>}
        {meter && (
          <button
            onClick={() => send({ type: 'playbackTools', session: s.session, action: 'clearMeasurement' })}
          ><Icon name="analysisRemove" size={15} cls="action-symbol" />
            {cn('删除分析结果', 'Delete analysis')}
          </button>
        )}
        {meter && (
          <span>
            {meter.bpm && meter.bpm + ' BPM · '}
            {meter.musicalKey && meter.musicalKey + ' · '}
            {meter.lufs} LUFS · {meter.peak} dBTP {cn('（估算）', '(estimated)')}
          </span>
        )}
      </div>
      <Reveal>
        {album && (
          <>
            <ToolHeading pref="albumTarget" title={cn('专辑目标响度', 'Album target')} en={en} />
            <div className="media-actions">
              <span>
                {cn('专辑', 'Album')} · {album.count} · {album.lufs} LUFS · {album.peak} dBTP{' '}
                {album.target ? targetGain(album, album.target).toFixed(1) + ' dB' : ''}
              </span>
              {[-14, -16, -18, -23, 0].map((value) => (
                <button
                  key={value}
                  aria-pressed={(album.target ?? 0) === value}
                  onClick={() =>
                    send({ type: 'playbackTools', session: s.session, action: 'albumTarget', value })
                  }
                >
                  {value
                    ? cn('全专辑 ', 'Album ') + value + ' LUFS'
                    : cn('恢复单曲设置', 'Use track settings')}
                </button>
              ))}
              <button
                {...helpTip('albumAnalysis', en)}
                onClick={() =>
                  send({ type: 'playbackTools', session: s.session, action: 'clearAlbumAnalysis' })
                }
              ><Icon name="albumAnalysisRemove" size={15} cls="action-symbol" />
                {cn('删除专辑分析', 'Remove album analysis')}
              </button>
            </div>
          </>
        )}
      </Reveal>
      <Reveal>{error && <p role="alert">{error}</p>}</Reveal>
      <Reveal>
        {meter && (
          <>
            <button
              className="tool-wave"
              aria-label={cn('按波形跳转', 'Seek waveform')}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                const ratio = e.detail ? (e.clientX - rect.left) / rect.width : 0.5
                send({ type: 'seek', time: ratio * s.duration, session: s.session })
              }}
            >
              {meter.wave.map((value, i) => (
                <i key={i} style={{ height: Math.max(3, value) + '%' }} />
              ))}
            </button>
            <ToolHeading pref="trackTarget" title={cn('单曲目标响度', 'Track target')} en={en} />
            <div className="media-actions">
              {[-14, -16, -18, -23, 0].map((db) => (
                <button
                  key={db}
                  disabled={!!album?.target}
                  aria-pressed={!album?.target && (notes.target || 0) === db}
                  onClick={() =>
                    send({ type: 'playbackTools', session: s.session, action: 'loudness', value: db })
                  }
                >
                  {db ? db + ' LUFS' : cn('跟随全局', 'Default')}
                </button>
              ))}
            </div>
            <Reveal>
              {album?.target ? (
                <p>{cn('专辑增益优先。', 'Album adjustment is active.')}</p>
              ) : notes.target ? (
                <p>
                  {cn('单曲增益 ', 'Track gain ')}
                  {targetGain(meter, notes.target).toFixed(1)} dB
                </p>
              ) : null}
            </Reveal>
          </>
        )}
      </Reveal>
    </section>
  )
}
