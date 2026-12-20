import { useEffect, useMemo, useRef, useState } from 'react'
import type { Clock, State, Track } from '../../../../shared/model'
import {
  afterImport,
  guidePlayback,
  idleGuide,
  playbackSample,
  type GuideTask,
  type Sample
} from '../../../../core/quickStart'

export type GuideSettings = 'shortcuts' | 'storage' | 'output' | 'local'
export type Guide = ReturnType<typeof useQuickStart>
export const guidedStart = import.meta.env.VITE_LEGACY_QUICK_START !== '1'

export function useQuickStart(
  s: State,
  current: Track | undefined,
  clock: Clock,
  visible: boolean,
  panel: string,
  full: boolean,
  dragging: boolean,
  open: (panel: string) => void,
  navigate: (page: string) => void
) {
  const [task, setTask] = useState(idleGuide)
  const [dismissed, dismiss] = useState(false)
  const [libraryPage, setLibraryPage] = useState('local')
  const [confirmed, confirm] = useState<number>()
  const request = useRef(0)
  const sample = useRef<Sample | undefined>(undefined)
  const playing =
    current &&
    confirmed === s.session &&
    s.startedSession === s.session &&
    s.playing &&
    !s.error &&
    !s.deferred
  const [saving, save] = useState<string>()
  const [saveError, showError] = useState<string>()
  const pendingLike = useRef<string | undefined>(undefined)
  const id = current?.id
  const session = s.session
  const liked = useMemo(
    () => !!id && !!s.lists.find((l) => l.id === 'liked')?.ids.includes(id),
    [s.lists, id]
  )
  const previousLike = useRef({ id, liked })
  const active = task.phase !== 'idle'
  const visibleTask = visible && !panel && !full
  const lastPanel = useRef(panel)
  const inPlayer = useRef<number | undefined>(undefined)
  const keyboardRow = useRef<Element | null>(null)
  const fileDialog = useRef(false)
  const importing = useRef(false)

  useEffect(
    () => () => {
      request.current++
    },
    []
  )
  useEffect(() => {
    if (lastPanel.current === 'guide' && panel !== 'guide' && fileDialog.current) {
      request.current++
      fileDialog.current = false
      setTask(idleGuide)
    }
    lastPanel.current = panel
  }, [panel])
  useEffect(() => {
    if (!guidedStart) return
    // Reopening the guide must not briefly offer a different primary action
    // for an already verified, uninterrupted playback session.
    if (!visible || dragging || !s.playing || s.error || s.deferred) {
      sample.current = undefined
      if (confirmed !== undefined) confirm(undefined)
      return
    }
    if (confirmed === session) return
    const next = playbackSample(sample.current, s, clock)
    sample.current = next
    if (next?.ticks === 2) confirm(session)
  }, [visible, clock, session, s.startedSession, s.playing, s.error, s.deferred, dragging, confirmed])

  useEffect(() => {
    if (!active) return
    setTask((previous) => {
      if (
        previous.phase === 'starting' &&
        previous.target === id &&
        previous.session !== session &&
        !s.playing &&
        !s.error &&
        !s.deferred
      )
        return { phase: 'pick', page: previous.page, target: id }
      return guidePlayback(previous, id, session, !!playing, !!s.error)
    })
  }, [id, session, playing, s.playing, s.deferred, s.error, active, task.phase, task.target])
  useEffect(() => {
    if (task.phase !== 'starting') return
    const timer = setTimeout(
      () => setTask((t) => (t.phase === 'starting' ? { ...t, slow: true } : t)),
      5000
    )
    return () => clearTimeout(timer)
  }, [task.phase, task.target])
  useEffect(() => {
    if (task.phase !== 'starting' && keyboardRow.current) {
      const row = keyboardRow.current
      keyboardRow.current = null
      if (
        task.phase === 'explore' &&
        id === task.target &&
        visibleTask &&
        libraryPage === task.page &&
        document.activeElement === row
      ) {
        const next =
          document.querySelector<HTMLElement>('.qs-player [data-open-player]') ??
          document.querySelector<HTMLElement>('footer .open-cover')
        next?.focus({ preventScroll: true })
      }
    }
    if (full && (task.phase === 'explore' || task.phase === 'done') && id === task.target)
      inPlayer.current = session
    if (!full && inPlayer.current !== undefined) {
      const returning =
        inPlayer.current === session && task.target === id && visibleTask && libraryPage === task.page
      // Commit the completion message before returning focus. Narrator reads
      // the description synchronously when the cover receives focus.
      if (
        inPlayer.current === session &&
        task.phase === 'explore' &&
        id === task.target &&
        (current?.video || s.lines.length || s.lyricGraphic)
      ) {
        setTask({ ...task, phase: 'done' })
        return
      }
      inPlayer.current = undefined
      if (
        returning &&
        (document.activeElement === document.body || document.activeElement?.closest('[hidden]'))
      )
        document.querySelector<HTMLButtonElement>('footer .open-cover')?.focus({ preventScroll: true })
    }
  }, [
    full,
    task.phase,
    task.target,
    task.page,
    id,
    session,
    visibleTask,
    libraryPage,
    current?.video,
    s.lines.length,
    s.lyricGraphic
  ])
  useEffect(() => {
    const before = previousLike.current
    previousLike.current = { id, liked }
    if (liked && id === before.id && !before.liked) {
      showError(undefined)
      setTask((t) => (t.phase === 'explore' && t.target === id ? { ...t, phase: 'done' } : t))
    }
    if (!saving) return
    if (saving !== id || liked) {
      pendingLike.current = undefined
      save(undefined)
      return
    }
    const timer = setTimeout(() => {
      pendingLike.current = undefined
      save(undefined)
      showError(saving)
    }, 5000)
    return () => clearTimeout(timer)
  }, [saving, liked, id])

  function reset(next: GuideTask, hidden = false) {
    request.current++
    fileDialog.current = false
    dismiss(hidden)
    setTask(next)
    showError(undefined)
  }
  function close() {
    reset(idleGuide, true)
    if (panel === 'guide') open('')
    else if (document.activeElement?.closest('.qs-inline, .qs-player, .qs-hint')) {
      const destination =
        document.querySelector<HTMLElement>('[data-guide-track], [data-row][aria-current]') ??
        document.querySelector<HTMLElement>('.library .nav[aria-current]')
      destination?.focus({ preventScroll: true })
    }
  }
  function show(page: string, target?: string) {
    reset({ phase: page === 'search' && !target ? 'search' : 'pick', page, target })
    navigate(page)
  }
  function explore(track: Track) {
    reset({ phase: 'explore', page: libraryPage || 'local', target: track.id, session })
    open('')
    if (!libraryPage || full) navigate(libraryPage || 'local')
  }
  function settings(tab: GuideSettings) {
    if (tab === 'storage') {
      reset({ phase: 'migrate', page: 'local', migration: s.lastMigration?.revision ?? 0 })
      navigate('local')
    }
    if (tab === 'output') setTask((t) => ({ ...t, soundHelp: false }))
    open('settings:guide-' + tab)
  }
  async function add(source: 'files' | 'folder' | File[]) {
    if (importing.current) return
    importing.current = true
    reset({ phase: 'choose', page: 'local', busy: true })
    fileDialog.current = panel === 'guide'
    const token = request.current
    const result = await window.light.guideImport(source).catch(() => ({ kind: 'failed' as const }))
    importing.current = false
    if (token !== request.current) return
    fileDialog.current = false
    const next = afterImport(result, source === 'folder')
    setTask(next)
    if (next.phase === 'pick' && panel === 'guide') navigate('local')
  }
  function start(target: string) {
    if (task.phase === 'starting' && task.target === target) return false
    if (task.phase === 'done') close()
    else {
      const focused = document.activeElement
      keyboardRow.current = focused?.matches('[data-guide-track]:focus-visible') ? focused : null
      reset({ phase: 'starting', page: task.page, target, session })
    }
    return true
  }
  // A rejected video probe leaves the old session playing. No state.error
  // follows in that case, so retain the message returned by this command.
  function onPlayFailure(target: string) {
    const token = request.current
    return (reason: string) => {
      if (request.current !== token) return
      setTask((t) =>
        t.phase === 'starting' && t.target === target
          ? { phase: 'pick', page: t.page, target, failed: true, reason }
          : t
      )
    }
  }
  function favorite() {
    if (!id || liked || pendingLike.current) return
    pendingLike.current = id
    save(id)
    showError(undefined)
    void window.light.send({ type: 'like', ids: [id],value:true }).catch(() => {
      if (pendingLike.current !== id) return
      pendingLike.current = undefined
      save(undefined)
      showError(id)
    })
  }
  return {
    task,
    dismissed,
    visibleTask,
    active,
    playing,
    current,
    liked,
    soundHelp: task.phase === 'explore' && !!task.soundHelp,
    setSoundHelp: (soundHelp: boolean) => setTask((t) => ({ ...t, soundHelp })),
    saving: !!saving,
    saveError: !!id && id === saveError,
    close,
    show,
    explore,
    start,
    onPlayFailure,
    settings,
    add,
    favorite,
    setLibraryPage,
    onPage: libraryPage === task.page,
    choose: () => {
      reset({ phase: 'choose', page: 'local' })
      navigate('local')
    },
    favorites: () => {
      close()
      navigate('liked')
    },
    another: () => reset({ phase: 'pick', page: task.page }),
    beginSearch: () => reset({ phase: 'search', page: 'search' })
  }
}
