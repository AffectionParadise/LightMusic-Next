import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { useEffect, useRef, useState } from 'react'
import { Check, FileInput } from 'lucide-react'
import { viperDefaults, type ViperSettings } from '../../../../shared/viper'
import type { Shared } from '../../lib/appContract'
import { profileLimit, readV4aProfile } from '../../audio/v4aProfile'

type Preview = ReturnType<typeof readV4aProfile> & { name: string }
type Props = Pick<Shared, 'en' | 'set' | 's'>
export function ViperImport({ en, set, s: { prefs } }: Props) {
  const [preview, show] = useState<Preview | 'invalid' | null>(null)
  const [before, remember] = useState<ViperSettings>()
  const [busy, pending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const tr = (zh: string, english: string) => (en ? english : zh)
  useEffect(() => {
    if (preview || before) close.current?.focus()
  }, [preview, before])
  function dismiss() {
    show(null)
    remember(undefined)
    trigger.current?.focus()
  }
  async function read(file: File) {
    pending(true)
    remember(undefined)
    show(null)
    try {
      if (file.size > profileLimit || !/\.(xml|prf)$/i.test(file.name)) throw Error()
      show({ name: file.name, ...readV4aProfile(await file.text()) })
    } catch {
      show('invalid')
    } finally {
      pending(false)
    }
  }
  const result = preview && preview !== 'invalid' ? preview : null
  const p = result?.settings
  const summary =
    p && result
      ? [
          result.speaker ? tr('扬声器', 'Speaker') : tr('耳机', 'Headphones'),
          p.viperEnabled ? tr('增强开启', 'Stage on') : tr('增强关闭', 'Stage off'),
          p.viperEq && tr('十段均衡', 'Ten-band EQ'),
          p.viperBass > 0 && tr('低频 ', 'Bass ') + p.viperBassHz + ' Hz +' + p.viperBass + ' dB',
          p.viperClarity > 0 && tr('清晰度 +', 'Clarity +') + p.viperClarity + ' dB',
          p.viperTube > 0 && tr('电子管', 'Tube'),
          p.viperDynamic > 0 && tr('动态低音', 'Dynamic bass'),
          p.viperExciter > 0 && tr('频谱扩展', 'Spectrum extension'),
          p.viperCrossfeed > 0 && tr('交叉馈送', 'Crossfeed'),
          p.viperSpeaker && tr('小音箱优化', 'Speaker tuning'),
          p.viperVerb && tr('混响', 'Reverb'),
          (p.viperField || p.viperSurround || p.viperRoom !== 'off') && tr('环绕', 'Surround'),
          p.viperAgc > 0 && tr('自动增益', 'AGC'),
          tr('输出 ', 'Output ') + (p.viperTrim > 0 ? '+' : '') + p.viperTrim + ' dB'
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
  return (
    <>
      <div className="viper-actions">
        <input
          hidden
          ref={input}
          type="file"
          accept=".xml,.prf"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void read(file)
          }}
        />
        <button
          className="viper-reset"
          ref={trigger}
          data-tip={tr(
            '导入 ViPER4Android 预设文件（XML / PRF）',
            'Import a ViPER4Android profile (XML / PRF)'
          )}
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <FileInput size={15} />
          {tr('导入 V4A', 'Import V4A')}
        </button>
        <button
          className="viper-reset"
          onClick={() => {
            show(null)
            remember(undefined)
            set(viperDefaults)
          }}
          aria-label={tr('重置 ViPER 风格', 'Reset ViPER style')}
        >
          <Icon name="resetSimulation" size={15} />
          {tr('重置本页', 'Reset stage')}
        </button>
      </div>
      <Reveal className="viper-preview">{(preview || before) && (
        <div
          className="viper-import"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              dismiss()
            }
          }}
        >
          <div aria-live="polite">
            {result && (
              <>
                <strong>{result.name}</strong>
                <span>
                  {' · ' + result.count + tr(' 个参数', result.count === 1 ? ' parameter' : ' parameters')}
                </span>
                <div>{summary}</div>
                <div>
                  {tr(
                    '按早期 V4A 参数近似转换。应用会替换本页音色并取消当前脉冲选择，保留本机 DDC 和其他音效。',
                    'Approximate conversion. Replaces this stage and deselects its IR. Local DDC and other effects stay unchanged.'
                  )}
                </div>
                {(result.ddc || result.ir) && (
                  <strong>
                    {[result.ddc && 'DDC', result.ir && 'IRS'].filter(Boolean).join(' / ')}
                    {tr(' 需在本机另行选择。', ' must be selected locally.')}
                  </strong>
                )}
              </>
            )}
            {preview === 'invalid' &&
              tr(
                '未更改音效。请选择有效的 V4A 单设备 XML 或 PRF 文件，最大 64 KB。',
                'No changes made. Choose a valid V4A device XML or PRF file up to 64 KB.'
              )}
            {before && tr('已应用。可点「存为预设」另存。', 'Applied. Use Save preset to keep a copy.')}
          </div>
          {result && (
            <button
              className="pill viper-apply"
              onClick={() => {
                const previous = Object.fromEntries(
                  Object.keys(viperDefaults).map((k) => [k, prefs[k as keyof ViperSettings]])
                )
                remember(previous as ViperSettings)
                set(result.settings)
                show(null)
              }}
            >
              <Check size={14} />
              {tr('应用预设', 'Apply profile')}
            </button>
          )}
          {before && (
            <button
              className="pill"
              onClick={() => {
                set(before)
                dismiss()
              }}
            >
              <Icon name="importUndo" size={14} />
              {tr('恢复导入前', 'Restore previous')}
            </button>
          )}
          <button className="viper-reset" ref={close} onClick={dismiss}>
            <Icon name={result ? 'cancelEdit' : 'close'} size={14} />
            {result ? tr('取消', 'Cancel') : tr('关闭提示', 'Dismiss')}
          </button>
        </div>
      )}</Reveal>
    </>
  )
}
