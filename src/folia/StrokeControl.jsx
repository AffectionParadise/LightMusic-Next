import React, { useEffect, useState } from 'react'
import { Button, Row } from '@/components/modal/settings/kit'

export function StrokeControl({ port, en }) {
  const [ink, setInk] = useState()
  useEffect(() => {
    const receive = ({ data }) => {
      if (data?.ink) setInk(data.ink)
    }
    port.addEventListener('message', receive)
    port.postMessage({ inkAction: 'observe' })
    return () => port.removeEventListener('message', receive)
  }, [port])
  const { status, count } = ink ?? {}
  const cn = (zh, eng) => en ? eng : zh
  const ready = status === 'ready'
  const message = {
    off: cn('使用字体骨架', 'Using font outlines'),
    invalid: cn('文件不匹配，请重新选择两份原版模型。', 'Files do not match. Select both original models.'),
    failed: cn('WebGPU 不可用或试写失败，已恢复字体骨架。', 'WebGPU unavailable or inference failed. Restored font outlines.'),
    loading: cn('正在校验并试写「十」…', 'Checking models and testing 十…'),
    ready: cn(`已载入 · 已缓存 ${count} 个字形`, `Loaded · Cached glyphs: ${count}`)
  }[status]
  return (
    <Row
      label={cn('AI 笔顺', 'AI handwriting')}
      hint={<span role="status" data-ink={status}>{message}</span>}
      below={
        <div className="lm-ink-help">
          {cn(
            '请同时选择有权使用的 full6 和 own2 原版 .bin 文件。载入后立即生效，仅限本次运行。',
            'Select both authorized original .bin files, full6 and own2. Changes apply immediately for this session only.'
          )}
          <div>lantudou · bihua · CC BY-NC-ND 4.0</div>
        </div>
      }
    >
      <Button
        disabled={!ink || status === 'loading'}
        onClick={() => port.postMessage({ inkAction: ready ? 'unload' : 'load' })}
      >
        {ready ? cn('卸载笔顺模型', 'Unload stroke models') : cn('载入笔顺模型', 'Load stroke models')}
      </Button>
    </Row>
  )
}
