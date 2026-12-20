import type { Send } from '../../App'
import { Choice } from '../../ui/Popups'

// Built only while the menu is open. Preserve list order and intentional repeats.
export function ListPlayback({ ids, send, en }: { ids: string[]; send: Send; en: boolean }) {
  return (
    <>
      <Choice icon="playAll" disabled={!ids.length} click={() => send({ type: 'play', ids })}>
        {en ? 'Play all' : '播放全部'}
      </Choice>
      <Choice icon="append" disabled={!ids.length} click={() => send({ type: 'append', ids })}>
        {en ? 'Append' : '追加到队尾'}
      </Choice>
    </>
  )
}
