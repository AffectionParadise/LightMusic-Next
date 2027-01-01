import type { Prefs } from '../../../../shared/model'
import { useEffect, useState } from 'react'
import { browserEndpoints, outputChoices, watchOutputDevices } from './outputDevices'
import { Reveal } from '../../ui/Disclosure'
import { NavigationRow } from '../../ui/NavigationRow'
import { SegmentSetting } from '../../ui/Controls'
import type { SettingSection } from './SettingsPanel'
import type { SettingControls } from './SettingControls'

import { type Endpoint, sampleRates, depths } from '../../../../shared/output'
import { outputPresentation } from '../../../../shared/streamFormat'

export function outputSections(
  { s, en, set, open, cn, p, explain, range, check, segmented, selectOne }: SettingControls,
  devices: Endpoint[]
): SettingSection[] {
  const effectsTitle = cn('音效与均衡器', 'Effects & equalizer')
  const { warning, provider, info } = outputPresentation(s, en)
  return [
    {
      title: cn('输出设备', 'Devices'),
      entries: [
        {
          label: effectsTitle,
          aliases:
            '启用音效处理 effectsOn enable audio effects ViPER 风格 蝰蛇音效 V4A DDC 设备校正 耳机校正 ViPERDDC.db VDC 交叉馈送 differential surround crossfeed 卷积器 脉冲响应 convolver IRS XHiFi 频谱扩展 回放增益'
        }
      ],
      keywords: '设备 旁路 bypass effects 低延迟 重采样 独占 共享 wasapi latency 输出格式 输出设备 Devices',
      body: (
        <>
          <NavigationRow icon="effects" label={effectsTitle} onClick={() => open('effects')} />
          {s.nativeOutput &&
            segmented('output', cn('输出模式', 'Output mode'), [
              ['browser', cn('系统共享', 'Shared')],
              ['shared', cn('WASAPI 共享', 'WASAPI shared')],
              ['exclusive', cn('WASAPI 独占', 'WASAPI exclusive')]
            ])}
          {check('restoreOutput', cn('重连后恢复所选设备', 'Restore reconnected output'))}
          {check('pauseOnDisconnect', cn('所选设备断开时暂停', 'Pause on output loss'))}
          <Reveal>
            {(provider || warning) && <p role="status">{[provider, warning].filter(Boolean).join(' · ')}</p>}
          </Reveal>
          <Reveal>
            {p.output !== 'browser' && (
              <>
                {selectOne(
                  'nativeDevice',
                  cn('输出设备', 'Output'),
                  outputChoices(
                    devices,
                    p.nativeDevice,
                    cn('系统默认', 'System default'),
                    cn('已选设备暂不可用', 'Selected endpoint unavailable')
                  )
                )}
                {range('resampleQuality', cn('重采样质量', 'Resampling quality'), 0, 10)}
                {check('lowLatency', cn('低延迟', 'Low latency'))}
                {selectOne('depth', cn('请求格式', 'Requested format'), [
                  ['auto', cn('自动协商', 'Negotiate')],
                  ...depths.filter(x => x !== 'auto').map((x) => [x, x])
                ])}
                <p>
                  {cn(
                    '设备不支持请求的格式时，优先在当前设备和模式下自动协商。仍无法播放时回退到系统共享输出。',
                    'If the requested format is unsupported, try a compatible format on the same device in the same mode before falling back to system shared output.'
                  )}
                </p>
                <Reveal>{s.nativeOutput && !p.autoRate && p.depth !== 'auto' &&
                  segmented('outputPriority', cn('格式不兼容时优先保留', 'Format fallback priority'), [
                    ['rate', cn('采样率', 'Sample rate')], ['depth', cn('位深', 'Bit depth')]
                  ])}</Reveal>
                {info && <p role="status">{cn('当前输出', 'Active output')} · {info}</p>}
              </>
            )}
          </Reveal>
          <Reveal>
            {p.output === 'browser' &&
              selectOne(
                'device',
                cn('输出设备', 'Output'),
                outputChoices(
                  devices,
                  p.device,
                  cn('系统默认', 'System default'),
                  cn('已选设备暂不可用', 'Selected device unavailable')
                )
              )}
          </Reveal>
        </>
      )
    },
    {
      title: cn('采样率', 'Sample rate'),
      keywords: '自动 处理 采样率 采样率 Sample rate',
      body: (
        <>
          {check('autoRate', cn('自动选择采样率', 'Automatic sample rate'))}
          <p>{cn(
            '处理采样率在重启后生效。WASAPI 播放时会立即重新协商输出采样率。',
            'Restart to update the processing rate. WASAPI renegotiates the output rate immediately during playback.'
          )}</p>
          <Reveal>
            {!p.autoRate &&
              explain(
                'rate',
                cn('处理采样率', 'Processing rate'),
                <SegmentSetting
                  title={cn('处理采样率', 'Processing rate')}
                  value={String(p.rate)}
                  options={sampleRates.map((n) => [String(n), n / 1000 + ' kHz'])}
                  change={(value) => set({ rate: Number(value) })}
                />
              )}
          </Reveal>
        </>
      )
    }
  ]
}

export function useOutputDevices(visible: boolean, mode: Prefs['output']) {
  const [list, show] = useState<{ mode: Prefs['output']; devices: Endpoint[] }>()
  useEffect(() => {
    if (!visible) return
    const source = navigator.mediaDevices
    const enumerate =
      mode === 'browser'
        ? async () => browserEndpoints(await source.enumerateDevices())
        : () => window.light.endpoints()
    return watchOutputDevices(source, enumerate, (devices) => show({ mode, devices }))
  }, [visible, mode])
  return list?.mode === mode ? list.devices : []
}
