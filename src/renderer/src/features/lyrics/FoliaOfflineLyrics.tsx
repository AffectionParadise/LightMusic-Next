import { ListViewport } from '../../ui/ListViewport'
import { useEffect, useState } from 'react'
import type { Command } from '../../../../shared/model'
import type { Line } from '../../../../core/lyrics'
import { ClearField } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { decode } from './foliaAiFeedback'

type Query = Extract<Command, { type: 'offlineLyrics' }>
type Result = {
  ok?: boolean
  online?: boolean
  private?: boolean
  changed?: boolean
  failed?: boolean
  indexed: number
  matches: { key: string; id?: number; title: string; artist: string; album: string; exact: boolean; identity?: string }[]
  count: number
  partial?: boolean
  skipped: number
  lines: Line[]
  empty?: boolean
  tooMany?: boolean
}

export function FoliaOfflineLyrics({ en, disabled, open }: { en: boolean; disabled: boolean; open: (rows: Line[]) => void }) {
  const cn = (zh: string, english: string) => en ? english : zh
  const [expanded, toggle] = useState(false)
  const [keyword, change] = useState('')
  const [indexed, ready] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, show] = useState<Result>()
  const [message, notify] = useState('')
  useEffect(() => () => { void window.light.send({ type: 'offlineLyrics', action: 'clear' }) }, [])
  async function request(q: Query) {
    setBusy(true)
    notify('')
    try {
      const raw = await window.light.send(q)
      if (!raw) return
      const response = decode<Result>(raw)
      if (response?.private) return notify(cn('隐私播放期间不联网查词。', 'Online lookup is disabled in private playback.'))
      if (response?.changed) {
        show(undefined)
        return notify(cn('歌曲或隐私状态已变化，请重新查找。', 'Playback changed. Search again.'))
      }
      if (response?.failed) return notify(cn('AMLL 请求失败，请检查输入或稍后重试。', 'AMLL request failed. Check your input or retry later.'))
      if (response?.empty) return notify(cn('没有可归档的歌曲。', 'No tracks to archive.'))
      if (response?.tooMany) return notify(cn('超过 5000 首，请分批加入队列。', 'Use queue batches of up to 5,000 tracks.'))
      if (!response?.ok) throw Error()
      if (q.action === 'archive') {
        notify(cn('已归档 ' + response.count + ' 首，跳过 ' + response.skipped + ' 首。详见包内 manifest.json。',
          response.count + ' exported, ' + response.skipped + ' skipped. See manifest.json for details.'))
      } else if (q.action === 'select' || q.action === 'onlineSelect') {
        open(response.lines)
        toggle(false)
      } else {
        if (q.action === 'scan') ready(true)
        show(response)
      }
    } catch {
      notify(cn('无法完成操作。请核对文件、权限或隐私模式后重试。', 'Check the file, permissions and private mode, then retry.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="fia-offline">
      <button className="pill" type="button" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
        {cn('AMLL 查找与离线归档', 'AMLL search and offline archives')}
      </button>
      <Reveal>{expanded && <div className="fia-editor">
        <p>{cn('选择本机 TTML 目录。留空匹配当前歌曲，输入 QQ:88 或 NC:88 精确匹配来源及编号。关闭窗口后清除索引。',
          'Choose a local TTML folder. Leave blank to match the current song or use QQ:88 or NC:88 for an exact ID. Closing the panel clears the index.')}</p>
        <div className="fia-tools">
          <ClearField value={keyword} change={change} maxLength={256} clearLabel={cn('清除搜索', 'Clear search')}
            searchIcon="search" aria-label={cn('查找 AMLL 歌词', 'Find AMLL lyrics')}
            placeholder={cn('曲名、歌手或编号', 'Title, artist or ID')}
            onKeyDown={e => { if (e.key === 'Enter' && !busy && !e.nativeEvent.isComposing)
              void request({ type: 'offlineLyrics', action: indexed ? 'find' : 'scan', keyword }) }} />
          <button className="pill" disabled={busy} onClick={() => void request({ type: 'offlineLyrics', action: 'scan', keyword })}>
            {cn('选择目录', 'Choose folder')}
          </button>
          <button className="pill" disabled={busy || !indexed} onClick={() => void request({ type: 'offlineLyrics', action: 'find', keyword })}>
            {cn('本机查找', 'Search locally')}
          </button>
          <button className="pill" disabled={busy || !keyword.trim()}
            onClick={() => void request({ type: 'offlineLyrics', action: 'online', keyword })}>
            {cn('联网查找', 'Search online')}
          </button>
        </div>
        <p>{cn('联网查找会把输入框中的文字发给 api.amll.dev。选择在线结果时读取对应的 TTML，关闭窗口后清除缓存。',
          'Online search sends the text above to api.amll.dev. Picking a result loads its TTML. Closing the dialog clears the cache.')}</p>
        <Reveal>{result && <>
          <p>{result.online ? cn('在线候选 ' + result.count + ' 份。', result.count + ' online matches.') :
            cn('索引 ' + result.indexed + ' 份，匹配 ' + result.count + ' 份，最多列出 60 份。', result.count + ' of ' +
            result.indexed + ' matched. Up to 60 shown.')}
            {result.partial && (result.online ? cn('最多列出 30 份，请细化关键词。', 'Up to 30 shown. Refine your query.') :
              cn('已达扫描上限，请选择子目录。', 'Scan limit reached. Choose a subfolder.'))}
            {disabled && cn('请先关闭当前工程。', 'Close the current project first.')}</p>
          <ListViewport en={en} className="fia-results">
            {result.matches.map(item => <button key={item.key} className="pill" disabled={disabled || busy}
              onClick={() => void request({ type: 'offlineLyrics', action: result.online ? 'onlineSelect' : 'select', key: item.key })}>
              {[item.exact && cn('编号匹配', 'ID match'), item.identity, item.id && item.identity !== 'AMLL:' + item.id && 'AMLL:' + item.id, item.title, item.artist, item.album].filter(Boolean).join(' · ')}
            </button>)}
          </ListViewport>
        </>}</Reveal>
        <p>{cn('离线导出 ZIP，含 FIA、增强 LRC 和跳过清单。读取本机歌词和获准的临时缓存，不联网补词。总量上限 32 MiB。',
          'Save FIA, enhanced LRC and a skip report in a ZIP. Uses local files and permitted cached lyrics only. Limit 32 MiB.')}</p>
        <div className="fia-tools">
          <button className="pill" disabled={busy} onClick={() => void request({ type: 'offlineLyrics', action: 'archive', scope: 'local' })}>
            {cn('归档本地曲库', 'Archive local library')}
          </button>
          <button className="pill" disabled={busy} onClick={() => void request({ type: 'offlineLyrics', action: 'archive', scope: 'queue' })}>
            {cn('归档当前队列', 'Archive queue')}
          </button>
          <Reveal mode="inline">{busy && <button className="pill" onClick={() => void window.light.send({ type: 'offlineLyrics', action: 'cancel' })}>
            {cn('取消', 'Cancel')}
          </button>}</Reveal>
        </div>
        <Reveal>{message && <p role="status">{message}</p>}</Reveal>
      </div>}</Reveal>
    </div>
  )
}
