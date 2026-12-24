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
export function playList({ getIds, list, origin, send }: Props) {
  send({ type: 'play', ids: getIds(), list, origin: origin.slice(0, 180) })
}

export function ListPlayback(props: Props) {
  const { getIds, available, send, en } = props
  return (
    <>
      <Choice icon="playAll" disabled={!available} click={() => playList(props)}>
        {en ? 'Play all' : '播放全部'}
      </Choice>
      <Choice icon="append" disabled={!available} click={() => send({ type: 'append', ids: getIds() })}>
        {en ? 'Append' : '追加到队尾'}
      </Choice>
    </>
  )
}
