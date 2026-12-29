import { Sparkles, Heart, History, UserRound } from 'lucide-react'
import type { SourceAccount } from '../../../../shared/sourceAccounts'
import { PageTabs } from '../../ui/PageTabs'
import { Choice, MenuButton } from '../../ui/Popups'
import { RecommendationChoices } from '../catalogue/RecommendationChoices'
import { feedName, sectionsOf } from './sections'
import { accountFeedIcons } from './accountFeedIcons'
import type { AccountBrowser } from './useAccountBrowser'

type Props = {
  account: SourceAccount
  en: boolean
  browser: Pick<AccountBrowser, 'base' | 'cn' | 'header' | 'commands' | 'viewport' | 'status' | 'feed' | 'navigation'>
}

export function AccountCategories({ account, en, browser }: Props) {
  const {
    cn,
    navigation: { section, visible, parent, detail, recording, openSection },
    header: { explain },
    feed: { route, data, plan, adding },
    status: { busy, writing },
    viewport: { categoryAnchor },
    commands: { load }
  } = browser
  const sections = sectionsOf(account)
  return (
    <>
      {sections.length > 1 && (
        <PageTabs
          className="account-tabs"
          label={cn('账号栏目', 'Account sections')}
          en={en}
          disabled={writing}
          current={String(section)}
          items={sections.map((id) => ({
            id: String(id),
            label: (en ? ['For you', 'Library', 'History', 'Profile'] : ['推荐', '收藏', '记录', '我的'])[
              id
            ],
            icon: [Sparkles, Heart, History, UserRound][id]
          }))}
          onChange={(id) => {
            const next = sections.find((s) => String(s) === id)
            if (!writing && next !== undefined && (next !== section || plan || parent || recording)) {
              categoryAnchor.current = 'account-tabs'
              explain(false)
              openSection(next)
            }
          }}
        />
      )}
      {visible.length > 1 && (
        <RecommendationChoices
          key={section}
          icons={accountFeedIcons(account.source)}
          label={cn('账号分类', 'Personal categories')}
          items={visible.map((feed) => [feed, feedName(account, feed, en)] as const)}
          value={detail ? (parent?.route.feed ?? visible[0]) : (route?.feed ?? visible[0])}
          en={en}
          disabled={writing}
          onChange={(key) => {
            const next = visible.find((f) => f === key)
            if (next && (next !== route?.feed || adding || plan || recording || (!busy && !data))) {
              categoryAnchor.current = 'recommendation-choices'
              explain(false)
              load(next)
            }
          }}
        />
      )}
    </>
  )
}

const mixLabels: Record<string, string> = {
  '3006': 'VIP picks',
  '3001': 'Made for you',
  '3004': 'Hidden gems',
  '3014': 'Similar listeners',
  '3101': 'Concept picks',
  '3005': 'Trending now'
}
function variantName(item: { id: string; name: string } | undefined, source: string, en: boolean) {
  return item && source === 'KG' && en ? (mixLabels[item.id] ?? item.name) : item?.name
}
export function AccountVariant({ account, en, browser }: Props) {
  const {
    base, cn,
    feed: { route, plan, variants, selectedVariant },
    status: { busy, writing },
    commands: { run }
  } = browser
  if (plan || !route || !variants?.length) return null
  const { source } = account
  const mix = route.feed === 'recommended', radio = route.feed === 'fm'
  const fallback = mix ? cn('风格推荐', 'Style mix') : radio ? cn('默认', 'Default') : cn('全部日期', 'All dates')
  const title = mix ? cn('推荐类型', 'Mix category') : radio ? cn('听歌模式', 'Radio mode') : cn('选择日期', 'Choose date')
  return (
    <MenuButton
      cls="pill account-variant"
      title={title}
      disabled={busy || writing}
      content={[{ id: '', name: fallback }, ...variants].map((v) => (
        <Choice
          key={v.id}
          icon={accountFeedIcons(source)[route.feed]}
          active={(selectedVariant ?? '') === v.id}
          click={() => void run({ ...base, op: 'feed', feed: route.feed, page: 1, variant: v.id || undefined })}
        >
          {variantName(v, source, en)}
        </Choice>
      ))}
    >
      {variantName(variants.find((v) => v.id === selectedVariant), source, en) ?? (mix || radio ? fallback : title)}
    </MenuButton>
  )
}
