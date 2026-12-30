import { ListViewport } from '../../ui/ListViewport'
import { ActionSwitch, DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { BadgeCheck, Check, Database, Headphones, Search } from 'lucide-react'
import {
  ddcDb,
  ddcDefaults,
  ddcPlan,
  ddcRevision,
  ddcSize,
  vdcLimit,
  type DdcEntry
} from '../../../../shared/ddc'
import type { Shared } from '../../lib/appContract'
import { changeDdc, ddcFileError, ddcState, ensureDdc, subscribeDdc } from '../../audio/ddcLibrary'
import { engine } from '../../audio/dsp'
import { ClearField } from '../../ui/Inputs'
import { SettingExplanation } from '../settings/SettingExplanation'
import { controls, Module } from './Effects'
import './ddc.css'

type Props = Pick<Shared, 's' | 'en' | 'set' | 'send'>
const useDdc = () => useSyncExternalStore(subscribeDdc, ddcState)

export function DdcTools(props: Props) {
  const { set } = props
  const { p, tr, check } = controls(props)
  const { pending, entries, damaged } = useDdc()
  const installed = entries.some((x) => x.id.startsWith('stock:'))
  const [confirm, ask] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ensureDdc()
  }, [])
  async function open(f: File | undefined) {
    if (!f || pending) return
    if (/\.vdc$/i.test(f.name) && f.size <= vdcLimit) {
      const result = await changeDdc({ action: 'vdc', name: f.name, text: await f.text() })
      if (result?.added) set({ ddcId: result.added, ddcEnabled: true })
    } else if (/\.db$/i.test(f.name) && f.size === ddcSize) {
      await changeDdc({ action: 'import', bytes: new Uint8Array(await f.arrayBuffer()) })
    } else ddcFileError('invalid')
  }
  async function remove() {
    if (!confirm) return ask(true)
    ask(false)
    if ((await changeDdc('remove')) && p.ddcId.startsWith('stock:')) set({ ddcEnabled: false, ddcId: '' })
  }
  return (
    <>
      {check('ddcEnabled', tr('启用 DDC', 'Enable DDC'))}
      <div className="ddc-actions">
        <input
          type="file"
          hidden
          ref={file}
          accept=".vdc,.db"
          onChange={(e) => {
            void open(e.target.files?.[0]).catch(() => ddcFileError('disk'))
            e.target.value = ''
          }}
        />
        {pending === 'download' ? (
          <button onClick={() => void changeDdc('cancel')}>
            <Icon name="ddcCancel" size={15} />
            {tr('取消下载', 'Cancel')}
          </button>
        ) : (
          !installed && (
            <button className="ddc-get" disabled={!!pending} onClick={() => void changeDdc('download')}>
              <Icon name="ddcDownload" size={15} />
              {tr('获取原版库', 'Get original library')}
            </button>
          )
        )}
        <button onClick={() => file.current?.click()} disabled={!!pending}>
          <Icon name="ddcImport" size={15} />
          {tr('导入 DB / VDC', 'Import DB / VDC')}
        </button>
        {(installed || damaged) && (
          <button onBlur={() => ask(false)} disabled={!!pending} onClick={() => void remove()}>
            <Icon name="ddcRemove" size={15} />
            {confirm ? tr('确认移除原版库', 'Confirm removal') : tr('移除原版库', 'Remove library')}
          </button>
        )}
      </div>
      <button
        className="viper-reset"
        aria-label={tr('重置 DDC 校正', 'Reset DDC')}
        onClick={() => set(ddcDefaults)}
      >
        <Icon name="ddcReset" size={15} />
        {tr('重置校正', 'Reset DDC')}
      </button>
    </>
  )
}

