import { openModal, closeModal } from './modalMotion'
import { Icon, Segments } from './Controls'
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronRight, Pipette } from 'lucide-react'
import { hsvToRgb, parseHex, rgbHex, rgbToHsv, type Channels } from '../../../core/color'
import { brightness } from '../../../core/palette'
import { compositionKey } from '../../../shared/keys'
import { FieldClear, SpinnerField } from './Inputs'
import { useRangeField } from './RangeField'
import './colorPicker.css'

type Dropper = new () => { open: () => Promise<{ sRGBHex: string }> }

const presets = [
  '#ffffff',
  '#acb6c8',
  '#161922',
  '#fc6878',
  '#ff9f52',
  '#ffd666',
  '#56d497',
  '#3acbcf',
  '#589aff',
  '#a78bfa',
  '#ee83c2'
]

type ColorProps = {
  title: string
  value: string
  change: (color: string) => void
  en: boolean
}

export function ColorButton({ field, ...props }: ColorProps & { field: string }) {
  const [open, setOpen] = useState(false)
  const value = props.value.slice(0, 7).toUpperCase()
  return (
    <>
      <button
        type="button"
        className="color-trigger"
        data-color={field}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={props.title + ' ' + value}
        onClick={() => setOpen(true)}
      >
        <span style={{ background: value }} />
        {value}
        <ChevronRight aria-hidden />
      </button>
      {open && <ColorPicker {...props} value={value} close={() => setOpen(false)} />}
    </>
  )
}

function channelRamp(values: Channels, index: number, max: number, hsv: boolean) {
  const stops = hsv && !index ? [0, 60, 120, 180, 240, 300, 360] : [0, max]
  const colors = stops.map(value => {
    const next: Channels = [...values]
    next[index] = value
    return rgbHex(hsv ? hsvToRgb(next) : next)
  })
  return 'linear-gradient(to right, ' + colors.join(', ') + ')'
}

function ChannelSlider(props: { label: string; value: number; max: number; unit: string; change: (n: number) => void }) {
  return useRangeField({ ...props, min: 0, format: n => Math.round(n) + props.unit }).field
}

