import { useEffect, useState, type RefObject } from 'react'
import { Check } from 'lucide-react'
import { defaults, type State } from '../../../../shared/model'
import { connectionReset, pageReset, type PreferencePage } from '../../../../shared/settingsDefaults'
import { Icon } from '../../ui/Controls'
import { askUser } from '../../ui/DecisionDialog'
import type { useConnections } from './useConnections'

type Props = {
  page: PreferencePage | 'connections'
  title: string
  en: boolean
  active: RefObject<string | undefined>
  s: State
  connections: ReturnType<typeof useConnections>
}

function impact({ page, s, en }: Props) {
  const tr = (zh: string, english: string) => en ? english : zh
  const p = s.prefs
  switch (page) {
    case 'local': {
      const recent = s.history.length > defaults.historyLimit && p.historyLimit !== defaults.historyLimit
      const privacy = !p.historyEnabled || !p.historyReports || p.historyPrivate || !p.historyLimit
      return {
        danger: recent,
        description: [
          tr('保留曲库目录、忽略规则和已补全的信息。', 'Library folders, exclusions and filled metadata are kept.'),
          privacy && tr('将开启播放记录和听歌报告，关闭始终隐私播放。', 'Play history and reports will be on. Always-private playback will be off.'),
          recent && tr(`最近播放列表只保留最新 ${defaults.historyLimit} 首，超出的条目无法还原。播放明细保留。`,
            `Only the latest ${defaults.historyLimit} recent tracks will remain. Removed entries cannot be restored. Detailed play history is kept.`)
        ].filter(Boolean).join(en ? ' ' : '')
      }
    }
    case 'search':
      if (p.searchLimit !== defaults.searchLimit &&
          [s.searches, ...Object.values(s.catalogSearches)].some(list => list.length > defaults.searchLimit))
        return { danger: true, description: tr(
          `各类搜索记录只保留最近 ${defaults.searchLimit} 条，超出的记录无法还原。`,
          `Only the latest ${defaults.searchLimit} searches in each category will remain. Older entries cannot be restored.`
        ) }
      break
    case 'storage':
      return { danger: true, description: tr(
        (p.diskCache ? '关闭并清空音频磁盘缓存。' : '') + '恢复默认容量后可能清理超额缓存，已清理的缓存无法还原。保留目录、下载和备份。',
        (p.diskCache ? 'The disk audio cache will be disabled and cleared. ' : '') + 'Restoring cache limits may permanently remove excess cache. Folders, downloads and backups are kept.'
      ) }
    case 'themes':
      return { description: tr('恢复默认主题和各页面背景。保留已保存的自定义主题、背景方案和图片。',
        'The default theme and page backgrounds will apply. Saved themes, presets and images are kept.') }
    case 'appearance':
      return { description: tr('仅恢复下列外观设置，保留已导入的字体。',
        'Only the appearance settings below will reset. Imported fonts are kept.') }
    case 'lyrics':
      return { description: tr('保留自定义读音、单曲校准和歌词动效方案。桌面歌词窗口保持当前开关状态。',
        'Custom readings, track timing and lyric effects are kept. The desktop lyric window stays open or closed.') }
    case 'output':
      return { description: tr('恢复系统默认输出设备和采样设置，播放可能短暂中断。保留音效方案。',
        'Switching to the system default output and sample format may briefly interrupt playback. Audio presets are kept.') }
    case 'playback':
      return { description: tr('保留当前队列、音效方案和已下载的分析模型。', 'The queue, audio presets and downloaded models are kept.') }
    case 'sources':
      return { description: tr('保留已安装的 LX 音源和账号。', 'Installed LX sources and accounts are kept.') }
    case 'downloads':
      return { description: tr('保留下载目录、现有任务和已下载的文件。', 'Download folders, existing tasks and downloaded files are kept.') }
    case 'network':
      if (p.proxy) return { description: tr('将移除在线代理，后续请求使用默认网络连接。',
        'The proxy will be removed. Future requests will use the default network connection.') }
      break
    case 'general':
      if (en) return { description: 'The interface will switch to Simplified Chinese. Other settings pages are unaffected.' }
      break
    case 'connections':
      return { description: tr('关闭直播叠加层、歌词服务、舞台和 Discord 动态，重置端口及应用 ID。保留关联账号和访问凭据。',
        'Turns off OBS, lyric services, stage and Discord presence. Resets ports and the application ID. Linked accounts and credentials are kept.') }
    case 'shortcuts':
      return { description: tr('自定义按键将恢复默认绑定，快捷键将重新启用。', 'Custom bindings will be reset and shortcuts enabled.') }
    case 'graphics':
      if (p.gpuPreference !== defaults.gpuPreference)
        return { description: tr('显卡偏好在重启轻音后生效。系统材质和频谱样式保持不变。',
          'Restart LightMusic to apply the GPU preference. Material and spectrum styles are kept.') }
      break
    case 'developer':
      return { description: tr('恢复日志和监测选项。已有日志文件保留。', 'Logging and monitoring preferences will reset. Existing log files are kept.') }
  }
  return { description: tr('仅恢复下列设置，其他页面保持不变。', 'Only the settings below will reset. Other pages are unaffected.') }
}