const clean = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s._\-()]+/g, '')
const Models = memo(function Models({
  items,
  selected,
  choose,
  en
}: {
  items: DdcEntry[]
  selected: string
  choose: (id: string) => void
  en: boolean
}) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = list.current
    if (!node) return
    const active = node.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    node.scrollTop = active ? Math.max(0, active.offsetTop - node.clientHeight / 2) : 0
  }, [items, selected])
  const found = items.some((x) => x.id === selected)
  return (
    <ListViewport
      en={en}
      className="ddc-models"
      ref={list}
      role="group"
      aria-label={en ? 'Headphone models' : '耳机型号'}
      onKeyDown={(e) => {
        const start = Array.prototype.indexOf.call(e.currentTarget.children, e.target)
        if (start < 0) return
        const dest =
          e.key === 'ArrowDown'
            ? start + 1
            : e.key === 'ArrowUp'
              ? start - 1
              : e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? items.length - 1
                  : null
        if (dest === null) return
        e.preventDefault()
        e.stopPropagation()
        ;(e.currentTarget.children[dest] as HTMLElement | undefined)?.focus()
      }}
    >
      {items.map(({ id, brand, model }, i) => (
        <button
          key={id}
          tabIndex={id === selected || (!found && !i) ? 0 : -1}
          aria-pressed={id === selected}
          onClick={() => choose(id)}
        >
          <span>{brand}</span>
          <b>{model}</b>
          {selected === id && <Check size={16} aria-hidden />}
        </button>
      ))}
    </ListViewport>
  )
})

const Curve = memo(function Curve({
  plan,
  en
}: {
  plan: NonNullable<ReturnType<typeof ddcPlan>>
  en: boolean
}) {
  const span = Math.max(6, Math.ceil(Math.max(Math.abs(plan.peak), Math.abs(plan.low)) / 3) * 3)
  const points = Array.from({ length: 301 }, (_, i) => {
    const db = ddcDb(plan.coefficients, 20 * 1000 ** (i / 300), plan.rate)
    return i + ',' + (56 - (db * 51) / span).toFixed(2)
  }).join(' ')
  return (
    <div className="ddc-curve">
      <div className="ddc-scale">
        <span>+{span}</span>
        <span>0</span>
        <span>−{span}</span>
      </div>
      <svg
        viewBox="0 0 300 112"
        preserveAspectRatio="none"
        role="img"
        aria-label={en ? 'DDC response before headroom' : '预留余量前的 DDC 校正曲线'}
      >
        <path d="M0 5H300 M0 56H300 M0 107H300 M100 0V112 M200 0V112" stroke="currentColor" opacity=".17" />
        <polygon points={'0,56 ' + points + ' 300,56'} fill="currentColor" opacity=".13" />
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="ddc-axis">
        <span>20 Hz</span>
        <span>200</span>
        <span>2k</span>
        <span>20k</span>
      </div>
    </div>
  )
})

