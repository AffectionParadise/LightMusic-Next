import { useState } from 'react'
import { Reveal } from '../../ui/Disclosure'
import type { PipeWireFormat, PipeWireReading } from '../../../../shared/pipewire'

export function pipewireSummary(result: PipeWireReading, en: boolean) {
  const tr = (zh: string, english: string) => en ? english : zh
  if (result.status !== 'ok') return {
    unsupported: tr('仅 Linux 支持此检查。', 'This check requires Linux.'),
    timeout: tr('读取超时，可重试。', 'Timed out. Try again.'),
    stale: tr('播放已变化，请重新检查。', 'Playback changed. Check again.'),
    unavailable: tr('无法读取，请检查 PipeWire 和 pw-dump。', 'Check PipeWire and pw-dump availability.'),
    missing: tr('未找到轻音的活动音频流。', 'No active LightMusic stream found.'),
    ambiguous: tr('存在多条候选链路，无法确定当前输出。', 'Multiple possible routes. Output unknown.')
  }[result.status]
  const describe = (format: PipeWireFormat) => [
    format.format || tr('格式未知', 'Format unknown'),
    format.rate && format.rate + ' Hz',
    format.channels && format.channels + tr(' 声道', ' ch'),
    format.muted && tr('已静音', 'muted'),
    format.volume != null && tr('增益系数 ', 'gain ') + Number(format.volume.toFixed(3))
  ].filter(Boolean).join(' · ')
  return [
    tr('轻音流 ', 'Stream ') + describe(result.stream),
    result.filters > 0 && tr('中间节点 ', 'Intermediate nodes ') + result.filters,
    result.device ? tr('设备 ', 'Device ') + describe(result.device) : tr('设备未知', 'Device unknown'),
    result.otherInputs != null && tr('设备其他输入 ', 'Other device inputs ') + result.otherInputs,
    result.clock && tr('图时钟设置 ', 'Graph rate setting ') + result.clock + ' Hz'
  ].filter(Boolean).join(' / ')
}

export function PipeWire({ en, session, playing }: { en: boolean; session: number; playing: boolean }) {
  const [result, set] = useState<PipeWireReading>()
  const [pending, busy] = useState(false)
  async function check() {
    busy(true)
    try {
      set(JSON.parse(await window.light.send({ type: 'pipewireProbe', session })))
    } catch {
      set({ status: 'unavailable' })
    } finally {
      busy(false)
    }
  }
  return (
    <div className="engine-checks">
      <div className="engine-head">
        <strong>PipeWire</strong>
        <button className="pill" disabled={!playing || pending} onClick={check}>
          {pending ? (en ? 'Checking…' : '检查中…') : (en ? 'Check route' : '检查链路')}
        </button>
      </div>
      <p>{en ? 'Check during playback. This snapshot cannot confirm bit-perfect output.'
        : '播放时可检查当前链路。快照无法确认设备是否逐位输出。'}</p>
      <Reveal>{result && <p role="status">{pipewireSummary(result, en)}</p>}</Reveal>
    </div>
  )
}
