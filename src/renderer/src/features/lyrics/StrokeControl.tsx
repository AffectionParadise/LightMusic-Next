import { useSyncExternalStore } from 'react'
import { handwriting } from './handwriting'

export function StrokeControl({ en }: { en: boolean }) {
  const { status, count } = useSyncExternalStore(handwriting.subscribe, handwriting.read)
  const message = {
    off: ['仅限本人有权使用的原版 full6 与 own2。请同时选择两份 .bin，仅本次运行有效。',
      'Select both authorized original .bin files, full6 and own2. Loaded for this run only.'],
    invalid: ['文件不匹配，请选择作者发布的两份原版权重。', 'Choose both unmodified model files from the author.'],
    failed: ['WebGPU 不可用或推理失败，已恢复字体骨架。', 'WebGPU unavailable or inference failed. Restored font outlines.'],
    loading: ['正在校验并试写「十」…', 'Checking files and testing the character 十…'],
    ready: ['已试写，当前缓存 ' + count + ' 个字形。', 'Test passed. Cached glyphs: ' + count]
  }[status][Number(en)]
  return <div className="stem-deck">
    <strong>{en ? 'Nebbia · AI handwriting' : '雾笺 · AI 笔顺'}</strong>
    <small role="status" data-ink={status}>{message}</small>
    <small>lantudou · bihua · CC BY-NC-ND 4.0</small>
    <button className="btn" disabled={status === 'loading'}
      onClick={() => status === 'ready' ? handwriting.unload() : void handwriting.load()}>
      {status === 'ready' ? en ? 'Unload stroke models' : '卸载笔顺模型' : en ? 'Load stroke models' : '载入笔顺模型'}
    </button>
  </div>
}
