import { useId, useState } from 'react'
import { Info } from 'lucide-react'

// 说明按钮必须放在表单标签外。设置页和独立歌词面板各自管理滚动，共用状态与键盘语义。
export function useSettingInfo(title: string, en: boolean) {
  const [expanded, toggle] = useState(false)
  const id = useId()
  const label = en
    ? (expanded ? 'Hide help for ' : 'Show help for ') + title
    : (expanded ? '收起' : '展开') + '「' + title + '」说明'
  const button = (
    <button
      type="button"
      className="setting-info"
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={id}
      aria-describedby={id}
      onClick={() => toggle(!expanded)}
    >
      <Info aria-hidden />
    </button>
  )
  return { button, id, expanded }
}