export function PageDefaults(props: Props) {
  const { active, page, title, s, en, connections } = props
  const [status, setStatus] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const config = connections.view?.config
  const integration = page === 'connections' && config ? connectionReset(config) : undefined
  const items = page === 'connections' ? integration?.items : pageReset(page, s).items
  const count = items?.reduce((n, item) => n + item.count, 0) ?? 0
  const tr = (zh: string, english: string) => en ? english : zh
  const label = tr('恢复本页默认值', 'Reset this page')
  const done = !count && status === 'done'
  const busy = status === 'busy'
  const failed = status === 'failed'
  const retry = tr('恢复失败，重试', 'Reset failed · Retry')
  const hint = !items ? tr('正在读取连接设置', 'Reading connection settings')
    : count ? tr(`预览将恢复的 ${count} 项设置`, `Preview ${count} setting${count === 1 ? '' : 's'} before resetting`)
    : tr('本页已是默认设置', 'This page is already at its defaults')

  useEffect(() => {
    if (status !== 'done') return
    const timer = setTimeout(() => setStatus('idle'), 2200)
    return () => clearTimeout(timer)
  }, [status])

  async function reset(button: HTMLButtonElement) {
    const id = active.current
    if (!items || !count || busy || !id) return
    setStatus('busy')
    try {
      // 已渲染标签只用于预览，隐藏选项仍取自共享方案。
      const labels = new Map<string, string>()
      button.closest('.pref-content')?.querySelectorAll<HTMLElement>('.pref-page [data-pref][data-setting-label]')
        .forEach((row) => {
          if (row.closest('.reveal-block[inert]')) return
          const { pref, settingLabel } = row.dataset
          if (pref && settingLabel) labels.set(pref, settingLabel)
        })
      const answer = await askUser({
        kind: 'settings',
        title: tr(`将「${title}」恢复为默认值？`, `Reset ${title} to defaults?`),
        ...impact(props),
        items: items.map(item => {
          const names = item.fields.flatMap(field => labels.get(field) || [])
          const extra = item.count - names.length
          if (names.length && extra) names.push(tr(`另有 ${extra} 项`, `${extra} more`))
          return {
            title: en ? item.en : item.zh,
            detail: names.join(en ? ', ' : '、'),
            badge: tr(item.count + ' 项', String(item.count))
          }
        }),
        confirm: tr('确认恢复', 'Reset defaults')
      })
      if (answer !== 'confirm' || active.current !== id || !button.isConnected) {
        setStatus('idle')
        return
      }
      const ok = page === 'connections'
        ? integration && await connections.send('obs', { type: 'configure', patch: integration.patch })
        : !(await window.light.send({ type: 'resetSettingsPage', page, id }))
      setStatus(ok ? 'done' : 'failed')
    } catch {
      setStatus('failed')
    }
  }

  return (
    <button
      type="button"
      className="pill pref-page-reset"
      data-tip={failed ? retry : hint}
      aria-label={label}
      aria-description={hint}
      aria-busy={busy}
      aria-disabled={!count || busy}
      onClick={event => void reset(event.currentTarget)}
    >
      <span role="status" className="disclosure-label">
        <span aria-hidden={failed || done}>
          <Icon name="resetPage" size={16} />
          <span>{label}</span>
          <span className="reset-short">{tr('恢复', 'Reset')}</span>
        </span>
        <span aria-hidden={!failed}>
          <Icon name="resetPage" size={16} />
          <span>{retry}</span>
          <span className="reset-short">{tr('重试', 'Retry')}</span>
        </span>
        <span aria-hidden={!done}>
          <Check size={16} aria-hidden="true" />
          <span>{tr('已恢复默认值', 'Defaults restored')}</span>
          <span className="reset-short">{tr('已恢复', 'Done')}</span>
        </span>
      </span>
      <span className="pref-reset-count" aria-hidden="true">{count || null}</span>
    </button>
  )
}
