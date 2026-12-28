import { useLayoutEffect, useRef, useState } from 'react'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { useLayerClosing } from '../../ui/Popups'
import './pluginSearch.css'

type Item = { key: string; title: string; artist: string; restricted: boolean }

export function PluginSearch({ id, en }: { id: string; en: boolean }) {
  const closing = useLayerClosing()
  const active = useRef('')
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState(false)
  const [items, setItems] = useState<Item[]>()
  const [error, setError] = useState('')
  const [starting, setStarting] = useState('')
  function cancel() {
    const token = active.current
    active.current = ''
    if (token) void window.light.send({ type: 'lxSearchCancel', token })
  }
  useLayoutEffect(() => {
    if (closing) cancel()
    return cancel
  }, [closing])
  function change(text: string) {
    cancel()
    setQuery(text)
    setItems(undefined)
    setPending(false)
    setStarting('')
    setError('')
  }
  async function find() {
    if (!query.trim() || pending || closing) return
    cancel()
    const token = crypto.randomUUID()
    active.current = token
    setError('')
    setPending(true)
    setItems(undefined)
    try {
      const reply = await window.light.send({ type: 'lxSearch', id, query: query.trim(), token })
      if (active.current !== token) return
      if (reply.startsWith('{"items":')) setItems(JSON.parse(reply).items)
      else setError(reply)
    } catch {
      if (active.current === token) setError(en ? 'Search failed. Try again.' : '搜索失败，请重试')
    } finally {
      if (active.current === token) setPending(false)
    }
  }
  async function play(key: string) {
    const token = active.current
    if (!token || starting || closing) return
    setError('')
    setStarting(key)
    try {
      const reply = await window.light.send({ type: 'lxPlay', token, key })
      if (active.current === token) setError(reply)
    } catch {
      if (active.current === token) setError(en ? 'Playback failed.' : '播放失败，请重试')
    } finally {
      if (active.current === token) setStarting('')
    }
  }
  return (
    <div className="lx-catalog">
      <form noValidate onSubmit={e => { e.preventDefault(); void find() }}>
        <ClearField
          className="pattern" value={query} change={change} maxLength={120}
          aria-label={en ? 'Search this plugin' : '搜索当前插件'}
          placeholder={en ? 'Search tracks in this plugin' : '在此插件中搜索曲目'}
          clearLabel={en ? 'Clear' : '清空'}
        />
        <button className="pill primary" type="submit" disabled={!query.trim() || pending}>
          {pending ? <BusyIcon /> : <Icon name="search" size={16} />}
          {en ? 'Search' : '搜索'}
        </button>
      </form>
      <Reveal>{error && <p role="alert">{error}</p>}</Reveal>
      <Reveal>
        {items && (items.length ? (
          <div className="lx-hits" aria-label={en ? 'Plugin tracks' : '插件曲目'} role="group">
            {items.map(x => (
              <button key={x.key} type="button" disabled={x.restricted || !!starting}
                aria-label={[x.restricted ? (en ? 'Restricted' : '受限') : (en ? 'Play' : '播放'), x.title, x.artist].join(' ')}
                onClick={() => void play(x.key)}>
                <span dir="auto">{x.title}{x.artist && <small>{x.artist}</small>}</span>
                {x.restricted ? <small>{en ? 'Restricted' : '受限'}</small>
                  : starting === x.key ? <BusyIcon /> : <Icon name="playSolid" size={16} />}
              </button>
            ))}
          </div>
        ) : <p role="status">{en ? 'No matching tracks.' : '没有找到可用曲目，试试其他关键词'}</p>)}
      </Reveal>
    </div>
  )
}
