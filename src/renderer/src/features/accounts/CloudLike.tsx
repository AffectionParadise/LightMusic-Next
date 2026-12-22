import { createContext, useContext } from 'react'
import { Cloud } from 'lucide-react'
import { sourceName } from '../../../../shared/catalogue'
import { qqSongId } from '../../../../shared/comments'
import type { Track } from '../../../../shared/model'
import { askUser } from '../../ui/DecisionDialog'
import { accountError, currentSession, requestAccount, useAccounts } from './session'

export const AccountActions = createContext<
  { settings: () => void; note: (message: string, failed: boolean) => void } | undefined
>(undefined)
const pending = new Set<string>()
export function CloudLike({ track, en }: { track?: Track; en: boolean }) {
  const account = useAccounts(false)?.find((a) => a.source === track?.source)
  const actions = useContext(AccountActions)
  const song = track?.resourceId
  if (
    !track ||
    !song ||
    !actions ||
    track.video ||
    track.programId ||
    !account?.sync ||
    !account.likes ||
    account.phase !== 'active'
  )
    return null
  const { source, revision } = account
  if (
    source === 'QQ'
      ? !qqSongId.test(song)
      : source === 'KG'
        ? !/^[1-9]\d{0,15}$/.test(song) || !Number.isSafeInteger(Number(song))
        : source !== 'NC' || !/^[1-9]\d{0,22}$/.test(song)
  )
    return null
  const cn = (zh: string, english: string) => (en ? english : zh)
  const label = sourceName(source) + ' · ' + cn('云端喜欢', 'Cloud like')
  const perform = async () => {
    const id = [source, revision, song].join(':')
    if (pending.has(id) || !currentSession(account)) return
    pending.add(id)
    const q = { op: 'trackLike', source, revision, song } as const
    let sent = false
    try {
      const before = await requestAccount(q)
      if (!currentSession(account)) return
      if (before.error || before.liked === undefined) {
        actions.note(accountError(before.error ?? 'unavailable', en), true)
        return
      }
      const confirm = before.liked
        ? cn('取消云端喜欢', 'Unlike in cloud')
        : cn('添加到云端喜欢', 'Like in cloud')
      const answer = await askUser({
        kind: before.liked ? 'remove' : 'playlist',
        title: confirm,
        description: [
          sourceName(source),
          account.name,
          track.title,
          track.artist,
          source === 'QQ'
            ? cn(
                '请在官网操作后关闭窗口，以便核对结果。',
                'Make the change on QQ Music and close the window to verify.'
              )
            : cn('本地收藏保持不变。', 'Local favorites stay unchanged.')
        ]
          .filter(Boolean)
          .join(' · '),
        confirm
      })
      if (answer !== 'confirm' || !currentSession(account)) return
      sent = true
      const result = await requestAccount({ ...q, value: !before.liked }, () => currentSession(account))
      if (!currentSession(account)) return
      if (result.error || result.liked !== !before.liked)
        actions.note(accountError(result.error ?? 'uncertain', en), true)
      else actions.note(cn('已核对云端喜欢状态', 'Cloud like verified'), false)
    } catch {
      if (currentSession(account)) actions.note(accountError(sent ? 'uncertain' : 'network', en), true)
    } finally {
      pending.delete(id)
    }
  }
  return (
    <button role="menuitem" type="button" onClick={() => void perform()}>
      <Cloud size={16} aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}
