import type { Model, useConnections, Tr } from './useConnections'
import { tool, Address, Output, Input } from './ExternalPlayer'
import { useId, useState } from 'react'
import { ClearField } from '../../ui/Inputs'
import { Card, Button } from './ConnectionCards'
import { MessagesSquare, Plug, Cable, HardDrive } from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import type { SettingSection } from './SettingsPanel'
import { FoliaAiConnection } from '../lyrics/FoliaAiConnection'
import { AccountCard, FoliaLibrary } from './ConnectionAccounts'
import './connections.css'

function Discord({ m }: { m: Model }) {
  const { tr, c, toggle, change } = tool(m, 'discord')
  const field = useId()
  const [editing, edit] = useState(false),
    [id, update] = useState('')
  const valid = /^\d{16,24}$/.test(id.trim())
  return (
    <Card
      m={m}
      id="discord"
      title="Discord Rich Presence"
      enabled={editing || c.discord}
      toggle={(v) => {
        edit(v)
        update(c.appId)
        if (!v) void change({ discord: false })
      }}
      icon={MessagesSquare}
      detail={tr(
        '在 Discord 桌面端分享歌曲，默认暂停时清除动态。隐私模式下停止分享。',
        'Share your song with the Discord desktop app. Clears by default on pause and always in private mode.'
      )}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (valid && (await change({ appId: id.trim(), discord: true }))) edit(false)
        }}
      >
        <div className="cx-field">
          <label htmlFor={field}>{tr('应用 ID（16 至 24 位数字）', 'Application ID (16–24 digits)')}</label>
          <ClearField
            id={field}
            inputMode="numeric"
            aria-label={tr('Discord 应用 ID', 'Discord Application ID')}
            clearLabel={tr('清空应用 ID', 'Clear application ID')}
            maxLength={24}
            value={editing ? id : c.appId}
            change={(value) => {
              edit(true)
              update(value)
            }}
          />
        </div>
        <small>
          {tr(
            '使用你在 Discord 开发者门户创建的应用 ID。无需提供密钥或用户令牌。',
            'Enter your application ID from the Discord developer portal. No client secret or user token is needed.'
          )}
        </small>
        {editing && (
          <button disabled={!valid} className="pill primary">
            <Plug size={14} />
            {tr('应用并连接', 'Apply & connect')}
          </button>
        )}
      </form>
      {toggle(
        'shareArtist',
        tr('分享歌手', 'Share artist'),
        tr('将歌手姓名添加到活动状态。', 'Include the artist in the activity.')
      )}
      {toggle(
        'shareAlbum',
        tr('分享专辑', 'Share album'),
        tr('在歌手旁显示专辑名称。', 'Include the album title.')
      )}
      {toggle(
        'sharePaused',
        tr('暂停时保留动态', 'Keep activity on pause'),
        tr('暂停后显示暂停标记并隐藏计时。', 'Show a paused label without a timer.')
      )}
      {toggle(
        'shareCover',
        tr('分享公开封面', 'Share public artwork'),
        tr(
          '仅向 Discord 发送可识别的 QQ 音乐和网易云音乐公开专辑图地址。',
          'Send only recognized public QQ Music and NetEase album image URLs to Discord.'
        )
      )}
      {toggle(
        'showTime',
        tr('显示已播放时间', 'Show elapsed time'),
        tr('根据当前位置和播放速度计算。', 'Calculated from the playback position and speed.')
      )}
    </Card>
  )
}
function LyricsApi({ m }: { m: Model }) {
  const { c, tr, change, toggle } = tool(m, 'lyrics')
  return (
    <Card
      m={m}
      id="lyrics"
      icon={Cable}
      title={tr('本机歌词接口', 'Local lyric API')}
      enabled={c.lyrics}
      toggle={(v) => change({ lyrics: v })}
      detail={tr(
        '允许本机应用免令牌读取当前歌词 JSON。接口只读，默认端口为 32109。',
        'Local apps can read lyric JSON without a token. Read only, on port 32109 by default.'
      )}
    >
      <Address m={m} id="lyrics" />
      {toggle(
        'translations',
        tr('输出翻译和罗马音', 'Translation and romaji'),
        tr(
          '未提供的字段会省略。此开关不影响播放页。',
          'Omit missing fields. The player display stays unchanged.'
        )
      )}
      {toggle(
        'words',
        tr('保留逐字时间', 'Word timing'),
        tr(
          '提供音源已有的逐字时间。关闭后仅返回行时间。',
          'Include available word timings, or use line timings only.'
        )
      )}
    </Card>
  )
}
export function connectionSections(
  en: boolean,
  s: Shared['s'],
  open: Shared['open'],
  model: ReturnType<typeof useConnections>
): SettingSection[] {
  const tr: Tr = (a, b) => (en ? b : a)
  const m = { ...model, tr, en, normal: s.prefs.style === 'normal' }
  return [
    {
      title: tr('直播输出', 'Broadcast'),
      keywords:
        'OBS 浏览器源 直播 透明背景 推流 投屏 浏览器源 字号 颜色 延迟 browser source transparent streaming overlay delay',
      entries: [tr('OBS 浏览器源', 'OBS browser source')],
      body: <Output m={m} />
    },
    {
      title: tr('歌词接口', 'Lyric API'),
      keywords: '接口 API 32109 只读 JSON 翻译 逐字 罗马音 lyric',
      body: <LyricsApi m={m} />
    },
    {
      title: tr('Folia AI', 'Folia AI'),
      keywords:
        'Folia AI 远程 AI 远程服务 API Key OpenAI Gemini Anthropic 模型 分词 歌曲主题 自动分词 自动主题 daily limit remote service',
      entries: [tr('远程 AI 服务', 'Remote AI service'), 'OpenAI', 'Gemini', 'Anthropic'],
      body: <FoliaAiConnection en={en} />
    },
    {
      title: tr('舞台输入', 'Stage input'),
      keywords: '舞台模式 外部 输入 PlayerCap Stage API Now Playing timestamp WebSocket 8765 9863',
      body: <Input m={m} />
    },
    {
      title: tr('音乐服务', 'Music services'),
      keywords:
        'Navidrome Subsonic OpenSubsonic Jellyfin Emby Plex WebDAV Nextcloud ownCloud 自建 媒体库 家庭音乐库 局域网 服务器 本地音乐',
      entries: ['Navidrome', 'Jellyfin', 'Emby', 'Plex', 'Subsonic', 'WebDAV'],
      body: (
        <>
          <AccountCard m={m} id="navidrome" />
          <section className="cx">
            <div className="cx-head">
              <i>
                <HardDrive size={20} />
              </i>
              <div>
                <strong>{tr('家庭媒体库', 'Home library')}</strong>
                <small>
                  {s.home?.host ||
                    tr(
                      'Jellyfin、Emby、Plex、Subsonic、WebDAV 与播放书签。',
                      'Jellyfin, Emby, Plex, Subsonic, WebDAV and bookmarks.'
                    )}
                </small>
              </div>
              <Button icon="homeLibrary" click={() => open('homeLibrary')}>
                {tr('管理', 'Manage')}
              </Button>
            </div>
          </section>
        </>
      )
    },
    {
      title: tr('同步与动态', 'Sync & presence'),
      keywords:
        'Folia 视觉 动效 同步服务器 主题同步库 单曲配色 导入 导出 ZIP JSON R2 sync server theme library Discord Rich Presence 动态 分享 配置',
      entries: [
        tr('Folia 同步服务器', 'Folia sync server'),
        tr('Folia 主题同步库', 'Folia theme library'),
        'Discord Rich Presence'
      ],
      body: (
        <>
          <AccountCard m={m} id="sync" />
          <FoliaLibrary m={m} />
          <Discord m={m} />
        </>
      )
    }
  ]
}
