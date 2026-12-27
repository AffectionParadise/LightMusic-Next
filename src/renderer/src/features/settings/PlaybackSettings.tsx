import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { mixEvents } from '../../audio/mixEvents'
import { gainMeter } from '../../audio/gainMeter'
import { AudioLines, ChevronRight, Headphones, RadioTower } from 'lucide-react'
import { active, type State, type Prefs } from '../../../../shared/model'
import { mixPlan, playbackGain } from '../../../../core/playbackControl'
import { transitionGains } from '../../../../core/transition'
import { SegmentSetting } from '../../ui/Controls'
import { selectedMixDevice, validMixMirror } from '../../../../core/autoMix'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import type { SectionRequest, SettingSection, SettingsTab } from './SettingsPanel'
import './playback.css'

type Controls = {
  s: State
  en: boolean
  go: (tab: SettingsTab, target?: SectionRequest) => void
  set: (patch: Partial<Prefs>) => void
  check: (key: keyof Prefs, label: string) => ReactNode
  range: (key: keyof Prefs, label: string, min: number, max: number, step?: number) => ReactNode
  segmented: (key: keyof Prefs, label: string, options: string[][]) => ReactNode
}

function OutputSummary({ s, en, go }: Pick<Controls, 's' | 'en' | 'go'>) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs
  const fallback = s.outputFallback || s.deviceMissing
  const mode =
    fallback || p.output === 'browser'
      ? cn('系统共享', 'System shared')
      : p.output === 'exclusive'
        ? cn('WASAPI 独占', 'WASAPI exclusive')
        : cn('WASAPI 共享', 'WASAPI shared')
  return (
    <div className="playback-route">
      <Headphones size={22} aria-hidden />
      <div>
        <strong>{mode}</strong>
        <small>
          {fallback
            ? cn('所选设备不可用，暂用默认输出', 'Selected device unavailable, using default output')
            : s.outputInfo || cn('设备、采样率与输出模式', 'Device, sample rate and output mode')}
        </small>
      </div>
      <button className="pill" onClick={() => go('output')}>
        {cn('音频输出', 'Audio output')}
        <ChevronRight size={14} aria-hidden />
      </button>
      <button className="pill" onClick={() => go('engine')}>
        <Icon name="engineSettings" size={15} />
        {cn('引擎诊断', 'Diagnostics')}
      </button>
    </div>
  )
}

function BlendPreview({ s, en }: Pick<Controls, 's' | 'en'>) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs
  const current = active(s)
  const next = s.next ? s.tracks[s.next] : undefined
  const bpm = s.tools?.notes.measurement?.bpm ?? current?.bpm
  const adaptive = mixPlan(
    { transition: p.transition, speed: p.speed, crossfadeSeconds: p.crossfadeSeconds, adaptiveMix: true },
    bpm,
    next?.bpm
  )
  const { seconds, bars } = p.adaptiveMix ? adaptive : { seconds: p.crossfadeSeconds, bars: 0 }
  const power = p.crossfadeCurve === 'power'
  const curves = Array.from({ length: 41 }, (_, i) => transitionGains(i / 40, power))
  const unavailable =
    current?.video ||
    next?.video ||
    next?.missing ||
    s.tools?.b != null ||
    s.tools?.stopAt != null ||
    s.tools?.notes.speed ||
    s.mePlayback
  return (
    <div className="blend-preview">
      <svg viewBox="0 0 240 52" preserveAspectRatio="none" aria-hidden>
        <path className="blend-grid" d="M0 26H240 M60 2V50 M120 2V50 M180 2V50" />
        {[0, 1].map((n) => (
          <polyline key={n} points={curves.map((pair, i) => i * 6 + ',' + (49 - pair[n] * 46)).join(' ')} />
        ))}
      </svg>
      <div>
        <strong>
          {bars
            ? cn(bars + ' 小节', bars + (bars === 1 ? ' bar' : ' bars'))
            : cn('固定时长', 'Fixed length')}
          {' · '}
          {+seconds.toFixed(2)} s
        </strong>
        <small className="blend-hint">
          {unavailable ? (
            cn('当前播放条件不支持重叠', 'Overlap unavailable for this playback')
          ) : (
            <DisclosureLabel
              expanded={p.adaptiveMix}
              more={cn('曲目过短或缓冲不足时缩短衔接', 'Short tracks or limited buffers reduce the overlap')}
              less={
                adaptive.bars
                  ? Math.round(bpm!) + ' → ' + Math.round(next!.bpm!) + ' BPM'
                  : cn(
                      '缺少节奏数据或时长不足，使用固定时长',
                      'Fixed length when tempo or time is insufficient'
                    )
              }
            />
          )}
        </small>
      </div>
    </div>
  )
}

