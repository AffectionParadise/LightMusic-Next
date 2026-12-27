import { useState, useSyncExternalStore } from 'react'
import { stemControls } from '../../audio/liveMixer'
import { mixes } from '../../../../core/stemMixer'
import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { Segments } from '../../ui/Controls'
import { Slider } from '../../ui/Inputs'
import './stemMixer.css'

export function StemMixer({ en }: { en: boolean }) {
  const { gains, status, backend } = useSyncExternalStore(stemControls.subscribe, stemControls.read)
  const [open, toggle] = useState(false)
  const presets = ['original','backing','voice'] as const
  const preset = presets.findIndex(id => mixes[id].every((v, i) => gains[i] === v))
  const active = preset !== 0
  const disabled = ['local', 'model', 'route'].includes(status)
  const labels = en ? ['Drums', 'Bass', 'Other', 'Vocals'] : ['鼓组', '贝斯', '其他伴奏', '人声']
  const text = {
    local: ['仅限可完整播放的本地音频，时长 12 秒至 20 分钟。', 'Use a local audio track between 12 seconds and 20 minutes.'],
    model: ['请先在智能混音中安装 HTDemucs 并解除模型暂停。', 'Install HTDemucs in AutoMix and resume models.'],
    route: ['请使用普通切歌、标准输出和 1 倍速。', 'Use normal transitions, browser output and normal speed.'],
    off: ['调节后在本机分轨，仅对当前歌曲生效。', 'Adjust a stem to process this track locally.'],
    loading: ['正在分轨，暂时播放原曲。', 'Separating locally. Playing the original for now.'],
    waiting: ['等待播放恢复。', 'Waiting for playback to resume.'],
    dry: ['缓冲不足，暂时播放原曲。', 'Buffering. Playing the original for now.'],
    ready: ['分轨播放中', 'Stems active'],
    failed: ['分轨不可用，已恢复原曲。调节滑块可重试。', 'Original restored. Adjust a stem to retry.']
  }[status][Number(en)]
  return <div className="stem-mixer">
    <button type="button" className="pill stem-toggle" aria-expanded={open} onClick={() => toggle(!open)}>
      {en ? 'Stem mixer' : '分轨调音台'}
      <DisclosureLabel expanded={open} more={active ? en ? 'On' : '已启用' : en ? 'Expand' : '展开'}
        less={en ? 'Collapse' : '收起'} />
    </button>
    <Reveal>{open && <div className="stem-deck">
      <small role="status" data-mixer={status} data-backend={backend}>
        {text}{backend === 'mnn' ? ' · MNN CPU' : backend === 'webgpu' ? ' · WebGPU' : ''}
      </small>
      <Segments className="stem-presets" label={en ? 'Stem preset' : '分轨预设'}
        items={en ? ['Original','Karaoke','Vocals only'] : ['原曲','伴奏','人声独听']}
        value={preset} disabled={presets.map(()=>disabled)} change={index=>stemControls.set(mixes[presets[index]])} />
      <div className="stem-levels">{labels.map((label, i) =>
        <Slider key={label} label={label} disabled={disabled} value={Math.round(gains[i] * 100)} min={0} max={100} unit="%"
          change={n => stemControls.set(gains.map((old, j) => i === j ? n / 100 : old))} />
      )}</div>
    </div>}</Reveal>
  </div>
}
