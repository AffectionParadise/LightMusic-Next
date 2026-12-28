import { configureMemory } from '../ui/browseMemory'
import type { CreditTarget } from '../../../shared/trackCredits'
import { useEffect, useMemo, useState } from 'react'
import { displayLines } from '../../../core/lyricDisplay'
import { active, empty, type State, type Clock } from '../../../shared/model'
import { useStyleTempo } from '../audio/useStyleTempo'
import { useFoliaScan } from '../audio/htdemucs/useFoliaScan'
import { api, attachAudio, role } from '../audio/audio'
import { useEffectEvent } from 'react'

export const silent: Clock = { bins: [], time: 0, duration: 0, peak: 0, session: -1 }

type Options = {
  open: (panel: string) => void
  miniTick: (clock: Clock) => void
  onMiniFailure: (message: string) => void
  visitCredit: (target: CreditTarget) => void
}

export function useAppWindow({ open, miniTick, onMiniFailure, visitCredit }: Options) {
  // 订阅只建立一次，恢复窗口和导航时需要使用最新的页面状态。
  const showCredit = useEffectEvent(visitCredit)
  const [closeTray, promptClose] = useState<boolean>()
  const [original, store] = useState(empty),
    s = useMemo(() => {
      if(active(original)?.video) return original
      const {lines} = displayLines(original.lines,original.prefs)
      return lines===original.lines ? original : {...original,lines}
    },[original]),
    [clock, tick] = useState(silent),
    [narrow, stack] = useState(innerWidth < 844),
    [shortPlayer, setShortPlayer] = useState(innerHeight < 446)
  useStyleTempo(s,role === 'main')
  useFoliaScan(role === 'main' && s.foliaScan?.session === s.session ? s.foliaScan?.job : undefined)
  const [ready, setReady] = useState(false)
  const [mainVisible, setMainVisible] = useState(true)
  const suspended = role === 'main' && !mainVisible
  const [parkVisuals, park] = useState(false)
  useEffect(() => {
    if (!suspended) {
      park(false)
      return
    }
    // 短暂切换任务或进入迷你模式时保留场景。
    const timer = setTimeout(() => park(true), 3000)
    return () => clearTimeout(timer)
  }, [suspended])
  const parked = suspended && parkVisuals
  useEffect(() => {
    const resize = () => {
      stack((v) => innerWidth < (v ? 868 : 844))
      setShortPlayer(innerHeight < 446)
    }
    window.addEventListener('resize', resize)
    const stopClose = api.onCloseRequest((tray) => {
      const modal = document.querySelector<HTMLDialogElement>('dialog:is(.decision, .color-picker, .command-palette)[open]')

      if (modal) modal.requestClose()
      else promptClose(tray)
    })

    const stopCredits = role === 'main' ? api.onCredit(showCredit) : undefined
    const tools = api.onTool((tool) => open(tool))
    const miniFailure = role === 'main' ? api.onMiniFailure(onMiniFailure) : undefined
    const movement =
      role === 'main'
        ? api.onPlayerOffset((pixels) => {
            const el = document.querySelector('main')
            if (el) el.style.translate = pixels ? '0 ' + pixels + 'px' : ''
          })
        : undefined
    // 主窗口隐藏时仍需保持音频、媒体键、集成服务和辅助时钟运行。
    let visible = true, video = false, latest: Clock | undefined

    const accept = (state: State) => {
      if (role === 'main') configureMemory(state)
      video = !!active(state)?.video
      store(state)
    }
    const visibility = role === 'main' ? api.onMainVisible((shown) => {
      visible = shown
      setMainVisible(shown)
      if (shown && latest) tick(latest)
    }) : undefined

    const off = api.onState(accept)
    const stop = attachAudio(role === 'mini' ? miniTick : (clock) => {
      latest = clock
      if (visible || video || role !== 'main') tick(clock)
    })

    void api.initial().then((data) => {
      if (data) accept(data)
      setReady(true)
    })
    return () => {
      stopClose()
      tools()
      stopCredits?.()
      miniFailure?.()
      movement?.()
      visibility?.()
      off()
      stop()
      window.removeEventListener('resize', resize)
    }
  }, [])
  useEffect(() => {
    const sequence = s.performanceSequence
    if (!sequence || !ready) return
    performance.clearMarks('lm.commit')
    performance.mark('lm.commit', { detail: sequence })
    const frame = requestAnimationFrame(() => {
      performance.clearMarks('lm.frame')
      performance.mark('lm.frame', { detail: sequence })
    })
    return () => cancelAnimationFrame(frame)
  }, [s.performanceSequence, ready])
  return { original, s, clock, ready, mainVisible, suspended, parked, narrow, shortPlayer, closeTray, promptClose }
}
