import { useEffect, useState } from 'react'
import { kugouMemberCooldownMs } from '../../../../shared/sourceAccounts'

// 个人歌单和喜欢列表共享服务给出的冷却截止时间，切换标签不会重置计时器。
export function useMemberCooldown() {
  const [deadline, setDeadline] = useState(0)
  useEffect(() => {
    if (!deadline) return
    let timer: ReturnType<typeof setTimeout>
    function check() {
      const left = deadline - Date.now()
      if (left <= 0) setDeadline(current => current === deadline ? 0 : current)
      else timer = setTimeout(check, Math.min(left, 0x7fffffff))
    }
    check()
    return () => clearTimeout(timer)
  }, [deadline])
  function restrict(retryAt?: number) {
    setDeadline(retryAt ?? Date.now() + kugouMemberCooldownMs)
  }
  return { restricted: deadline > 0, restrict, clearRestriction: () => setDeadline(0) }
}