function AutoMixPanel({
  s,
  en,
  segmented,
  range,
  set,
  check
}: Pick<Controls, 's' | 'en' | 'segmented' | 'range' | 'check' | 'set'>) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs,
    view = s.autoMix,
    plan = view?.plan
  const recent = useSyncExternalStore(mixEvents.subscribe, mixEvents.get)
  const preview = useRef<HTMLDivElement>(null)
  // Reanalysis temporarily drops the plan and trace. Keep only the last measured
  // size for this track pair, never the previous analysis or its accessible text.
  useLayoutEffect(() => {
    const el = preview.current
    if (!el || view?.session == null) return
    const observer = new ResizeObserver(([entry]) => {
      if (el.getAttribute('aria-busy') === 'true') return
      el.style.setProperty('--mix-preview-size', entry.borderBoxSize[0].blockSize + 'px')
    })
    observer.observe(el, { box: 'border-box' })
    return () => {
      observer.disconnect()
      el.style.removeProperty('--mix-preview-size')
    }
  }, [view?.session, view?.key, en])
  const strategy = {
    gapless: cn('专辑无缝', 'Album gapless'),
    beat: cn('节拍同步', 'Beat match'),
    bars: cn('小节滤波', 'Bar sweep'),
    beats: cn('短拍滤波', 'Beat sweep'),
    playOut: cn('自然收尾', 'Natural ending'),
    reverb: cn('混响收尾', 'Reverb tail'),
    crossfade: cn('交叉淡化', 'Crossfade')
  }
  const message = !view
    ? cn('播放时将在这里显示与下一曲的衔接方案', 'Play a track with another queued to preview the mix')
    : view.status === 'analyzing'
      ? cn('正在等待完整音频并分析首尾…', 'Waiting for complete audio and analyzing both tracks…')
      : plan
        ? strategy[plan.kind]
        : view.status === 'preloadFailed'
          ? cn('下一曲预读失败，本次无法混音', 'Could not preload the next track for this mix')
          : view.status === 'late'
            ? cn('已过混入点，按剩余时长衔接', 'Entry passed, using remaining time')
            : view.status === 'unsupported'
              ? cn('当前曲目或播放模式不支持分析', 'Analysis unavailable for this track or mode')
              : cn('音频不足，尝试普通交叉淡化', 'Insufficient audio for analysis, trying crossfade')
  const [folderError, setFolderError] = useState(false)
  const choose = async (action: 'choose' | 'default' | 'copy') => {
    const result = await window.light.send({ type: 'mixModels', action })
    setFolderError(result === 'error')
  }
  const install = s.mixInstall
  const [fileError, setFileError] = useState(false)
  const modelAction = async (action: 'get' | 'trash', model: 0 | 1 | 2 | 4 | 5) => {
    setFileError((await window.light.send({ type: 'mixFile', action, model })) === 'error')
  }
  const [address, setAddress] = useState('')
  const download = (action: 'download' | 'import' | 'cancel') =>
    void window.light.send({ type: 'mixModels', action })
  const adapters = s.mixDevices ?? [],
    best = selectedMixDevice(adapters, ''),
    saved = selectedMixDevice(adapters, p.mixAdapter)
  const neural = p.mixStems && p.mixNeural
  const analysisModels = [p.mixBeatModel, p.mixKeyModel, p.mixVocalModel].filter(Boolean).length
  const selected = analysisModels + Number(neural)
  return (
    <>
      <div className="blend-preview automix-preview">
        <Icon name="autoMix" size={26} />
        <div role="status" ref={preview} aria-busy={view?.status === 'analyzing'}>
          <strong>{message}</strong>
          {plan && plan.seconds > 0 && (
            <small>
              {cn('本曲', 'Exit')} {plan.exit.toFixed(1)} s · {cn('下一曲', 'Entry')}{' '}
              {plan.entry.toFixed(1)} s · {cn('重叠', 'Overlap')} {plan.seconds.toFixed(1)} s
            </small>
          )}
          {view?.bpm?.every((v) => v > 0) && (
            <small>
              {view.bpm.map((v) => v.toFixed(1)).join(' → ')} BPM{' '}
              {plan && plan.rate !== 1 ? ' · ' + (plan.rate * 100).toFixed(1) + '%' : ''}
            </small>
          )}
          {recent && (
            <small>
              {cn('最近执行', 'Last run')} ·{' '}
              {
                {
                  plain: cn('双路原曲', 'Full mix'),
                  stems: cn('实时分轨', 'Live stems'),
                  neural: cn('分轨 · HTDemucs', 'Stems · HTDemucs'),
                  mdx: cn('分轨 · MDX-Net', 'Stems · MDX-Net'),
                  worklet: cn('分轨不可用，已保留原曲', 'Stems unavailable, full mix retained'),
                  buffer: cn('缓冲不足，已回退', 'Insufficient buffer, fallback'),
                  late: cn('错过混出点', 'Missed start'),
                  start: cn('下一曲起播超时', 'Start timeout'),
                  stalled: cn('下一曲停滞', 'Incoming track stalled'),
                  unconfirmed: cn('接管未确认', 'Handover not confirmed'),
                  cancelled: cn('已取消', 'Cancelled'),
                  decode: cn('解码中断', 'Decoder interrupted')
                }[recent]
              }
            </small>
          )}
          {view?.trace && (
            <small>
              {cn('候选', 'Candidates')} {view.trace.tried}
              {view.trace.sync &&
                ' · ' +
                  {
                    tempo: cn('节拍证据不足', 'Uncertain tempo'),
                    deviation: cn('超出变速限制', 'Tempo outside limit'),
                    grid: cn('无合适的对拍窗口', 'No suitable beat window')
                  }[view.trace.sync]}
              {view.trace.top
                .map((item) => ' · ' + strategy[item.kind] + ' ' + item.score.toFixed(1))
                .join('')}
            </small>
          )}
          {view?.trace && Object.keys(view.trace.rejected).length > 0 && (
            <small>
              {cn('淘汰原因', 'Rejected')}
              {Object.entries(view.trace.rejected)
                .sort((a, b) => b[1] - a[1])
                .map(
                  ([key, count]) =>
                    ' · ' +
                    (
                      {
                        signal: cn('有效音频不足', 'Insufficient audio'),
                        window: cn('时间窗口', 'Window'),
                        silence: cn('静音', 'Silence'),
                        grid: cn('拍点偏差', 'Beat drift'),
                        protection: cn('保护尾段', 'Ending protection'),
                        voices: cn('人声截断或冲突', 'Vocal cut or overlap'),
                        collision: cn('可避免的重唱', 'Avoidable overlap')
                      } as Record<string, string>
                    )[key] +
                    ' ' +
                    count
                )
                .join('')}
            </small>
          )}
        </div>
      </div>
      {segmented('mixStyle', cn('混音风格', 'Mix style'), [
        ['natural', cn('自然', 'Natural')],
        ['balanced', cn('均衡', 'Balanced')],
        ['dj', 'DJ']
      ])}
      {range('mixMax', cn('最长重叠（秒）', 'Maximum overlap (s)'), 8, 60)}
      {range('crossfadeSeconds', cn('回退淡化（秒）', 'Fallback fade (s)'), 1, 12)}
      {check('mixStretch', cn('保持音调对拍', 'Match tempo, preserve pitch'))}
      <Reveal>{p.mixStretch && range('mixDeviation', cn('最大变速幅度（%）', 'Tempo tolerance (%)'), 1, 12)}</Reveal>
      <Reveal>{p.mixStretch && check('mixGlide', cn('平滑过渡到下一曲速度', 'Glide to the next tempo'))}</Reveal>
      {check(
        'mixStems',
        cn('分轨混音 · 人声、鼓点、低频与伴奏', 'Stem mixing · vocals, drums, bass and backing')
      )}
      <Reveal>
        {p.mixStems && range('mixRoll', cn('换鼓滚奏强度（%）', 'Drum roll intensity (%)'), 0, 100)}
      </Reveal>
      <Reveal>
        {p.mixStems &&
          check('mixNeural', cn('HTDemucs · 神经网络分轨（WebGPU）', 'HTDemucs · Neural stems (WebGPU)'))}
      </Reveal>
      <Reveal>
        {neural &&
          check(
            'mixNeuralAuto',
            cn('缺少 HTDemucs 时自动下载（91.84 MB）', 'Download missing HTDemucs automatically (91.84 MB)')
          )}
      </Reveal>
      {check('mixVocals', cn('避开人声重叠', 'Avoid overlapping vocals'))}
      {check('mixProtect', cn('保护末段副歌', 'Protect the last chorus'))}
      {check('mixAlbum', cn('同专辑连续播放', 'Preserve album transitions'))}
      {check('mixSkipIntro', cn('允许跳过部分前奏', 'Allow intro trims'))}
      {check('mixBass', cn('交接低频与滤波扫频', 'Bass swap and filter sweeps'))}
      {check('mixLevel', cn('衔接响度匹配', 'Match transition levels'))}
      {check('mixTail', cn('延迟与混响尾音', 'Delay and reverb tails'))}
      <div className="playback-route">
        <div>
          <strong>{cn('本地模型 · 可选', 'Optional local models')}</strong>
          <small>
            {cn(
              '按需放入模型文件。校验或推理失败时继续使用内置分析。',
              'Add local model files as needed. Built-in analysis remains available if validation or inference fails.'
            )}
          </small>
        </div>
        <button
          className="pill"
          disabled={install?.state === 'downloading'}
          onClick={() => download('import')}
        >
          {cn('导入文件', 'Import files')}
        </button>
        <button className="pill" onClick={() => void window.light.send({ type: 'openMixModels' })}>
          <Icon name="mixModels" size={16} />
          {cn('模型目录', 'Model folder')}
        </button>
      </div>
      <div className="playback-route">
        <div>
          <strong>{s.mixFolder || cn('默认模型目录', 'Default model folder')}</strong>
          <small>
            {folderError
              ? cn(
                  '无法使用该文件夹，请选择本地目录',
                  'Choose a local directory with read and write access'
                )
              : cn('切换目录会保留原文件。', 'Switching folders keeps existing files.')}
          </small>
        </div>
        <button
          className="pill"
          disabled={install?.state === 'downloading'}
          onClick={() => void choose('choose')}
        >
          {cn('选择目录', 'Choose folder')}
        </button>
        {s.mixFiles?.some((n) => n > 0) && (
          <button
            className="pill"
            disabled={install?.state === 'downloading'}
            onClick={() => void choose('copy')}
          >
            {cn('复制并切换目录', 'Copy and switch folder')}
          </button>
        )}
        {s.mixFolder && (
          <button
            className="pill"
            disabled={install?.state === 'downloading'}
            onClick={() => void choose('default')}
          >
            {cn('恢复默认', 'Use default')}
          </button>
        )}
      </div>
      {check('mixSuspend', cn('暂停模型推理', 'Suspend model inference'))}
      {check('mixBeatModel', cn('Beat This! · 节拍', 'Beat This! · Beats'))}
      {check('mixGpu', cn('GPU 加速 · Beat This!', 'GPU acceleration · Beat This!'))}
      <Reveal>
        {p.mixGpu && (
          <SettingRow pref="mixAdapter" title={cn('GPU 适配器', 'GPU adapter')} en={en}>
            <select
              value={p.mixAdapter}
              onChange={(e) => set({ mixAdapter: e.currentTarget.value })}
              disabled={!adapters.length && !p.mixAdapter}
            >
              <option value="">
                {cn('自动选择', 'Automatic')} ·{' '}
                {best?.name || cn('无可用设备，使用 CPU', 'No adapter, using CPU')}
              </option>
              {p.mixAdapter && !saved && (
                <option value={p.mixAdapter}>
                  {cn('设备不可用，使用 CPU', 'Adapter missing, using CPU')}
                </option>
              )}
              {adapters.map((d) => (
                <option key={d.id} value={d.id}>
                  {'#' + d.index + ' · ' + d.name + (d.mib ? ' · ' + d.mib + ' MiB' : '')}
                </option>
              ))}
            </select>
          </SettingRow>
        )}
      </Reveal>
      {check('mixKeyModel', cn('S-KEY · 调性', 'S-KEY · Key'))}
      {check('mixVocalModel', cn('MDX-Net · 人声', 'MDX-Net · Vocals'))}
      <Reveal>
        {!p.mixSuspend &&
          analysisModels > 0 &&
          range('mixThreads', cn('每曲推理线程数', 'Threads per track'), 1, 8)}
      </Reveal>
      <Reveal>
        {view?.models && !p.mixSuspend && analysisModels > 0 && (
          <p role="status">
            {cn('两曲均使用的模型', 'Models used on both tracks')} ·{' '}
            {view.models.join(' / ') || cn('内置算法', 'Built-in analysis')}
            {view.providers?.some(Boolean) &&
              ' · ' + view.providers.map((v) => v || cn('内置', 'DSP')).join(' → ')}
          </p>
        )}
      </Reveal>
      <Reveal>
        {s.mixFiles && (
          <div className="mix-inventory">
            <Reveal>
              {p.mixStems && (
                <div className="playback-route">
                  <small>
                    HTDemucs ·{' '}
                    {s.mixFiles[4] > 0
                      ? '91.84 MB'
                      : s.mixFiles[4] === -1
                        ? cn('大小异常', 'Size mismatch')
                        : 'htdemucs-wgsl.bin'}
                  </small>
                  <button
                    className="pill"
                    disabled={install?.state === 'downloading'}
                    aria-label={cn('校验或获取 HTDemucs', 'Verify or get HTDemucs')}
                    onClick={() => void modelAction('get', 4)}
                  >
                    {s.mixFiles[4] > 0 ? cn('校验', 'Verify') : cn('下载', 'Download')}
                  </button>
                  {s.mixFiles[4] > 0 ? (
                    <button
                      className="pill"
                      disabled={install?.state === 'downloading'}
                      aria-label={cn('移除 HTDemucs', 'Remove HTDemucs')}
                      onClick={() => void modelAction('trash', 4)}
                    >
                      {cn('移除', 'Remove')}
                    </button>
                  ) : (
                    <button
                      className="pill"
                      disabled={install?.state === 'downloading'}
                      aria-label={cn('导入 HTDemucs', 'Import HTDemucs')}
                      onClick={() => download('import')}
                    >
                      {cn('导入', 'Import')}
                    </button>
                  )}
                </div>
              )}
            </Reveal>
            {(s.mixFiles.length > 5 ? [0, 5, 1, 2] as const : [0, 1, 2] as const).map((i) => {
              const name = i === 5 ? 'Beat This! · MNN' : ['Beat This!', 'S-KEY', 'MDX-Net'][i]
              const size = s.mixFiles![i],
                bank = i === 0 || i === 5 ? s.mixFiles![3] : 1
              return (
                <div key={name} className="playback-route">
                  <small>
                    {name +
                      ' · ' +
                      (size < 0 || bank < 0
                        ? cn('大小异常', 'Size mismatch')
                        : !size || !bank
                          ? cn('缺文件', 'Incomplete')
                          : ((size + (i === 0 || i === 5 ? bank : 0)) / 1e6).toFixed(2) + ' MB')}
                  </small>
                  <button
                    className="pill"
                    disabled={install?.state === 'downloading'}
                    aria-label={cn('校验或获取 ', 'Verify or get ') + name}
                    onClick={() => void modelAction('get', i)}
                  >
                    {size > 0 && bank > 0 ? cn('校验', 'Verify') : cn('获取', 'Get')}
                  </button>
                  {(size > 0 || (i === 0 && bank > 0 && !s.mixFiles![5])) && (
                    <button
                      className="pill"
                      disabled={install?.state === 'downloading'}
                      aria-label={cn('移除 ', 'Remove ') + name}
                      onClick={() => void modelAction('trash', i)}
                    >
                      {cn('移除', 'Remove')}
                    </button>
                  )}
                </div>
              )
            })}
            <Reveal>
              {fileError && (
                <small role="alert">
                  {cn('操作失败，请检查文件校验和目录权限。', 'Check file integrity and folder permissions.')}
                </small>
              )}
            </Reveal>
          </div>
        )}
      </Reveal>
      <Reveal>
        {selected > 0 && (
          <SettingRow pref="mixMirror" title={cn('模型下载站点', 'Model host')} en={en}>
            <select value={p.mixMirror} onChange={(e) => set({ mixMirror: e.currentTarget.value })}>
              <option value="https://hf-mirror.com">HF-Mirror</option>
              <option value="https://huggingface.co">Hugging Face</option>
              {!['https://hf-mirror.com', 'https://huggingface.co'].includes(p.mixMirror) && (
                <option value={p.mixMirror}>{p.mixMirror}</option>
              )}
            </select>
          </SettingRow>
        )}
      </Reveal>
      <Reveal>
        {selected > 0 && (
          <details className="mix-custom">
            <summary>{cn('自定义镜像', 'Custom mirror')}</summary>
            <input
              type="url"
              aria-label={cn('镜像地址', 'Mirror URL')}
              placeholder="https://hf-mirror.com"
              maxLength={255}
              value={address}
              onChange={(e) => setAddress(e.currentTarget.value.trim().replace(/\/+$/, ''))}
            />
            <button
              className="pill"
              disabled={!validMixMirror(address)}
              onClick={() => {
                set({ mixMirror: address })
                setAddress('')
              }}
            >
              {cn('应用', 'Apply')}
            </button>
          </details>
        )}
      </Reveal>
      <Reveal>
        {(selected > 0 ||
          install?.state === 'done' ||
          install?.state === 'invalid' ||
          install?.state === 'downloading' ||
          install?.state === 'error') && (
          <div className="playback-route mix-download">
            <div aria-live="polite">
              <strong>{cn('模型校验与下载', 'Model verification and downloads')}</strong>
              <small>
                {install?.state === 'downloading'
                  ? install.file +
                    ' · ' +
                    Math.round((100 * install.received) / install.total) +
                    '%' +
                    (install.speed ? ' · ' + (install.speed / 1e6).toFixed(1) + ' MB/s' : '')
                  : install?.state === 'invalid'
                    ? cn(
                        '文件未通过校验，已有文件保留。请检查文件版本和模型目录。',
                        'Verification failed. Existing files were kept. Check the file version and folder.'
                      )
                    : install?.state === 'error'
                      ? cn(
                          '下载或校验失败，可切换下载站点或手动安装。',
                          'Download or verification failed. Try another host or install manually.'
                        )
                      : install?.state === 'done'
                        ? cn('已校验所选文件', 'Selected files verified')
                        : cn('仅下载缺失文件，最大约 ', 'Missing files only, up to ') +
                          Math.ceil(
                            (p.mixBeatModel ? 190.912 : 0) +
                              (p.mixKeyModel ? 0.325 : 0) +
                              (p.mixVocalModel ? 66.763 : 0) +
                              (neural ? 91.839 : 0)
                          ) +
                          ' MB'}
              </small>
            </div>
            {install?.state === 'downloading' ? (
              <button className="pill" onClick={() => download('cancel')}>
                {cn('取消下载', 'Cancel download')}
              </button>
            ) : (
              selected > 0 && (
                <button className="pill" onClick={() => download('download')}>
                  {cn('校验并下载', 'Verify and download')}
                </button>
              )
            )}
          </div>
        )}
      </Reveal>
    </>
  )
}

