import type { Bridge } from '../../../../shared/model'
import type { SearchPage } from '../../../../shared/lookup'
import { sourceName } from '../../../../shared/catalogue'
import { favoritePlaylistTag, favoriteVideoTag, localVideoFeed } from '../../../../shared/recommendations'
import { profileTabs } from '../../../../shared/profiles'
import { missedPages } from '../../../../core/appendPage'
import type { Result, filterChoices } from './catalogueResult'

type Page = Awaited<ReturnType<Bridge['discover']>>
type Translate = (zh: string, en: string) => string

// 有的接口只返回分类、受限说明或后续游标，不能把这些响应当作空详情。
export function emptyCatalogue(
  response: Page,
  kind: string,
  term: string,
  target: string,
  firstId: boolean,
  lookup?: SearchPage
) {
  const { items, songs, notes, more, photos, album, ncGap, bili, kg, xm } = response
  return (
    !lookup?.failed.length &&
    !songs.length &&
    !items.length &&
    !notes?.length &&
    !photos?.length &&
    !bili &&
    !kg &&
    !xm &&
    !album &&
    !ncGap &&
    kind !== 'saved' &&
    !(
      more &&
      (kind.endsWith('Id') ||
        (target === 'KG' && kind === 'mvTop') ||
        (target === 'YY' && localVideoFeed(term)))
    ) &&
    !(target === 'QQ' && ['related', 'programSearch', 'qqLists'].includes(kind)) &&
    (firstId || !profileTabs(target, kind, term).length)
  )
}

export function emptyNotice(cn: Translate, target: string, term: string, failed?: string[]) {
  return failed?.length
    ? cn('未能加载 ', 'Unavailable ') + failed.map(sourceName).join(' · ')
    : term === favoritePlaylistTag && target === 'YY'
      ? cn(
          '暂无更多作品。可先在精选悦单中收藏音悦台悦单。',
          'No more videos. Save a YinYueTai playlist first.'
        )
      : term === favoriteVideoTag && target === 'YY'
        ? cn(
            '暂无更多作品。可先收藏带艺人信息的音悦台 MV。',
            'No more videos. Save a YinYueTai MV with artist credits first.'
          )
        : cn('没有可用内容', 'No results')
}

export function kugouFilters(kg: Page['kg'], choices: ReturnType<typeof filterChoices>) {
  return choices.kg
    ? {
        ...kg,
        tags: kg?.tags?.length ? kg.tags : choices.kg.tags,
        bookRanks: choices.kg.bookRanks?.length ? choices.kg.bookRanks : kg?.bookRanks,
        periods: kg?.periods?.length ? kg.periods : choices.kg.periods,
        chartIssues: kg?.chartIssues?.length ? kg.chartIssues : choices.kg.chartIssues,
        chartIssue: kg?.chartIssue ?? choices.kg.chartIssue
      }
    : kg
}

export function lookupNotice(cn: Translate, data: SearchPage) {
  if (data.responded) return cn('已有来源返回，暂无匹配', 'No matches from responding sources')
  const issue = Object.values(data.issues)[0]
  switch (issue) {
    case 'yyDns':
      return cn(
        '音悦台搜索域名解析失败，可粘贴公开 MV 链接。',
        'Search DNS lookup failed. Paste a public YinYueTai MV link.'
      )
    case 'yyProtocol':
      return cn('音悦台要求官网请求信息（1102）', 'YinYueTai requires website request information (1102)')
    case 'hfMaintenance':
    case 'timeout':
    case 'restricted':
      return catalogueError(cn, issue)
    default:
      return cn('暂时无法访问音源', 'Sources unavailable')
  }
}

export function catalogueError(
  cn: Translate,
  reason: string | undefined,
  context?: { target: string; kind: string; term: string }
) {
  switch (reason) {
    case 'hfMaintenance':
      return cn('HiFiTi 正在维护，请稍后重试。', 'HiFiTi is under maintenance. Try again later.')
    case 'yyWebsite':
      return cn(
        '官网频道加载失败，可切回默认分类查看精选悦单。',
        'Website channel unavailable. Choose Default for selected playlists.'
      )
    case 'yyProtocol':
      return cn(
        '音悦台要求官网请求信息（1102），请在官网查看。',
        'YinYueTai requires website request information (1102). Open the website.'
      )
    case 'yyDns':
      return cn(
        '无法解析音悦台服务域名，可尝试公开 MV 或悦单链接。',
        'YinYueTai service name could not be resolved. Try a public MV or playlist link.'
      )
    case 'certificate':
      return cn('来源证书验证失败，连接已停止', 'Source certificate validation failed')
    case 'restricted':
      if (context?.target === 'GG' && context.kind === 'userId')
        return cn('咕咕音乐限制查看此用户的资料和作品。', 'Access to this profile and its posts is restricted.')
      return context?.target === 'HK' && context.kind === 'mv'
        ? cn(
            '好看视频搜索受限，可粘贴公开视频链接或输入 vid: 加视频编号。',
            'Haokan search is restricted. Paste a public video link or enter vid: followed by the video ID.'
          )
        : context?.target === 'XM' && /^radio(Desc)?Id$/.test(context.kind) && /^\d+$/.test(context.term)
          ? cn('喜马拉雅限制了此专辑的节目列表', 'Ximalaya restricts the episode list for this album')
          : cn('来源限制访问', 'Access restricted')
    case 'qqRadioEmpty':
      return cn('QQ 音乐暂未返回该电台的节目，请稍后重试。', 'QQ Music returned no tracks for this station. Try again later.')
    case 'missing':
      return cn(
        '未找到这项资源。请核对音源和编号，资源也可能已下架。',
        'Item not found. Check the source and ID. The item may have been removed.'
      )
    case 'network':
      return cn(
        '未能获取音源数据，请检查网络或稍后重试。',
        'Could not retrieve data. Check your connection or try again later.'
      )
    case 'limited':
      return cn('请求过于频繁', 'Rate limited')
    case 'timeout':
      return cn('请求超时', 'Request timed out')
    case 'offline':
      return cn('来源地址失效', 'Endpoint unavailable')
    case 'format':
      return cn('无法解析来源数据', 'Unexpected response')
    default:
      return cn('暂时无法加载，请重试', 'Unavailable. Try again.')
  }
}

// 只有最初接收预览的那次访问可以补齐。停留在详情期间保留返回栈位置，提前返回则使用最新滚动位置。
export function finishPreview(entry: Result, key: number, data?: SearchPage, y = entry.y): Result {
  if (entry.loadingKey !== key) return entry
  return {
    ...entry,
    ...data,
    loadingKey: undefined,
    settledKey: key,
    y,
    incomplete: !data,
    pending: data ? missedPages(undefined, entry.page, data.failed) : entry.pending
  }
}
