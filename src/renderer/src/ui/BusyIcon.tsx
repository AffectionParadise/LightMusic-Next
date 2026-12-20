import { LoaderCircle } from 'lucide-react'
import './busyIcon.css'

// Place next to the status text. The text owns the accessible announcement.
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
