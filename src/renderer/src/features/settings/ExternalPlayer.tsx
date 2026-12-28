import type { Model, Group } from './useConnections'
import { connectionDefaults, type ConnectionOptions, type Endpoint } from '../../../../shared/connections'
import { Entry, Field, Choices, Button, Card } from './ConnectionCards'
import { askUser } from '../../ui/DecisionDialog'
import { Cast, MonitorPlay, SlidersHorizontal, Radio, AudioLines, Eraser } from 'lucide-react'
import { Reveal } from '../../ui/Disclosure'
import { ColorButton } from '../../ui/ColorPicker'
import { ObsArtwork } from './ObsArtwork'

export function tool(m: Model, id: Group) {
  const { view, tr, send } = m,
    c = view?.config ?? connectionDefaults
  const change = (patch: Partial<ConnectionOptions>) => send(id, { type: 'configure', patch })
  function toggle(key: keyof ConnectionOptions, label: string, help: string) {
    return (
      <Entry label={label} help={help}>
        <input
          type="checkbox"
          aria-label={label}
          checked={!!c[key]}
          onChange={(e) => change({ [key]: e.target.checked })}
        />
      </Entry>
    )
  }
  function number(key: keyof ConnectionOptions, label: string, help: string, min?: number, max?: number) {
    return (
      <Entry label={label} help={help}>
        <Field
          label={label}
          value={Number(c[key])}
          min={min}
          max={max}
          commit={(n) => change({ [key]: n })}
        />
      </Entry>
    )
  }
  function options(key: keyof ConnectionOptions, label: string, items: [string, string][], help: string) {
    return (
      <Entry label={label} help={help}>
        <Choices label={label} items={items} value={String(c[key])} select={(k) => change({ [key]: k })} />
      </Entry>
    )
  }
  return { c, tr, change, toggle, number, options }
}
export function Address({ id, m }: { id: Endpoint; m: Model }) {
  const { c, number, tr } = tool(m, id)
  const key = (id + 'Port') as 'obsPort' | 'stagePort' | 'lyricsPort'
  const active = m.view?.services[id] === 'active'
  const url =
    'http://127.0.0.1:' + c[key] + (id === 'lyrics' ? '/v1/lyric' : id === 'obs' ? '/obs#••••••' : '')
  return (
    <>
      {number(
        key,
        tr('本机端口', 'Local port'),
        tr(
          '仅监听 127.0.0.1。修改后立即重连。',
          'Listens on 127.0.0.1 only. Changing the port restarts the service.'
        )
      )}
      <div className="cx-url">
        <code>{url}</code>
        {id === 'stage' && (
          <Button icon="copyUrl" disabled={!active} click={() => m.send(id, { type: 'copyStageAddress' })}>
            {tr('复制地址', 'Copy URL')}
          </Button>
        )}
        <Button
          icon={id === 'stage' ? 'copyToken' : 'copyUrl'}
          disabled={!active}
          click={() => m.send(id, { type: 'copy', target: id })}
        >
          {id === 'stage' ? tr('复制令牌', 'Copy token') : tr('复制地址', 'Copy URL')}
        </Button>
        {id !== 'lyrics' && (
          <Button
            icon="rotateToken"
            disabled={!active}
            click={async () => {
              if (
                (await askUser({
                  kind: 'settings',
                  title: tr('更新访问令牌？', 'Rotate access token?'),
                  description: tr(
                    '现有连接将失效。请在使用此服务的应用中更新地址或令牌。',
                    'Existing clients will need the new address or token.'
                  ),
                  confirm: tr('更新', 'Rotate'),
                  danger: true
                })) === 'confirm'
              )
                void m.send(id, { type: 'rotate', target: id })
            }}
          >
            {tr('重置令牌', 'Rotate')}
          </Button>
        )}
      </div>
    </>
  )
}
export function Output({ m }: { m: Model }) {
  const { c, tr, change, number, toggle, options } = tool(m, 'obs')
  const folia = c.layout === 'folia' && !m.normal
  const view = m.view
  return (
    <Card
      m={m}
      id="obs"
      title={tr('OBS 浏览器源', 'OBS browser source')}
      icon={Cast}
      enabled={c.obs}
      toggle={(v) => change({ obs: v })}
      extra={
        c.obs ? (
          <small>
            {view?.clients || 0} {tr('个客户端', 'clients')}
          </small>
        ) : null
      }
      detail={tr(
        '输出独立歌词画面。主窗口最小化或切换页面时，直播继续。',
        'A separate lyric feed keeps running when you switch pages or minimize the player.'
      )}
    >
      <Address m={m} id="obs" />
      <div
        className="cx-monitor"
        data-clear={c.transparent}
        style={{ color: c.color, textAlign: c.alignment }}
      >
        <div>
          <span>{view?.external ? tr('外部舞台', 'External stage') : tr('本机播放', 'Local player')}</span>
          <Button
            icon={MonitorPlay}
            disabled={view?.services.obs !== 'active'}
            click={() => m.send('obs', { type: 'preview' })}
          >
            {tr('打开实时预览', 'Live preview')}
          </Button>
        </div>
        <b style={{ fontSize: Math.min(36, Math.max(15, c.size * 0.42)) }}>
          {view?.line || view?.title || tr('等待播放', 'Waiting for playback')}
        </b>
      </div>
      {options(
        'layout',
        tr('画面布局', 'Layout'),
        [
          ['line', tr('单行', 'Single')],
          ['pair', tr('当前与下一行', 'Current & next')],
          ['folia', 'Folia']
        ],
        c.layout === 'folia'
          ? tr(
              '跟随播放页的 Folia 样式与参数。普通样式或无时间轴时使用单行。',
              'Uses the player’s Folia style and tuning. Falls back to one line for normal or untimed lyrics.'
            )
          : tr(
              '单行只显示当前歌词。双行在下方预告下一句。',
              'Single shows the current line. Current & next adds the upcoming line below it.'
            )
      )}
      <Reveal>
        {!folia && (
          <div>
            {options(
              'alignment',
              tr('文字对齐', 'Text alignment'),
              [
                ['left', tr('左', 'Left')],
                ['center', tr('居中', 'Center')],
                ['right', tr('右', 'Right')]
              ],
              tr(
                '调整直播画面中的文字位置，播放页和桌面歌词保持原样。',
                'Align text in the overlay. Player and desktop lyrics keep their own alignment.'
              )
            )}
            {number(
              'size',
              tr('字号（像素）', 'Font size (px)'),
              tr('按 OBS 画布像素设置主歌词大小。', 'Main lyric size in browser source pixels.'),
              18,
              144
            )}
            {toggle(
              'showSong',
              tr('显示曲名与歌手', 'Song and artist'),
              tr('在歌词上方显示当前曲目信息。', 'Show playback metadata above lyrics.')
            )}
          </div>
        )}
      </Reveal>
      {options(
        'secondary',
        tr('副歌词', 'Secondary line'),
        [
          ['translation', tr('翻译', 'Translation')],
          ['roman', tr('罗马音', 'Romaji')],
          ['both', tr('两者', 'Both')],
          ['stage', tr('跟随舞台', 'Follow stage')],
          ['off', tr('关闭', 'Off')]
        ],
        tr(
          '可同时显示罗马音和译文，缺少的副轨自动略过。字体与字重沿用歌词设置，外部浏览器使用可用的本机字体。',
          'Show romaji and translation together. Missing tracks are skipped. OBS follows lyric font and weight settings using available local fonts.'
        )
      )}
      <Reveal>
        {folia && (
          <div>
            {options(
              'obsPalette',
              tr('舞台配色', 'Stage palette'),
              [
                ['follow', tr('跟随播放页', 'Follow player')],
                ['custom', tr('独立', 'Custom')],
                ['cover', tr('封面取色', 'Cover')]
              ],
              tr(
                '封面取色只传递颜色。没有可用封面时使用下方强调色。',
                'Cover mode shares only a color. Missing covers use the accent below.'
              )
            )}
            <Reveal>
              {c.obsPalette !== 'follow' && (
                <div>
                  {(['obsAccent', 'obsBackground'] as const).map((field) => {
                    const name =
                      field === 'obsAccent'
                        ? tr('舞台强调色', 'Stage accent')
                        : tr('舞台背景色', 'Stage background')
                    return (
                      <Entry
                        key={field}
                        label={name}
                        help={tr('仅影响 OBS 的 Folia 配色。', 'Only affects the Folia palette in OBS.')}
                      >
                        <ColorButton
                          field={field}
                          title={name}
                          en={m.en}
                          value={c[field]}
                          change={(value) => change({ [field]: value })}
                        />
                      </Entry>
                    )
                  })}
                </div>
              )}
            </Reveal>
          </div>
        )}
      </Reveal>
      <Entry
        label={tr('文字颜色', 'Text color')}
        help={tr(
          '普通布局使用此颜色，Folia 效果可自定配色。',
          'Plain layouts use this color. Effects may override it.'
        )}
      >
        <ColorButton
          title={tr('文字颜色', 'Text color')}
          en={m.en}
          field="obsColor"
          value={c.color}
          change={(color) => change({ color })}
        />
      </Entry>
      {number(
        'delay',
        tr('补偿延迟（毫秒）', 'Output delay (ms)'),
        tr(
          '正值延后画面，负值提前。只影响直播输出。',
          'Positive values delay the image. Only affects broadcast output.'
        ),
        -5000,
        5000
      )}
      {toggle(
        'transparent',
        tr('透明背景', 'Transparent background'),
        tr('关闭后使用深色底，适合单独投屏。', 'Turn off for a dark backdrop on a separate display.')
      )}
      {toggle(
        'hidePaused',
        tr('暂停时隐藏', 'Hide on pause'),
        tr('暂停时淡出直播画面，继续播放后恢复。', 'Fade out while paused and restore on resume.')
      )}
      {toggle(
        'keepMotion',
        tr('直播时保持主窗口动画', 'Keep player animation active'),
        tr(
          '有客户端连接时暂停后台节流，断开后恢复原设置。会增加功耗。',
          'Suspend background throttling while connected. This uses more power.'
        )
      )}
      <ObsArtwork tr={tr} />
      <details>
        <summary>
          <SlidersHorizontal size={15} />
          {tr('在 OBS 中添加浏览器源', 'Add a browser source in OBS')}
        </summary>
        <ol>
          <li>
            {tr(
              '复制上方完整地址。地址含令牌，仅供本机使用。',
              'Copy the full URL. It contains a token for local use only.'
            )}
          </li>
          <li>
            {tr(
              '在 OBS 来源中添加“浏览器”，取消“本地文件”，粘贴地址。',
              'Add a Browser source, turn off Local file, then paste the URL.'
            )}
          </li>
          <li>
            {tr(
              '单行建议 1920 × 320，Folia 建议 1920 × 1080。保持轻音运行。',
              'Try 1920 × 320 for one line or 1920 × 1080 for Folia. Keep LightMusic open.'
            )}
          </li>
        </ol>
      </details>
    </Card>
  )
}
export function Input({ m }: { m: Model }) {
  const { c, tr, change, number, toggle, options } = tool(m, 'stage')
  return (
    <Card
      m={m}
      id="stage"
      title={tr('外部舞台模式', 'External stage')}
      enabled={c.stage}
      toggle={(v) => change({ stage: v })}
      icon={Radio}
      detail={tr(
        '让 OBS 与歌词接口跟随外部播放器。等待输入时使用本机歌词，不改变播放队列。',
        'Route external lyrics to OBS and the lyric API. Local lyrics remain available until input arrives. Your queue stays intact.'
      )}
    >
      {options(
        'source',
        tr('输入来源', 'Input source'),
        [
          ['api', 'Stage API'],
          ['now', 'Now Playing'],
          ['cap', 'PlayerCap']
        ],
        tr(
          'Stage API 接收其他程序推送的歌词。另两项连接本机播放器服务，端口需与服务设置一致。',
          'Stage API accepts lyrics sent by other apps. The other options connect to a local player service using its configured port.'
        )
      )}
      <Reveal>
        {c.source === 'api' && (
          <>
            <Address m={m} id="stage" />
            {toggle(
              'stagePlayerRead',
              tr('允许读取播放器与队列', 'Share player status and queue'),
              tr(
                '持有舞台令牌的本机工具可读取曲名、播放位置和队列，并订阅变化。隐私模式暂停共享。',
                'Local tools with the stage token can read titles, playback time and the queue and subscribe to updates. Private mode stops sharing.'
              )
            )}
            <small>
              {tr(
                '使用 Bearer 令牌提交歌词到 POST /stage/lyrics，进度更新发送到 /stage/lyrics/clock。',
                'Use a Bearer token with POST /stage/lyrics and /stage/lyrics/clock.'
              )}
            </small>
          </>
        )}
      </Reveal>
      <Reveal>
        {c.source === 'now' &&
          number(
            'nowPort',
            'Now Playing',
            tr(
              '连接本机 /api/ws/lyric，自动跟随切歌和播放进度。',
              'Follow tracks and playback over the local /api/ws/lyric socket.'
            )
          )}
      </Reveal>
      <Reveal>
        {c.source === 'cap' && (
          <>
            {number(
              'capPort',
              'PlayerCap',
              tr('连接本机服务。默认端口为 8765。', 'Connect to the local service on port 8765 by default.')
            )}
            <Entry
              label={tr('跟随播放器', 'Follow player')}
              help={tr('选项由 PlayerCap 的服务状态提供。', 'Players are listed by the connected service.')}
            >
              <select
                value={c.player}
                aria-label={tr('跟随播放器', 'Follow player')}
                onChange={(e) => change({ player: e.target.value })}
              >
                <option value="">{tr('自动', 'Automatic')}</option>
                {[...new Set([c.player, ...(m.view?.players ?? [])])].filter(Boolean).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </Entry>
            {options(
              'basis',
              tr('时间轴', 'Timeline'),
              [
                ['play_time', 'play_time'],
                ['timestamp', 'timestamp']
              ],
              tr(
                'play_time 包含播放器补偿，timestamp 使用原始时间。',
                'play_time includes the player offset. timestamp uses original timings.'
              )
            )}
            {toggle(
              'sticky',
              tr('保留最后的歌词', 'Keep last lyrics'),
              tr(
                '播放器清空或断开时，停留在最后一行。',
                'Keep the last line if the player clears or disconnects.'
              )
            )}
          </>
        )}
      </Reveal>
      <div className="cx-url">
        <AudioLines size={16} />
        <code>
          {m.view?.external
            ? m.view.title || tr('已接收歌词', 'Lyrics received')
            : tr('等待外部输入', 'Waiting for input')}
        </code>
        <Button icon={Eraser} disabled={!m.view?.external} click={() => m.send('stage', { type: 'clear' })}>
          {tr('清空输入', 'Clear input')}
        </Button>
      </div>
    </Card>
  )
}
