import { useEffect, useRef, useState } from 'react'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { askUser } from '../../ui/DecisionDialog'
import { ClearField } from '../../ui/Inputs'
import { Layer, useDialogFocus, useLayerClosing } from '../../ui/Popups'
import { accountError, currentSession, requestAccount } from './session'
import './cloudPlaylist.css'

type Props = { en: boolean; revision: number; refresh: () => void }

export function CloudPlaylist({ disabled, ...props }: Props & { disabled: boolean }) {
  const [open, show] = useState(false)
  return (
    <>
      <button type="button" className="pill cloud-playlist-launch" disabled={disabled}
        aria-haspopup="dialog" onClick={() => show(true)}>
        {props.en ? 'New cloud playlist' : '新建云端歌单'}
      </button>
      <Layer portal>
        {open && <Editor {...props} close={() => show(false)} />}
      </Layer>
    </>
  )
}

function Editor({ en, revision, refresh, close }: Props & { close: () => void }) {
  const t = (cn: string, english: string) => en ? english : cn
  const title = t('新建云端歌单', 'New cloud playlist')
  const dialog = useDialogFocus<HTMLElement>('cloud-playlist', '.cloud-playlist-launch')
  const closing = useLayerClosing()
  const alive = useRef(false)
  useEffect(() => {
    alive.current = !closing
    return () => { alive.current = false }
  }, [closing])
  const [text, change] = useState('')
  const [phase, transition] = useState<'draft' | 'saving' | 'saved' | 'uncertain'>('draft')
  const [message, report] = useState('')
  const name = text.trim()
  const invalid = [...name].length > 20 || /\p{Cc}/u.test(name)
  const ready = !!name && !invalid && phase === 'draft'
  const busy = phase === 'saving'
  const done = phase === 'saved' || phase === 'uncertain'
  const leave = () => {
    if (busy) return
    close()
    if (done) refresh()
  }
  async function create() {
    if (!ready) return
    const q = { source: 'QQ', revision, op: 'createPlaylist', name } as const
    const answer = await askUser({
      kind: 'playlist', title, description: t('将在当前 QQ 音乐账号创建歌单', 'Create in this QQ Music account') + ' · ' + name,
      confirm: t('确认创建', 'Confirm creation')
    })
    const wanted = () => alive.current && currentSession(q)
    if (answer !== 'confirm' || !wanted()) return
    dialog.current?.focus({ preventScroll: true })
    transition('saving')
    const result = await requestAccount(q, wanted).catch(() => undefined)
    if (!wanted()) return
    if (!result || result.error === 'uncertain') {
      transition('uncertain')
      report(t('创建结果未确认。关闭后核对列表，避免重复创建。', 'Creation not confirmed. Close to check the list before trying again.'))
    } else if (result.error) {
      transition('draft')
      report(result.error === 'unchanged' ? t('已有同名歌单，请换一个名称。', 'A playlist already has this name.') :
        accountError(result.error, en))
    } else {
      transition('saved')
      report(t('已在本人歌单中核对创建结果。', 'Verified in your playlists.'))
    }
  }
  return (
    <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) leave() }}>
      <section className="dialog cloud-playlist" role="dialog" aria-modal="true" tabIndex={-1}
        ref={dialog} aria-label={title} onKeyDown={e => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
            e.stopPropagation()
            leave()
          }
        }}>
        <div className="row">
          <h2>{title}</h2>
          <div className="grow" />
          <Btn title={t('关闭', 'Close')} click={leave} disabled={busy}><Icon name="close" /></Btn>
        </div>
        <div className="body scroll">
          <ClearField className="pattern" clearLabel={t('清除名称', 'Clear name')} value={text} disabled={phase !== 'draft'}
            change={value => { change(value); report('') }} aria-label={t('歌单名称', 'Playlist name')}
            placeholder={t('歌单名称', 'Playlist name')} aria-invalid={invalid} aria-describedby="cloud-playlist-status"
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void create()
              }
            }} />
          <p role="status" id="cloud-playlist-status">
            {busy ? t('正在创建并核对…', 'Creating and checking…') : message ||
              (invalid ? t('请输入 1 至 20 个可见字符。', 'Use 1 to 20 visible characters.') :
                t('QQ 音乐 · 最多 20 个字符', 'QQ Music · Up to 20 characters'))}
          </p>
        </div>
        <div className="row">
          <div className="grow" />
          <button type="button" className="pill primary" disabled={!done && !ready}
            onClick={() => done ? leave() : void create()}>
            {done ? t('查看歌单', 'View playlists') : t('创建', 'Create')}
          </button>
        </div>
      </section>
    </div>
  )
}
