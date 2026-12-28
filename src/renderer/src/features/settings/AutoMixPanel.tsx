import { type State, type Prefs, active } from '../../../../shared/model'
import type { SettingsTab, SectionRequest } from './SettingsPanel'
import { type ReactNode, useSyncExternalStore, useRef, useLayoutEffect, useState } from 'react'
import { mixPlan } from '../../../../core/playbackControl'
import { transitionGains } from '../../../../core/transition'
import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { mixEvents } from '../../audio/mixEvents'
import { selectedMixDevice, validMixMirror } from '../../../../core/autoMix'
import { Icon } from '../../ui/Controls'
import { SettingRow } from './SettingExplanation'

export type Controls = {
  s: State
  en: boolean
  go: (tab: SettingsTab, target?: SectionRequest) => void
  set: (patch: Partial<Prefs>) => void
  check: (key: keyof Prefs, label: string) => ReactNode
  range: (key: keyof Prefs, label: string, min: number, max: number, step?: number) => ReactNode
  segmented: (key: keyof Prefs, label: string, options: string[][]) => ReactNode
}

export function BlendPreview({ s, en }: Pick<Controls, 's' | 'en'>) {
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

export function AutoMixPanel({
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
  // 重新分析会暂时清空计划和跟踪结果。只保留当前曲目对上次实测尺寸，不保留旧分析或无障碍文本。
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