function GainStatus({ s, en }: Pick<Controls, 's' | 'en'>) {
  const base = playbackGain(s.prefs, active(s), s.tools?.notes)
  const estimate = useSyncExternalStore(gainMeter.subscribe,gainMeter.get)
  const smart = base.source==='missing' && s.prefs.smartGain && active(s)
  const db = smart && estimate ? estimate.db : base.db
  const source = smart ? estimate ? 'live' : 'pending' : base.source
  const labels: Record<string, string[]> = {
    albumTarget: ['专辑手动目标', 'Custom album target'],
    trackTarget: ['本曲手动目标', 'Custom track target'],
    measured: ['本曲响度分析', 'Measured loudness'],
    albumAnalysis: ['专辑响度分析','Measured album'],
    pending: ['暂无读数，保持原音量','No reading yet, original level'],
    live: ['实时估计 · 有效 ' + estimate?.seconds + ' 秒','Live estimate · ' + estimate?.seconds + ' s of audio'],
    track: ['单曲标签', 'Track tag'],
    album: ['专辑标签', 'Album tag'],
    missing: ['暂无可用增益数据，保持原音量', 'No gain data, original level'],
    off: ['音效处理已关闭', 'Audio effects bypassed']
  }
  return (
    <Reveal>
      {(source !== 'off' || s.prefs.replay) && (
        <p className="playback-gain">
          <AudioLines size={15} aria-hidden />
          {labels[source][en ? 1 : 0]}
          <b>
            {db > 0 ? '+' : ''}
            {db.toFixed(1)} dB
          </b>
        </p>
      )}
    </Reveal>
  )
}