export function DdcPanel(props: Props) {
  const { set, en } = props
  const { tr, p, check } = controls(props)
  const { entries, pending, issue, damaged } = useDdc()
  const [query, search] = useState('')
  const [confirm, ask] = useState(false)
  const shown = useMemo(() => {
    const q = clean(query)
    return q ? entries.filter((x) => clean(x.brand + x.model).includes(q) || x.id === q) : entries
  }, [entries, query])
  const selected = entries.find((x) => x.id === p.ddcId)
  const rate = engine.sampleRate || p.rate
  const plan = useMemo(
    () => (selected ? ddcPlan(selected, rate, p.ddcHeadroom) : null),
    [selected, rate, p.ddcHeadroom]
  )
  const choose = useMemo(() => (id: string) => set({ ddcEnabled: true, ddcId: id }), [set])
  const count = useMemo(() => {
    const stock = entries.filter((x) => x.id.startsWith('stock:'))
    return { stock: stock.length, brands: new Set(stock.map((x) => x.brand)).size }
  }, [entries])
  const note =
    pending === 'download'
      ? tr('正在获取并核对原版数据库…', 'Downloading and checking the original database…')
      : pending
        ? tr('正在读取设备库…', 'Reading devices…')
        : issue === 'network'
          ? tr('无法获取原版库。可改为导入 ViPERDDC.db。', 'Download failed. Import ViPERDDC.db instead.')
          : issue === 'invalid'
            ? tr(
                '文件不匹配。请使用指定版本的原库或有效的双采样率 VDC。',
                'Use the pinned original DB or a valid dual-rate VDC.'
              )
            : issue === 'disk'
              ? tr(
                  '无法读写本机设备库，请检查资料目录。',
                  'Cannot access the local library. Check your profile folder.'
                )
              : issue === 'limit'
                ? tr(
                    '已保存 128 个 VDC，请先移除不用的文件。',
                    'Remove an unused VDC before adding more than 128.'
                  )
                : issue === 'canceled'
                  ? tr('已取消下载。', 'Download canceled.')
                  : damaged
                    ? tr(
                        '本机原版库校验失败，请重新获取。',
                        'Verification failed. Get the original library again.'
                      )
                    : p.ddcId && !selected
                      ? tr(
                          '所选型号缺失，已旁路。请重新导入。',
                          'Selected model missing. Bypassed until imported.'
                        )
                      : null
  const status = !p.effectsOn
    ? tr('总开关已关闭', 'Effects off')
    : !p.ddcEnabled
      ? tr('校正已关闭', 'DDC off')
      : !plan
        ? tr('未应用', 'Bypassed')
        : engine.state === 'active' && !props.s.mePlayback
          ? tr('校正已生效', 'DDC active')
          : tr('处理器未就绪', 'Processor not ready')
  const placeholder = tr('搜索品牌或型号', 'Search brand or model')
  async function forget() {
    if (!selected?.id.startsWith('vdc:')) return
    if (!confirm) return ask(true)
    if (await changeDdc({ action: 'forget', id: selected.id })) set({ ddcId: '', ddcEnabled: false })
    ask(false)
  }
  return (
    <>
      <Module title={tr('设备库', 'Device library')} icon={Database}>
        <div className="ddc-count">
          {count.stock
            ? tr(
                count.brands + ' 个品牌 · ' + count.stock + ' 款耳机',
                count.brands + ' brands · ' + count.stock + ' models'
              )
            : tr('本机设备库', 'Local library')}
        </div>
        <Reveal>
          {note && (
            <p className="ddc-note" role="status">
              {pending && <BusyIcon />}
              {note}
            </p>
          )}
        </Reveal>
        <ActionSwitch selected={!!entries.length} className="ddc-library">
          {entries.length ? (
            <>
              <div className="ddc-search">
                <Search size={16} aria-hidden />
                <ClearField
                  value={query}
                  change={search}
                  maxLength={100}
                  aria-label={placeholder}
                  placeholder={placeholder}
                  clearLabel={tr('清空搜索', 'Clear search')}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return
                    if (e.key === 'Enter' && shown[0]) {
                      e.preventDefault()
                      e.stopPropagation()
                      choose(shown[0].id)
                    }
                    if (e.key === 'ArrowDown') {
                      e.preventDefault()
                      e.currentTarget
                        .closest('.ddc-search')
                        ?.nextElementSibling?.querySelector<HTMLButtonElement>('.ddc-results:not([inert]) button')
                        ?.focus()
                    }
                  }}
                />
                {query && <small>{shown.length}</small>}
              </div>
              <ActionSwitch selected={!!shown.length} className="ddc-results">
                {shown.length ? (
                  <Models items={shown} selected={p.ddcId} choose={choose} en={en} />
                ) : (
                  <p className="ddc-note">
                    {tr(
                      '没有匹配的耳机，试试更短的型号。',
                      'No matching headphones. Try a shorter model name.'
                    )}
                  </p>
                )}
              </ActionSwitch>
            </>
          ) : (
            <div className="ddc-start">
              <Headphones size={33} strokeWidth={1.6} />
              <h3>{tr('为耳机匹配原版校正', 'Match your headphones')}</h3>
              <p>
                {tr(
                  '获取 ViPER’s Audio 旧版公开仓库中的 ViPERDDC.db，或从本机导入同一版本。',
                  'Get ViPERDDC.db from the legacy ViPER’s Audio repository or import the same version from disk.'
                )}
              </p>
              <small>vipersaudio / viper4android_fx · {ddcRevision.slice(0, 7)}</small>
              <p>
                {tr(
                  '仅在点击获取后访问 GitHub 或 jsDelivr。校验通过后保存在本机，之后可离线使用。',
                  'Connects to GitHub or jsDelivr only on request. Once verified, the library works offline.'
                )}
              </p>
            </div>
          )}
        </ActionSwitch>
      </Module>
      <Module title={tr('设备校正', 'Device correction')} icon={BadgeCheck}>
        <span
          className="ddc-status"
          data-active={
            !!(plan && engine.state === 'active' && !props.s.mePlayback && p.effectsOn && p.ddcEnabled)
          }
        >
          {status}
        </span>
        <SettingExplanation
          pref="ddcId"
          en={en}
          title={
            selected
              ? selected.brand + ' · ' + selected.model
              : tr('选择准确的耳机型号', 'Choose the exact model')
          }
        />
        <ActionSwitch selected={!!plan} className="ddc-response">
          {plan ? (
            <>
              <div className="ddc-meta">
                <span>
                  {plan.source === rate ? tr('原始系数', 'Original') : tr('换算自 ', 'Adapted from ')}{' '}
                  {plan.source / 1000} kHz{plan.source !== rate ? ' → ' + rate / 1000 + ' kHz' : ''}
                </span>
                <span>
                  {plan.coefficients.length / 5} {tr('段滤波', 'sections')}
                </span>
              </div>
              <Curve plan={plan} en={en} />
              <div className="ddc-meta">
                <span>
                  {tr('最大提升', 'Peak boost')} +{Math.max(0, plan.peak).toFixed(2)} dB
                </span>
                <span>
                  {tr('输入增益', 'Input gain')} {plan.trim.toFixed(1)} dB
                </span>
              </div>
            </>
          ) : (
            <p className="ddc-note">
              {selected
                ? tr(
                    '当前采样率不可用，已旁路。可切到 44.1 或 48 kHz。',
                    'Bypassed at this rate. Try 44.1 or 48 kHz.'
                  )
                : tr(
                    '选中型号即启用校正。也可导入带有 44.1 和 48 kHz 系数的个人 .vdc 文件。',
                    'Selecting a model enables DDC. You can also import a .vdc file with both 44.1 and 48 kHz coefficients.'
                  )}
            </p>
          )}
        </ActionSwitch>
        {check('ddcHeadroom', tr('自动预留余量', 'Auto headroom'))}
        <p className="ddc-note">
          {p.deviceVoice !== 'flat' || p.earEnabled
            ? tr(
                '已开启其他声学适配。校正会叠加，请留意听感变化。',
                'Other acoustic tuning is on. Its response will stack with DDC.'
              )
            : tr(
                '切换歌曲或音效预设会保留校正。更换耳机后请核对型号。',
                'Kept across songs and presets. Check the model when changing headphones.'
              )}
        </p>
        <Reveal>
          {selected?.id.startsWith('vdc:') && (
            <button
              className="pill"
              disabled={!!pending}
              onBlur={() => ask(false)}
              onClick={() => void forget()}
            >
              <Icon name="removeCorrection" size={15} />
              <DisclosureLabel expanded={confirm} more={tr('移除这个 VDC', 'Remove this VDC')}
                less={tr('确认移除', 'Confirm removal')} />
            </button>
          )}
        </Reveal>
      </Module>
    </>
  )
}
