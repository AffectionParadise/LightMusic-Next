import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Ear, Headphones, Speaker } from 'lucide-react'
import { acousticDefaults, earBands, devices } from '../../../../shared/listening'
import type { Shared } from '../../App'
import { previewContext } from '../../audio/audio'
import { Slider } from '../../ui/Inputs'
import { SettingExplanation, SettingRow } from '../settings/SettingExplanation'

type Props = Pick<Shared, 's' | 'en' | 'set'>
const hz = (n: number) => (n >= 1000 ? n / 1000 + 'k' : String(n))

// Play through the selected browser sink, outside the song's EQ and pause
// envelope. Both pulses respect the application's level. Nothing auto-plays.
async function audition(freq: number, right: boolean, db: number, volume: number, signal: AbortSignal) {
  const ctx = previewContext()
  if (!ctx || ctx.state === 'closed') throw Error()
  await ctx.resume()
  if (signal.aborted) return
  const osc = ctx.createOscillator(),
    shape = ctx.createGain(),
    pan = ctx.createStereoPanner()
  pan.pan.value = right ? 1 : -1
  osc.connect(shape).connect(pan).connect(ctx.destination)
  const start = ctx.currentTime + 0.02
  const level = Math.min(1, Math.max(0, volume)) * 0.025
  shape.gain.value = 0
  function pulse(at: number, frequency: number, amplitude: number) {
    osc.frequency.setValueAtTime(frequency, at)
    shape.gain.setValueAtTime(0, at)
    shape.gain.linearRampToValueAtTime(amplitude, at + 0.03)
    shape.gain.setValueAtTime(amplitude, at + 0.31)
    shape.gain.linearRampToValueAtTime(0, at + 0.36)
  }
  pulse(start, 1000, level)
  pulse(start + 0.55, freq, level * 10 ** (db / 20))
  const stop = () => {
    shape.gain.cancelAndHoldAtTime(ctx.currentTime)
    shape.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.012)
    osc.stop(ctx.currentTime + 0.015)
  }
  signal.addEventListener('abort', stop, { once: true })
  await new Promise<void>((done) => {
    osc.onended = () => {
      signal.removeEventListener('abort', stop)
      osc.disconnect()
      shape.disconnect()
      pan.disconnect()
      done()
    }
    osc.start(start)
    osc.stop(start + 0.94)
  })
}

