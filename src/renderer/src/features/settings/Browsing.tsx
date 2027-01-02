import { Reveal } from '../../ui/Disclosure'
import { useState } from 'react'
import type { Shared } from '../../lib/appContract'
import { SegmentSetting } from '../../ui/Controls'
import { askUser } from '../../ui/DecisionDialog'
import { clearMemory, effectiveRetention, recall } from '../../ui/browseMemory'
import { discoverSource, launchPage, visiblePage } from '../../../../core/browseMemory'
import { sectionNames } from '../catalogue/sectionNames'
import { recommendations, favoritePages, startupChoices } from '../../../../core/libraryPage'
import { selectableSources } from '../../../../shared/sources'
import { sourceName, supports } from '../../../../shared/catalogue'
import { sourceSectionOwner, sourceSections } from '../../../../shared/sourceSections'
import { SettingExplanation } from './SettingExplanation'
import './browsing.css'

type Props = Pick<Shared, 's' | 'en' | 'set'>
const targets = [
  ['local', '本地音乐', 'Local music'], ['liked', '我的收藏', 'Favorites'],
  ['history', '播放历史', 'History'], ['queue', '播放队列', 'Play queue'],
  ['downloads', '下载管理', 'Downloads'], ['search', '搜索', 'Search'],
  ['discover', '推荐', 'Discover'], ['annual', '听歌报告', 'Listening report'],
  ['discover:rank', '榜单', 'Charts'], ['discover:hot', '歌单', 'Playlists'],
  ['discover:newAlbum', '专辑', 'Albums'], ['discover:singers', '歌手', 'Artists'],
  ['discover:hotRadio', '电台', 'Radio'], ['discover:mvTop', 'MV', 'MV'], ['find-user', '用户', 'Users']
]
const favorites = [
  ['歌曲','Songs'], ['歌单','Playlists'], ['榜单','Charts'], ['专辑','Albums'],
  ['歌手','Artists'], ['电台','Radio'], ['MV','MV'], ['用户','Users']
]
export function StartupPage({ s, set, en }: Props) {
  const p = s.prefs
  const t = (zh: string, english: string) => en ? english : zh
  const mode = p.rememberLibraryPage ? 'last' : p.fixedPage ? 'fixed' : 'home'
  const page = launchPage(s)
  const pages = targets.filter(([key]) => visiblePage(key, p)).map(([key, zh, english]) => [key, t(zh, english)])
    .concat(s.lists.slice(2).map((l) => [l.id, l.title]))
  const source = (page.section && sourceSectionOwner(page.section)) || discoverSource(
    mode === 'fixed' ? p.fixedSource : recall('source', 'online.' + page.page),
    mode !== 'fixed' && p.rememberSources ? s.sourceMemory.discover : undefined
  )
  const stations = selectableSources.filter((id) =>
    recommendations.some((key) => supports(id, key)) || sourceSections(id).length)
  const sections = (site: string) => Object.entries(sectionNames(site, en))
    .filter(([key]) => key !== 'saved' && supports(site, key))
  const tabs = startupChoices(page.page)
  const options = page.page === 'liked' ? favoritePages.map((key, i) => [key, favorites[i][+en]]) :
    tabs ? tabs.items.map(([key, zh, english]) => [key, t(zh, english)]) :
    page.page === 'discover' ? sections(source) : []
  const section = page.page === 'liked' ? page.favorite :
    tabs ? mode === 'fixed' && p.fixedSection ? p.fixedSection : p.rememberTabs && recall('tab', tabs.key) :
    page.section || page.page.split(':')[1]
  const sectionName = options.find(([key]) => key === section)?.[1]
  const preview = [pages.find(([key]) => key === page.page)?.[1] || pages[0][1],
    page.page === 'discover' && sourceName(source), sectionName]
  const select = (pref: 'fixedPage' | 'fixedSection' | 'fixedSource', title: string,
    data: string[][], current: string, change: (key: string) => void) => (
    <SettingExplanation pref={pref} title={title} en={en}>
      <label><span>{title}</span>
        <select value={current} onChange={(e) => change(e.target.value)}>
          {data.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </label>
    </SettingExplanation>
  )
  const pick = (key: string) => set({
    rememberLibraryPage: false, fixedPage: key,
    fixedSource: key === 'discover' ? 'NC' : '',
    fixedSection: key === 'discover' ? sections('NC')[0]?.[0] ?? '' : key === 'liked' ? 'song' : startupChoices(key)?.items[0][0] ?? ''
  })
  const title = t('启动页面', 'Startup page')
  return <>
    <SettingExplanation pref="rememberLibraryPage" title={title} en={en}>
      <SegmentSetting title={title} value={mode}
        options={[['last', t('上次浏览', 'Last page')], ['fixed', t('固定页面', 'Fixed')], ['home', t('默认首页', 'Default')]]}
        change={(next) => next === 'fixed' ? pick(page.page) :
          set({ rememberLibraryPage: next === 'last', fixedPage: '', fixedSection: '', fixedSource: '' })} />
    </SettingExplanation>
    <Reveal>
      {mode === 'fixed' && <>
        {select('fixedPage', t('打开页面', 'Open page'), pages, page.page, pick)}
        <Reveal>
          {page.page === 'discover' && select('fixedSource', t('推荐音源', 'Source'),
            stations.map((site) => [site, sourceName(site)]), source,
            (id) => set({ fixedSource: id, fixedSection: sections(id)[0]?.[0] ?? '' }))}
        </Reveal>
        <Reveal>
          {!!options.length &&
            select('fixedSection', t('起始分类', 'Section'), options, section || options[0][0],
              (fixedSection) => set({ fixedSection }))}
        </Reveal>
      </>}
    </Reveal>
    <div className="startup-preview" role="status">
      <span>{t('下次打开主窗口', 'Next main window')}</span>
      <strong>{preview.filter(Boolean).join('  ›  ')}</strong>
      <Reveal>
        {mode === 'fixed' && page.page !== p.fixedPage && <small>{t('原页面不可用，已回退到本地音乐。', 'Page unavailable. Using Local music.')}</small>}
      </Reveal>
    </div>
  </>
}

export function ManageMemory({ en }: Pick<Props, 'en'>) {
  const t = (zh: string, english: string) => en ? english : zh
  const [scope, select] = useState('')
  const [notice, show] = useState('')
  const groups = [
    ['', '全部浏览记忆', 'All browsing data'], ['online.', '在线栏目与音源', 'Online sections & sources'],
    ['local.', '本地音乐', 'Local music'], ['list.', '歌单与列表', 'Playlists & lists'],
    ['favorites.', '收藏', 'Favorites'], ['search.', '搜索草稿与分类', 'Search drafts & tabs'],
    ['downloads.', '下载管理', 'Downloads'], ['history.', '播放历史视图', 'History view'],
    ['queue.', '播放队列', 'Play queue'], ['podcasts.', '播客订阅', 'Podcasts'],
    ['wall.', '封面选歌', 'Cover browser'],
    ['home.', '家庭媒体库', 'Home library'], ['styles.', '歌词样式', 'Lyric styles'],
    ['commands.', '命令面板', 'Commands'], ['settings.', '设置', 'Settings']
  ]
  async function clear() {
    const title = t('清除浏览记忆', 'Clear browsing data')
    const target = groups.find(([key]) => key === scope)!
    const answer = await askUser({ kind: 'settings', danger: true, title,
      description: t('清除后下次打开时生效。保留音乐、歌单、收藏、播放历史、搜索记录和固定启动页。',
        'Applies next time you open the view. Music, playlists, favorites, history, searches and fixed startup page are kept.'),
      items: [{ title: target[en ? 2 : 1] }], confirm: t('确认清除', 'Clear') })
    if (answer !== 'confirm') return
    const error = !scope || scope === 'online.' || scope === 'favorites.' ? await window.light.send({
      type: 'clearBrowsing', scope: scope === 'favorites.' ? 'favorites' : scope ? 'sources' : 'all'
    }) : ''
    show(!error && clearMemory(scope) ? t('已清除所选记忆', 'Selected data cleared') : t('清除失败，请重试', 'Unable to clear. Try again.'))
  }
  return <div className="browse-management">
    <label><span>{t('清除范围', 'Clear scope')}</span>
      <select value={scope} onChange={(e) => { select(e.target.value); show('') }}>
        {groups.map(([key, zh, english]) => <option key={key} value={key}>{t(zh, english)}</option>)}
      </select>
    </label>
    <div><span role="status">{notice || t(`仅保存在本机，浏览位置保留 ${effectiveRetention()} 天。`, `Local only. Positions expire after ${effectiveRetention()} days.`)}</span>
      <button className="pill" onClick={() => void clear()}>{t('清除浏览记忆', 'Clear browsing data')}</button>
    </div>
  </div>
}