export function playbackSections({ s, en, set, check, range, segmented, go }: Controls): SettingSection[] {
  const p = s.prefs
  const cn = (zh: string, english: string) => (en ? english : zh)
  const gainLabel = cn('响度平衡', 'Normalize volume')
  return [
    {
      title: cn('输出与衔接', 'Transitions'),
      keywords:
        '音频输出 播放引擎 设备 提前准备下一曲 在线预读 preload 过渡动画 卡片描边 屏幕圆环 交叉淡化时长 淡化曲线 按节奏调整衔接时长 无缝播放 自动混音 智能混音 交接 低频 调性 变速 对拍 副歌 混响 小节 前奏 人声 模型 Beat This S-KEY MDX-Net tempo model vocal bass DJ BPM Automix gapless crossfade fade curve ring transition audio output engine',
      body: (
        <>
          <OutputSummary s={s} en={en} go={go} />
          {segmented('transition', cn('歌曲衔接', 'Track transition'), [
            ['normal', cn('普通', 'Normal')],
            ['gapless', cn('无缝', 'Gapless')],
            ['crossfade', cn('交叉淡化', 'Crossfade')],
            ['automix', cn('智能混音', 'AutoMix')]
          ])}
          <Reveal>
            {p.transition === 'normal' && (
              <>
                {check('preload', cn('预加载下一首', 'Preload next track'))}
                {range('fade', cn('曲首曲尾淡化 ms', 'Fade duration ms'), 0, 5000, 100)}
              </>
            )}
          </Reveal>
          {range('preloadSeconds', cn('提前准备下一曲（秒）', 'Prepare next track (s)'), 5, 90)}
          <Reveal>
            {p.transition === 'gapless' && (
              <p>
                {cn(
                  '自动预读下一首。直播、视频和预读失败时使用普通切歌。',
                  'Prepares the next track. Live streams, video and failed preloads use normal transitions.'
                )}
              </p>
            )}
          </Reveal>
          <Reveal>
            {p.transition === 'automix' && <AutoMixPanel {...{ s, en, segmented, check, range, set }} />}
          </Reveal>
          <Reveal>
            {p.transition === 'crossfade' && (
              <>
                <BlendPreview s={s} en={en} />
                {range('crossfadeSeconds', cn('交叉淡化时长（秒）', 'Crossfade (s)'), 1, 12)}
                {segmented('crossfadeCurve', cn('淡化曲线', 'Fade curve'), [
                  ['power', cn('等功率', 'Equal power')],
                  ['linear', cn('等增益', 'Equal gain')]
                ])}
                {check('adaptiveMix', cn('按节奏调整衔接时长', 'Adapt overlap to tempo'))}
              </>
            )}
          </Reveal>
          <Reveal>
            {['crossfade', 'automix'].includes(p.transition) && (
              <>
                {check('mixRing', cn('过渡动画 · 屏幕圆环', 'Transition ring'))}
                {check('mixCard', cn('过渡动画 · 歌曲卡片描边', 'Highlight track card'))}
                <Reveal>
                  {(p.mixCard || p.mixRing) && (
                    <p>
                      {cn(
                        '实际重叠满 5 秒时显示，按任意键隐藏。减少控件动效时不显示。',
                        'Shown for overlaps of at least 5 s unless feedback motion is reduced. Press any key to dismiss.'
                      )}
                    </p>
                  )}
                </Reveal>
              </>
            )}
          </Reveal>
        </>
      )
    },
    {
      title: cn('声音与解码', 'Sound'),
      keywords:
        '响度上限 专辑 单曲 LUFS 智能平衡 ReplayGain 解码 转码 平滑 暂停淡出 恢复淡入 停止淡出 音效 fade stop pause resume decode transcode',
      body: (
        <>
          <SettingExplanation pref="replay" title={gainLabel} en={en}>
            <SegmentSetting
              title={gainLabel}
              value={!p.replay ? 'off' : p.smartGain ? 'smart' : p.albumGain ? 'album' : 'track'}
              options={[
                ['off', cn('关闭', 'Off')],
                ['smart', cn('智能', 'Smart')],
                ['track', cn('单曲', 'Track')],
                ['album', cn('专辑', 'Album')]
              ]}
              change={(mode) =>
                set({
                  replay: mode !== 'off',
                  smartGain: mode === 'smart',
                  albumGain: mode === 'album' || (mode !== 'track' && p.albumGain)
                })
              }
            />
          </SettingExplanation>
          <GainStatus s={s} en={en} />
          <Reveal>
            {p.replay &&
              p.smartGain &&
              range('smartTarget', cn('响度上限（LUFS）', 'Loudness ceiling (LUFS)'), -23, -10)}
          </Reveal>
          <Reveal>
            {p.replay && p.smartGain && (
              <p>
                {cn(
                  '优先使用本曲分析，其次读取单曲和专辑增益标签，再参考专辑分析。都没有时按有效播放时间分段估计，跳转后重新计算。只降低过响的曲目。',
                  'Uses track analysis, track or album tags, then album analysis. Otherwise estimates during playback and restarts on seek. Only turns loud tracks down.'
                )}
              </p>
            )}
          </Reveal>
          {check('smoothPause', cn('平滑播放与暂停', 'Smooth play and pause'))}
          <Reveal>
            {p.smoothPause && (
              <>
                {range('pauseFadeMs', cn('暂停淡出（毫秒）', 'Pause fade-out (ms)'), 20, 1000, 5)}
                {range('resumeFadeMs', cn('恢复淡入（毫秒）', 'Resume fade-in (ms)'), 20, 1000, 5)}
                <Reveal>
                  {p.output !== 'browser' && (
                    <p>
                      {cn(
                        '暂停和恢复淡化仅用于系统共享输出。',
                        'Pause and resume fades require system shared output.'
                      )}
                    </p>
                  )}
                </Reveal>
              </>
            )}
          </Reveal>
          {check('fadeStop', cn('停止播放时淡出', 'Fade on stop'))}
          <Reveal>{p.fadeStop && range('stopFadeMs', cn('停止淡出（毫秒）', 'Stop fade-out (ms)'), 50, 2000, 10)}</Reveal>
          {check(
            'transcodeFallback',
            cn('本地音频解码失败时自动转码', 'Transcode on local decode failure')
          )}
          {check('keepEffects', cn('切歌时保留音效参数', 'Keep effects between songs'))}
        </>
      )
    },
    {
      title: cn('播放队列', 'Queue'),
      keywords: '双击 随机播放 一轮不重复 入队 歌曲 顺序 队列 跳过失败 queue add next shuffle',
      body: (
        <>
          {check('filteredQueue',cn('筛选后点歌只播放结果','Only queue filtered results on track click'))}
          {segmented('clickView',cn('点歌后进入','After choosing a song'),[
            ['stay',cn('留在当前页','Stay')],['player',cn('播放页','Player')],['covers',cn('封面选歌','Covers')]
          ])}
          {segmented('queuePlacement', cn('默认入队位置', 'Add to queue'), [
            ['append', cn('队尾', 'End')],
            ['insert', cn('下一首', 'Play next')]
          ])}
          {segmented('doubleClick', cn('双击歌曲时', 'Double-click a track'), [
            ['source', cn('跟随来源列表', 'Follow source')],
            ['replace', cn('替换队列', 'Replace queue')],
            ['next', cn('插入下一首并播放', 'Insert next and play')],
            ['append', cn('追加到队尾并播放', 'Append and play')]
          ])}
          {check(
            'shuffleRoundNoRepeat',
            cn('随机播放时一轮不重复', 'Play each entry once per shuffle round')
          )}
          <button className="playback-jump" onClick={() => go('sources', { pref: 'skipFailed' })}>
            <RadioTower size={16} aria-hidden />
            {cn('音源设置', 'Source settings')}
            <small>
              {p.skipFailed
                ? cn('连续跳过上限 ', 'Skip limit ') + p.skipLimit
                : cn('失败时停止', 'Stop on failure')}
            </small>
            <ChevronRight size={16} aria-hidden />
          </button>
        </>
      )
    },
    {
      title: cn('播放行为', 'Behavior'),
      keywords: '播放控制 启动 进度 休眠 麦克风 语音 快进 剩余时间 sleep microphone resume seek',
      body: (
        <>
          {check('autoResume', cn('启动时自动继续播放', 'Resume playback at startup'))}
          {check('savePosition', cn('记住播放进度', 'Remember position'))}
          {check('preventDisplaySleep', cn('播放时保持屏幕常亮', 'Keep display awake during playback'))}
          <Reveal>
            {p.preventDisplaySleep && (
              <p role="status">
                {s.displayAwake
                  ? cn('已阻止显示器休眠', 'Display sleep inhibited')
                  : s.playing
                    ? cn('当前未阻止休眠', 'Display sleep not inhibited')
                    : cn('播放时生效，暂停或停止后释放。', 'Released while paused or stopped.')}
              </p>
            )}
          </Reveal>
          {s.nativeOutput &&
            check('voiceInputPause', cn('麦克风被占用时暂停播放', 'Pause while microphone is in use'))}
          <Reveal>
            {s.nativeOutput && p.voiceInputPause && (
              <p role="status">
                {s.voiceStatus === 'unavailable'
                  ? cn(
                      'Windows 未提供占用状态，请手动控制播放。',
                      'No microphone status from Windows. Control playback manually.'
                    )
                  : s.voiceStatus === 'paused'
                    ? cn('已暂停。麦克风空闲后自动恢复。', 'Paused until the microphone is idle.')
                    : cn(
                        '仅读取 Windows 占用状态，不录音。主动恢复播放将忽略本次占用。',
                        'Checks Windows usage status only. No recording. Resume manually to ignore this use.'
                      )}
              </p>
            )}
          </Reveal>
          {range('seekStep', cn('快进步长（秒）', 'Seek step (s)'), 1, 60)}
          {check('remaining', cn('显示歌曲剩余时间', 'Show time left in song'))}
        </>
      )
    }
  ]
}
