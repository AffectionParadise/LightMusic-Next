import { useLayoutEffect, useState, useSyncExternalStore, type RefObject } from 'react'
import { Icon } from './Controls'
import { Choice, MenuButton } from './Popups'
import { Reveal } from './Disclosure'
import { sectionLabel, SongSections } from './SongSections'
import { progressSlots, type ProgressView } from './progressSlots'

export const progressExtensions = progressSlots()
progressExtensions.register({
  id: 'song-sections',
  slot: 'progress.layer',
  View: ({ parts, total, focus }) => <SongSections parts={parts} total={total} focus={focus} />
})
progressExtensions.register({
  id: 'section-seek',
  slot: 'progress.trailing',
  hideWhenCollapsed: true,
  available: view => view.parts.length > 0,
  View: function SectionSeek({ parts, en, seek, disabled }) {
    return (
      <MenuButton
        cls="section-seek"
        disabled={disabled}
        title={en ? 'Jump to section' : '跳转到歌曲段落'}
        content={parts.map(part => (
          <Choice key={part.kind + part.start} icon="cueSeek" click={() => seek(part.start)}>
            {sectionLabel(part, en)}
          </Choice>
        ))}
      >
        <Icon name="sectionSeek" size={16} />
      </MenuButton>
    )
  }
})

// Keep the rail usable even when the footer becomes a narrow sidebar.
// The same bar can change layout without a viewport or session change.
export function useProgressViews(
  input: RefObject<HTMLInputElement | null>,
  main: boolean,
  session: number,
  view: ProgressView
) {
  const items = useSyncExternalStore(progressExtensions.subscribe, progressExtensions.snapshot)
  const [wide, expand] = useState(false)
  useLayoutEffect(() => {
    const bar = input.current?.closest<HTMLElement>('.progress')
    if (!main || !bar) return
    const resize = new ResizeObserver(([entry]) => expand(entry.contentRect.width >= 320))
    resize.observe(bar)
    return () => resize.disconnect()
  }, [input, main])
  function slot(name: 'progress.leading' | 'progress.trailing' | 'progress.layer') {
    return items.map(({ id, slot, View, hideWhenCollapsed, available }) => {
      if (slot !== name) return null
      if (slot === 'progress.layer') return <View key={id} {...view} />
      if (!main) return null
      // Scope popovers to this session, including when a menu was open on skip.
      return (
        <Reveal mode="inline" key={id} className="progress-action">
          {(!hideWhenCollapsed || wide) && (!available || available(view)) &&
            <span key={session} onClick={event => event.stopPropagation()}>
              <View {...view} />
            </span>}
        </Reveal>
      )
    })
  }
  return {
    leading: slot('progress.leading'),
    layers: slot('progress.layer'),
    trailing: slot('progress.trailing')
  }
}
