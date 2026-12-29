import { ThumbsDown } from 'lucide-react'
import type { PersonalItem } from '../../../../shared/sourceAccounts'
import { Choice } from '../../ui/Popups'
import { feeds } from './sections'
import type { AccountBrowser } from './useAccountBrowser'

type Props = {
  browser: Pick<AccountBrowser, 'base' | 'cn' | 'rows' | 'feed' | 'status' | 'commands'>
  item: PersonalItem
  accountName?: string
  en: boolean
  track: boolean
}

// 仅当歌单身份仍匹配且无需重新核对时才提供移出操作。
export function AccountFeedback({ browser, accountName, item, en, track }: Props) {
  const {
    base, cn, rows: { editable }, feed: { route }, status: { recheck }, commands: { confirm }
  } = browser
  if (recheck || !route) return null
  const { feedback } = item
  return (
    <>
      {track && editable && route.list === editable.key && (
        <>
          <hr />
          <Choice
            icon="listRemove"
            danger
            click={() =>
              void confirm(
                {
                  ...base,
                  op: 'member',
                  list: editable.key,
                  key: item.key,
                  value: false
                },
                cn('从云端歌单移出', 'Remove from online playlist'),
                [accountName, item.title, editable.title].join(' · ')
              )
            }
          >
            {cn('移出歌单', 'Remove from playlist')}
          </Choice>
        </>
      )}
      {feedback && (
        <>
          <hr />
          <Choice
            icon={ThumbsDown}
            click={() =>
              void confirm(
                { ...base, op: 'dislike', key: item.key },
                cn('减少此类推荐', 'Recommend less like this'),
                [accountName, feeds[feedback][Number(en)], item.title].join(' · ')
              )
            }
          >
            {cn('不感兴趣', 'Not interested')}
          </Choice>
        </>
      )}
    </>
  )
}