function PersonalCurve({ s, en, set }: Props) {
  const p = s.prefs
  const tr = (a: string, b: string) => (en ? b : a)
  const [draft, edit] = useState<number[]>()
  const [index, choose] = useState(0)
  const [busy, play] = useState(false)
  const [failed, fail] = useState(false)
  const [remove, ask] = useState(false)
  const preview = useRef<AbortController | undefined>(undefined)
  const values = draft ?? p.earCurve
  const right = index >= earBands.length
  const freq = earBands[index % earBands.length]
  const label = (right ? tr('右耳', 'Right') : tr('左耳', 'Left')) + ' · ' + freq + ' Hz'
  const saved = p.earCurve.some(Boolean)
  function stop() {
    preview.current?.abort()
    preview.current = undefined
    play(false)
  }
  useEffect(() => {
    play(false)
    return () => {
      preview.current?.abort()
      preview.current = undefined
    }
  }, [s.playing, p.volume, p.mute, p.device, p.output, s.session, index, draft])
  const blocked = s.playing
    ? tr('请先暂停播放再试听。', 'Pause playback to audition tones.')
    : p.mute || !p.volume
      ? tr('播放器已静音。', 'Player muted.')
      : p.output !== 'browser'
        ? tr(
            '短音试听需使用浏览器输出，手动调节适用于所有输出。',
            'Use browser output for test tones. Manual tuning works on all outputs.'
          )
        : ''
  async function listen() {
    if (busy) {
      stop()
      return
    }
    const request = (preview.current = new AbortController())
    fail(false)
    play(true)
    try {
      await audition(freq, right, values[index], p.volume, request.signal)
    } catch {
      if (!request.signal.aborted) fail(true)
    } finally {
      if (preview.current === request) stop()
    }
  }
  function jump(i: number) {
    stop()
    choose(i)
    fail(false)
  }
  return (
    <section className="fx-module acoustics-personal">
      <div className="fx-heading">
        <Ear size={18} />
        <h3>{tr('个人耳纹', 'Personal tuning')}</h3>
      </div>
      <Reveal>
        {!draft && (
          <SettingRow pref="earEnabled" en={en} title={tr('应用耳纹', 'Apply personal curve')}>
            <input
              type="checkbox"
              checked={p.earEnabled}
              disabled={!saved && !p.earEnabled}
              onChange={(e) => set({ earEnabled: e.target.checked })}
            />
          </SettingRow>
        )}
      </Reveal>
      <SettingExplanation pref="earCurve" en={en} title={tr('左右耳偏好', 'Per-ear preferences')} />
      <div className="ear-chart">
        <span />
        {earBands.map((b) => (
          <small key={b}>{hz(b)}</small>
        ))}
        {[0, 1].map((side) => (
          <div className="ear-row" key={side}>
            <strong>{side ? 'R' : 'L'}</strong>
            {earBands.map((b, j) => {
              const i = side * earBands.length + j
              const value = values[i]
              const valueText = (value > 0 ? '+' : '') + value
              return (
                <button
                  key={b}
                  aria-label={
                    (side ? tr('右耳', 'Right') : tr('左耳', 'Left')) + ' ' + b + ' Hz ' + valueText + ' dB'
                  }
                  aria-pressed={!!draft && index === i}
                  disabled={!draft}
                  onClick={() => jump(i)}
                >
                  <span>{valueText}</span>
                  <i style={{ bottom: 58 + value * 6 + '%' }} />
                </button>
              )
            })}
          </div>
        ))}
      </div>
      <ActionSwitch selected={!!draft} className="ear-mode">
        {draft ? (
          <div className="ear-editor">
            <div className="ear-step">
              <button
                aria-label={tr('上一频段', 'Previous band')}
                disabled={!index}
                onClick={() => jump(index - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <b>{label}</b>
              <small>
                {index + 1} / {values.length}
              </small>
              <button
                aria-label={tr('下一频段', 'Next band')}
                disabled={index === values.length - 1}
                onClick={() => jump(index + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <Slider
              label={tr('偏好增益', 'Preferred gain')}
              min={-4}
              max={4}
              step={0.5}
              value={values[index]}
              unit=" dB"
              signed
              neutral={0}
              change={(n) => edit(values.map((v, i) => (index === i ? n : v)))}
            />
            <p>
              {tr(
                '请佩戴耳机，从较低音量开始。先听 1 kHz 参考音，再听所选频段，按喜好调节。无需追求等响。',
                'Use headphones at low volume. Compare the 1 kHz reference and the selected tone. Adjust to taste.'
              )}
            </p>
            <div className="ear-actions">
              <button className="pill" disabled={!!blocked} onClick={() => void listen()}>
                {busy ? <Icon name="audioCompareStop" size={14} /> : <Icon name="audioCompare" size={14} />}
                {busy ? tr('停止试听', 'Stop') : tr('对比试听', 'Compare tones')}
              </button>
              <button
                className="pill"
                onClick={() => {
                  stop()
                  edit(undefined)
                }}
              >
                <Icon name="cancelEdit" size={15} />
                {tr('取消', 'Cancel')}
              </button>
              <button
                className="studio-done"
                onClick={() => {
                  stop()
                  set({ earCurve: draft, earEnabled: draft.some(Boolean) })
                  edit(undefined)
                }}
              >
                <Icon name="earSave" size={15} />
                {tr('保存耳纹', 'Save curve')}
              </button>
            </div>
            <Reveal>
              {(blocked || failed) && (
                <p role="status">
                  {blocked || tr('试听不可用，请检查音频输出。', 'Unable to play. Check the output.')}
                </p>
              )}
            </Reveal>
          </div>
        ) : (
          <>
            <p>
              {tr(
                '每只耳朵可独立微调六个频段。耳纹只记录你的听感偏好，不用于听力诊断。',
                'Fine-tune six bands per ear. This local profile reflects listening preferences only.'
              )}
            </p>
            <div className="ear-actions">
              {remove ? (
                <>
                  <button className="pill" onClick={() => ask(false)}>
                  <Icon name="cancelEdit" size={15} />
                    {tr('取消', 'Cancel')}
                  </button>
                  <button
                    className="pill"
                    onClick={() => {
                      set({ earEnabled: false, earCurve: acousticDefaults.earCurve })
                      ask(false)
                    }}
                  >
                    <Icon name="earRemove" size={15} />
                  {tr('确认清除耳纹', 'Confirm deletion')}
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="studio-done"
                    onClick={() => {
                      edit([...values])
                      jump(0)
                    }}
                  >
                    <Ear size={16} />
                    {saved ? tr('编辑耳纹', 'Edit curve') : tr('创建耳纹', 'Create curve')}
                  </button>
                  {saved && (
                    <button className="pill" onClick={() => ask(true)}>
                      <Icon name="earRemove" size={15} />
                      {tr('清除耳纹', 'Clear curve')}
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </ActionSwitch>
    </section>
  )
}

export function Acoustics(props: Props) {
  const { s, en, set } = props
  const tr = (a: string, b: string) => (en ? b : a)
  const current = devices.find((d) => d.id === s.prefs.deviceVoice) ?? devices[0]
  return (
    <div className="studio-grid acoustics">
      <section className="fx-module">
        <div className="fx-heading">
          <Headphones size={18} />
          <h3>{tr('设备调音', 'Device voicing')}</h3>
          <button
            aria-label={tr('重置设备调音', 'Reset device voicing')}
            onClick={() => set({ deviceVoice: 'flat' })}
          >
            <Icon name="deviceReset" size={16} />
          </button>
        </div>
        <SettingExplanation
          pref="deviceVoice"
          en={en}
          title={tr('当前', 'Current') + ' · ' + (en ? current.en : current.zh)}
        />
        {(['headphones', 'speakers'] as const).map((group) => (
          <div className="voice-group" key={group}>
            <h4>
              {group === 'headphones' ? (
                <>
                  <Headphones size={16} />
                  {tr('耳机', 'Headphones')}
                </>
              ) : (
                <>
                  <Speaker size={16} />
                  {tr('音箱', 'Speakers')}
                </>
              )}
            </h4>
            {devices
              .filter((d) => d.group === group)
              .map((d) => (
                <button
                  key={d.id}
                  aria-pressed={d === current}
                  onClick={() => set({ deviceVoice: current === d ? 'flat' : d.id })}
                >
                  {en ? d.en : d.zh}
                  <svg viewBox="0 0 90 24" aria-hidden>
                    <path d="M0 12H90" opacity=".25" />
                    <polyline points={d.tone.map((v, i) => i * 18 + ',' + (12 - v * 4)).join(' ')} />
                  </svg>
                  {d === current ? <Check size={16} /> : <span />}
                </button>
              ))}
          </div>
        ))}
        <p>
          {tr(
            '通用曲线，可与耳纹叠加。再次点击所选设备恢复原始响应。设备和耳纹独立于音乐预设。',
            'General curves layer with personal tuning. Select again for neutral. Both stay independent of music presets.'
          )}
        </p>
      </section>
      <PersonalCurve {...props} />
    </div>
  )
}
