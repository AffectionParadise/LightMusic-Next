import { AudioLines as ActionAudioLines, Cpu as ActionCpu, ScanText as ActionScanText, Split as ActionSplit } from 'lucide-react'
import { active } from '../../../../shared/model'
import { quickPlaybackRates } from '../../../../shared/playbackTools'
import { media } from '../../audio/audio'
import { streamStatus } from '../../audio/videoStream'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { AudioAnalysis } from '../effects/AudioAnalysis'
import { SettingRow, SettingExplanation } from '../settings/SettingExplanation'
import { ToolHeading } from './ToolHeading'
import type { PlaybackToolAction } from './playbackToolsModel'

function StreamStatus({ en }: { en: boolean }) {
  const stats = streamStatus(media)
  if (!stats) return null
  return (
    <p>
      HLS · {stats.kbps} kb/s · {en ? 'Segment' : '分片'} {stats.ms} ms · {en ? 'Buffer' : '缓冲'}{' '}
      {stats.buffered.toFixed(1)} / {stats.target} s
      {stats.slow && (en ? ' · Slow connection, try a lower quality' : ' · 连续分片加载较慢，建议降低画质')}
    </p>
  )
}

export function PlaybackPreferences({ s, en, send, cmd }: Pick<Shared, 's' | 'en' | 'send'> & {
  cmd: PlaybackToolAction
}) {
  const t = active(s)
  const tools = s.tools
  if (!t || !tools) return null
  const n = tools.notes
  const rates = [0, ...quickPlaybackRates, 2.5, 3]
  // 音效面板可以微调到预设之间，不在选项里的值会被原生下拉框误显示为第一项。
  if (n.speed && !rates.includes(n.speed)) {
    rates.push(n.speed)
    rates.sort((a, b) => a - b)
  }
  const cn = (zh: string, english: string) => en ? english : zh
  return (
    <div className="tool-options">
      <StreamStatus en={en} />
      <section className="tool-section">
        <h3>{cn('播放速度', 'Playback speed')}</h3>
        <SettingRow pref="trackSpeed" title={cn('本曲速度', 'Track speed')} en={en}>
          <select value={n.speed || 0} onChange={(e) => cmd('speed', +e.target.value)}>
            {rates.map((v) => (
              <option key={v} value={v}>
                {v ? v + '×' : cn('跟随全局', 'Default')}
              </option>
            ))}
          </select>
        </SettingRow>
      </section>
      <section className="tool-section">
        <h3>{cn('全局设置', 'Global settings')}</h3>
        <div className="tool-grid">
          <SettingRow
            pref="rememberLongMedia"
            title={cn('记住长节目进度', 'Remember long media')}
            en={en}
          >
            <input
              type="checkbox"
              checked={s.prefs.rememberLongMedia}
              onChange={(e) => send({ type: 'settings', patch: { rememberLongMedia: e.target.checked } })}
            />
          </SettingRow>
          <SettingRow
            pref="privateControls"
            title={cn('隐藏系统媒体信息', 'Hide system metadata')}
            en={en}
          >
            <input
              type="checkbox"
              checked={s.prefs.privateControls}
              onChange={(e) => send({ type: 'settings', patch: { privateControls: e.target.checked } })}
            />
          </SettingRow>
        </div>
      </section>
      {!t.source && !t.video && <AudioAnalysis s={s} en={en} send={send} />}
      {(!t.source || t.video) && (
        <details className="tool-section">
          <summary>{cn('本地转录与分轨', 'Offline tools')}</summary>
          <Reveal>
            {!t.source && !tools.processing && (
              <>
                <ToolHeading
                  pref="speechModel"
                  title={cn('转录模型', 'Transcription model')}
                  en={en}
                />
                <div className="media-actions">
                  <button aria-pressed={!n.speechModel} onClick={() => cmd('speechModel', 0, '')}><Icon name="modelDefaults" size={15} cls="action-symbol" />
                    {cn('环境变量模型', 'Configured model')}
                  </button>
                  {tools.offline?.models?.map((m) =>
                    m.installed ? (
                      <div className="media-actions" key={m.name}>
                        <button
                          aria-pressed={n.speechModel === m.name}
                          onClick={() => cmd('speechModel', 0, m.name)}
                        >
                          <ActionCpu size={15} aria-hidden="true" />
                          {m.name}
                        </button>
                        <button onClick={() => cmd('removeModel', 0, m.name)}><Icon name="modelRemove" size={15} cls="action-symbol" />
                          {cn('移除', 'Remove')} {m.name}
                        </button>
                      </div>
                    ) : (
                      <button key={m.name} onClick={() => cmd('installModel', 0, m.name)}><Icon name="modelInstall" size={15} cls="action-symbol" />
                        {cn('下载', 'Download')} {m.name} · {m.mb} MB
                      </button>
                    )
                  )}
                </div>
                <ToolHeading pref="voiceMode" title={cn('说话人识别', 'Speaker detection')} en={en} />
                <div className="media-actions">
                  {['', 'stereo', 'turns'].map((m, i) => (
                    <button
                      key={m}
                      aria-pressed={(n.voiceMode ?? tools.offline?.mode ?? '') === m}
                      onClick={() => cmd('voiceMode', 0, m)}
                    >
                      {i === 0 ? <ActionAudioLines size={15} aria-hidden="true" /> :
                        i === 1 ? <ActionSplit size={15} aria-hidden="true" /> :
                        <Icon name="voiceTurns" size={15} />}
                      {en
                        ? ['Mono', 'Stereo speakers', 'Turns (TDRZ model)'][i]
                        : ['普通转录', '双声道说话人', '轮次（需 TDRZ 模型）'][i]}
                    </button>
                  ))}
                </div>
              </>
            )}
          </Reveal>
          <ActionSwitch selected={!!tools.processing} className="tool-processing">
            {tools.processing ? (
              <div className="media-actions">
                <span role="status">{tools.processing}</span>
                <button onClick={() => cmd('cancelProcessing')}><Icon name="processingStop" size={15} cls="action-symbol" />{cn('取消处理', 'Cancel')}</button>
              </div>
            ) : (
              <>
                {!t.source && (
                  <>
                    <SettingExplanation
                      pref="speechTranscribe"
                      title="Whisper"
                      en={en}
                      action={
                        <button disabled={!tools.offline?.speech} onClick={() => cmd('speech')}><Icon name="transcribe" size={15} />
                          {cn('语音转录', 'Transcribe')}
                        </button>
                      }
                    />
                    <SettingExplanation
                      pref="speechStems"
                      title="Demucs"
                      en={en}
                      action={
                        <button disabled={!tools.offline?.stems} onClick={() => cmd('stems')}><Icon name="splitStems" size={15} />
                          {cn('导出人声和伴奏', 'Export stems')}
                        </button>
                      }
                    />
                  </>
                )}
                {t.video && (
                  <SettingExplanation
                    pref="speechOcr"
                    title="Tesseract"
                    en={en}
                    action={
                      <button
                        disabled={!tools.offline?.ocr || tools.primary < 0}
                        onClick={() => cmd('ocr')}
                      ><ActionScanText size={15} aria-hidden="true" className="action-symbol" />
                        {cn('位图转文字', 'Bitmap OCR')}
                      </button>
                    }
                  />
                )}
              </>
            )}
          </ActionSwitch>
          <p role="status">
            {tools.result ||
              cn(
                '未配置的工具不可用。安装说明见项目的媒体功能文档。',
                'Unavailable tools need setup. See the media guide.'
              )}
          </p>
        </details>
      )}
    </div>
  )
}