export function ColorPicker({ title, value, change, en, close, swatches }: ColorProps & {
  close: () => void; swatches?: string[]
}) {
  const { EyeDropper } = window as Window & { EyeDropper?: Dropper }
  const cn = (zh: string, english: string) => (en ? english : zh)
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const [original] = useState(() => rgbHex(parseHex(value)!))
  const colors = [...new Set(swatches?.flatMap(color => {
    const parsed = parseHex(color)
    return parsed ? [rgbHex(parsed)] : []
  }))]
  const [hsv, setHsv] = useState(() => rgbToHsv(parseHex(original)!))
  const [useHSV, switchModel] = useState(false)
  const [pickFailed, setPickFailed] = useState(false)
  const [input, setInput] = useState<{ index: number; raw: string; invalid: boolean }>()
  const [h, s, v] = hsv
  const rgb = hsvToRgb(hsv)
  const hex = rgbHex(rgb)
  const labels = useHSV
    ? en
      ? ['Hue', 'Saturation', 'Value']
      : ['色相', '饱和度', '明度']
    : en
      ? ['Red', 'Green', 'Blue']
      : ['红', '绿', '蓝']
  const channels = useHSV ? hsv : rgb
  const invalid = input?.invalid
  const hexText = input?.index === -1 ? input.raw : hex.toUpperCase()
  function editHex(raw: string) {
    setPickFailed(false)
    const parsed = parseHex(raw)
    setInput({ index: -1, raw, invalid: !parsed })
    if (parsed) setHsv(rgbToHsv(parsed, h))
  }
  useLayoutEffect(() => {
    const element = dialog.current!
    openModal(element)
    return () => closeModal(element)
  }, [])

  function update(next: Channels) {
    setPickFailed(false)
    setInput(undefined)
    setHsv(next)
  }
  async function pickFromScreen() {
    if (!EyeDropper) return
    setPickFailed(false)
    try {
      const { sRGBHex } = await new EyeDropper().open()
      update(rgbToHsv(parseHex(sRGBHex)!, h))
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setPickFailed(true)
    }
  }
  function withChannel(index: number, value: number) {
    const next: Channels = [...channels]
    next[index] = value
    return useHSV ? next : rgbToHsv(next, h)
  }
  function editChannel(index: number, raw: string, max: number) {
    setPickFailed(false)
    const valid = /^\d{1,3}$/.test(raw) && +raw <= max
    setInput({ index, raw, invalid: !valid })
    if (valid) setHsv(withChannel(index, +raw))
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const percent = (n: number) => Math.max(0, Math.min(100, n * 100))
    update([
      h,
      percent((event.clientX - rect.left) / rect.width),
      percent(1 - (event.clientY - rect.top) / rect.height)
    ])
  }
  function confirm() {
    if (invalid) return
    if (hex !== original) change(hex)
    close()
  }
  // 保留主界面的主题变量，隔离调用页面对按钮高度和表单行的局部规则。
  return createPortal(
    <dialog
      className="color-picker"
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (compositionKey(e.nativeEvent)) return
        if (e.key === 'Escape') {
          e.preventDefault()
          close()
        } else if (e.key === 'Enter' && !(e.target as Element).closest('button')) {
          e.preventDefault()
          confirm()
        }
      }}
    >
      <form
        className="color-content"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          confirm()
        }}
      >
        <div className="row color-heading">
          <span className="color-emblem"><Icon name="palette" size={19} /></span>
          <h2 id={heading}>{title}</h2>
          <div className="grow" />
          {EyeDropper && (
            <button className="color-pipette" type="button" onClick={pickFromScreen}
              aria-label={cn('屏幕取色', 'Pick from screen')} data-tip={cn('屏幕取色', 'Pick from screen')}>
              <Pipette aria-hidden />
              <span>{cn('屏幕取色', 'Pick from screen')}</span>
            </button>
          )}
          <button
            type="button"
            className="btn"
            aria-label={cn('关闭取色器', 'Close color picker')}
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="color-grid">
          <div className="color-map">
            <div
              className="color-plane"
              style={{ backgroundColor: 'hsl(' + h + ' 100% 50%)' }}
              tabIndex={0}
              role="group"
              aria-label={cn(
                '左右调整饱和度，上下调整明度',
                'Left and right adjust saturation, up and down adjust value'
              )}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0) return
                e.currentTarget.setPointerCapture(e.pointerId)
                move(e)
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e)
              }}
              onKeyDown={(e) => {
                if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
                e.preventDefault()
                const step = e.shiftKey ? 10 : 1
                const adjust = (n: number, positive: string, negative: string) =>
                  Math.max(
                    0,
                    Math.min(100, n + (e.key === positive ? step : e.key === negative ? -step : 0))
                  )
                update([h, adjust(s, 'ArrowRight', 'ArrowLeft'), adjust(v, 'ArrowUp', 'ArrowDown')])
              }}
            >
              <span style={{
                left: `clamp(10px, ${s}%, 100% - 10px)`,
                top: `clamp(10px, ${100 - v}%, 100% - 10px)`,
                background: hex
              }} />
            </div>
            <input
              className="color-hue"
              type="range"
              aria-label={cn('色相滑块', 'Hue slider')}
              min={0}
              max={360}
              value={h}
              onChange={(e) => update([+e.target.value, s, v])}
            />
            <div className="color-presets" role="group" aria-label={cn('常用色', 'Presets')}>
              {(colors.length ? colors : presets).map((color) => (
                <button
                  type="button"
                  key={color}
                  aria-label={color.toUpperCase()}
                  aria-pressed={color === hex}
                  style={{ background: color, color: brightness(color) > 0.18 ? '#10121a' : 'white' }}
                  onClick={() => update(rgbToHsv(parseHex(color)!, h))}
                >
                  {hex === color && <Check aria-hidden />}
                </button>
              ))}
            </div>
          </div>
          <div className="color-values">
            <div className="color-compare">
              {[original, hex].map((color, i) => (
                <span
                  key={i}
                  style={{ background: color, color: brightness(color) > 0.18 ? '#10121a' : 'white' }}
                >
                  {i ? cn('新色', 'New') : cn('原色', 'Original')}
                  <bdi>{color.toUpperCase()}</bdi>
                </span>
              ))}
            </div>
            <div className="color-hex">
              <label htmlFor={heading + '-hex'}>HEX</label>
              <input
                id={heading + '-hex'}
                aria-label="HEX"
                spellCheck={false}
                value={hexText}
                aria-invalid={invalid && input.index === -1}
                onFocus={(e) => e.target.select()}
                onChange={(e) => editHex(e.target.value)}
              />
              <FieldClear visible={!!hexText} label={cn('清空色值', 'Clear color value')} onClear={() => editHex('')} />
            </div>
            <Segments
              className="color-model"
              label={cn('颜色模型', 'Color model')}
              items={['RGB', 'HSV']}
              value={Number(useHSV)}
              change={(i) => {
                switchModel(!!i)
                setInput(undefined)
              }}
            />
            {channels.map((channel, i) => {
              const max = useHSV ? (i ? 100 : 360) : 255
              return (
                <div className="color-channel" key={labels[i]} style={{
                  '--channel-ramp': channelRamp(channels, i, max, useHSV)
                } as CSSProperties}>
                  <span>
                    {(useHSV ? 'HSV' : 'RGB')[i]}
                    {useHSV && (i ? ' %' : ' °')}
                  </span>
                  <ChannelSlider
                    label={labels[i] + cn('通道滑块', ' channel slider')}
                    unit={useHSV ? (i ? '%' : '°') : ''}
                    value={channel}
                    max={max}
                    change={n => update(withChannel(i, n))}
                  />
                  <SpinnerField
                    label={labels[i]}
                    value={input?.index === i ? input.raw : String(Math.round(channel))}
                    min={0}
                    max={max}
                    required
                    change={(raw) => editChannel(i, raw, max)}
                  />
                </div>
              )
            })}
          </div>
        </div>
        <div className="end color-actions">
          <button
            type="button"
            className="color-reset"
            onClick={() => update(rgbToHsv(parseHex(original)!))}
          >
            <Icon name="resetColor" />
            {cn('还原', 'Reset')}
          </button>
          <span role="status" className="grow">
            {pickFailed && cn('屏幕取色不可用', 'Screen picker unavailable')}
            {invalid &&
              (input.index === -1
                ? cn('请输入 3 或 6 位十六进制色值', 'Use 3 or 6 hex digits')
                : cn('超出范围或格式有误', 'Invalid channel value'))}
          </span>
          <button type="button" onClick={close}><Icon name="cancelEdit" size={15} cls="action-symbol" />
            {cn('取消', 'Cancel')}
          </button>
          <button type="button" className="color-confirm" disabled={invalid} onClick={confirm}><Check size={15} aria-hidden="true" className="action-symbol" />
            {cn('选定颜色', 'Choose color')}
          </button>
        </div>
      </form>
    </dialog>,
    document.querySelector('main')!
  )
}
