import { useState, type RefObject, type Dispatch, type SetStateAction } from 'react'
import { sourceName } from '../../../../shared/catalogue'
import type { AccountRequest, PersonalItem, SourceAccount, SyncPreview } from '../../../../shared/sourceAccounts'
import { askUser } from '../../ui/DecisionDialog'
import { currentSession, accountError } from './session'
import type { useAccountRequests } from './useAccountRequests'
import { updateAccountRow, type Loaded } from './pages'
import type { Page } from './useAccountPaging'

type Options = Pick<ReturnType<typeof useAccountRequests>, 'requests' | 'begin'> & {
  account: SourceAccount
  returnTo: RefObject<HTMLElement | null>
  nickname: string
  route?: Page
  data?: Loaded
  set: Dispatch<SetStateAction<Loaded | undefined>>
  plan?: SyncPreview
  en: boolean
  cn: (zh: string, english: string) => string
  restrict: (retryAt?: number) => void
  show: (message: string) => void
  run: (q: AccountRequest) => Promise<void>
}

// 仅在用户操作时查询收藏。确认和写入都绑定当前登录版本及前台访问。
export function useAccountCloud({
  account: a, requests, begin, returnTo, nickname, route, plan, en, cn, restrict, show, run, data, set
}: Options) {
  const { source, revision } = a
  const base = { source, revision }
  const [cloud, markCloud] = useState(new Map<string, boolean>())
  const [checking, checkRow] = useState<string>()
  async function confirm(action: AccountRequest, label: string, description: string) {
    const trigger = document.activeElement
    if (requests.foreground) return
    const id = requests.version
    const answer = await askUser({
      kind: action.op === 'sync' || ('value' in action && action.value) ? 'playlist' : 'remove',
      title: label,
      description: sourceName(source) + ' · ' + description,
      confirm: label
    })
    if (
      answer === 'confirm' &&
      id === requests.version &&
      currentSession(a) &&
      (action.op !== 'sync' ||
        (plan?.key === action.preview && (!plan.expires || Date.now() < plan.expires)))
    ) {
      if (trigger instanceof HTMLElement) returnTo.current = trigger
      await run(action)
    }
  }
  // 按需查询云端收藏，不能从本地爱心推断，也不逐行预取。
  async function cloudAction(item: PersonalItem) {
    if (requests.foreground || !currentSession(a)) return
    let liked = route?.feed === 'likes'
    if (!liked) {
      const task = begin('likeStatus')
      if (!task) return
      checkRow(item.key)
      try {
        const result = await task.send({ ...base, op: 'likeStatus', key: item.key })
        if (!task.current()) return
        if (result.error || typeof result.liked !== 'boolean') {
          if (result.error === 'listRestricted')
            restrict(result.memberRestriction?.retryAt)
          show(accountError(result.error ?? 'unavailable', en, result.memberRestriction))
          return
        }
        liked = result.liked
        markCloud((old) => new Map(old).set(item.identity ?? item.key, liked))
      } catch {
        if (task.current()) show(accountError('network', en))
        return
      } finally {
        if (task.owns()) checkRow(undefined)
        task.finish()
      }
    }
    await confirm(
      { ...base, op: 'like', key: item.key, value: !liked },
      liked ? cn('取消云端喜欢', 'Unlike') : cn('添加到云端喜欢', 'Like'),
      nickname +
        ' · ' +
        item.title +
        (source === 'QQ'
          ? cn(
              '。请在官网操作后关闭窗口，轻音将回读确认。',
              ' · Make the change on QQ Music, then close its window to verify.'
            )
          : '')
    )
  }
  function applyCloudChange(q: AccountRequest, replacement?: PersonalItem) {
    if (q.op === 'member') show(cn('已回读歌单曲目', 'Playlist membership verified'))
    else if (q.op === 'subscribe') show(cn('已回读云端收藏状态', 'Subscription verified'))
    else if (q.op === 'dislike') show(cn('已提交不感兴趣反馈', 'Feedback submitted'))
    else if (q.op === 'like') {
      show(cn('已更新云端喜欢', 'Cloud likes updated'))
      const changed = data?.items.find((item) => item.key === q.key)
      if (changed) markCloud((old) => new Map(old).set(changed.identity ?? changed.key, q.value))
    } else return
    set((old) => updateAccountRow(old, route?.feed, q, replacement))
  }
  return { confirm, cloudAction, cloud, markCloud, checking, checkRow, applyCloudChange }
}
