import { LoaderCircle } from 'lucide-react'
import './busyIcon.css'

// 置于状态文本旁，由文字负责无障碍播报。
export function BusyIcon({ size = 15, inline = true }: { size?: number; inline?: boolean }) {
  return (
    <LoaderCircle
      className="busy-indicator"
      data-inline={inline || undefined}
      size={size}
      aria-hidden="true"
      focusable="false"
    />
  )
}
