import type { Send } from '../../App'
import { Choice } from '../../ui/Popups'

type Props = {
  send: Send
  en: boolean
  list: string
  origin: string
  available: boolean
  getIds: () => string[]
}

// Defer sorting and collecting a large directory until the user executes a command.
export function ListPlayback({ getIds, available, list, origin, send, en }: Props) {
  return (
    <>
      <Choice icon="playAll" disabled={!available}
        click={() => send({ type: 'play', ids: getIds(), list, origin: origin.slice(0, 180) })}>
        {en ? 'Play all' : '播放全部'}
      </Choice>
      <Choice icon="append" disabled={!available} click={() => send({ type: 'append', ids: getIds() })}>
        {en ? 'Append' : '追加到队尾'}
      </Choice>
    </>
  )
}
