import { useSyncExternalStore } from 'react'
import { AudioLines, Check, LayoutGrid, Sparkles, SlidersHorizontal } from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import { Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { sceneIcons } from './sceneIcons'
import { Slider } from '../../ui/Inputs'
import { stageFailed, subscribeStage } from '../../audio/listeningNode'
import { featured, sceneDefaults, sceneFor, studioScenes, type scenes } from '../../../../shared/listening'
import { SettingExplanation } from '../settings/SettingExplanation'

type Props = Pick<Shared, 'en' | 'set' | 's'>
type SceneId = (typeof scenes)[number]['id']
function SceneGlyph({ id, size }: { id: SceneId; size: number }) {
  return <Icon name={sceneIcons[id]} size={size} />
}

export function StageStatus({ en, enabled }: Pick<Props, 'en'> & { enabled: boolean }) {
  const failed = useSyncExternalStore(subscribeStage, stageFailed)
  return (
    <Reveal>
      {enabled && failed && (
        <p className="listen-alert" role="alert">
          {en
            ? 'Sound scenes and acoustic tuning unavailable. Playback continues.'
            : '推荐音效与声学适配加载失败，已旁路这两项处理。'}
        </p>
      )}
    </Reveal>
  )
}

export function SoundScenes({ s, set, en }: Props) {
  const p = s.prefs
  const tr = (a: string, b: string) => (en ? b : a)
  const key = en ? 'en' : 'zh'
  const current = sceneFor(p.soundScene)
  const changed = (Object.keys(sceneDefaults) as (keyof typeof sceneDefaults)[]).some(
    (k) => p[k] !== current.patch[k]
  )
  const custom = current.id === 'off' && changed
  const title = custom
    ? tr('自定义', 'Custom')
    : current[key] + (changed ? tr(' · 已调节', ' · Edited') : '')
  const adjust = (id: 'fidelity' | 'subBass' | 'punch' | 'surround' | 'pan' | 'reverb', name: string) => {
    const pan = id === 'pan'
    return (
      <SettingExplanation pref={id} title={name} en={en}>
        <Slider
          label={name}
          signed={pan}
          neutral={0}
          min={pan ? -1 : 0}
          max={pan ? 1 : id === 'reverb' ? 45 : 100}
          step={pan ? 0.01 : 1}
          value={p[id]}
          change={(n) => set({ [id]: n })}
          unit={pan ? '' : '%'}
        />
      </SettingExplanation>
    )
  }
  return (
    <div className="scene-page">
      <section className="fx-module">
        <div className="fx-heading">
          <Sparkles size={18} />
          <h3>{tr('精选音效', 'Featured')}</h3>
        </div>
        <div className="listen-grid">
          {featured.map((item) => {
            const selected = current === item && !custom
            return (
              <button
                key={item.id}
                data-scene={item.id}
                aria-pressed={selected}
                onClick={() => set(item.patch)}
              >
                <SceneGlyph id={item.id} size={23} />
                <span>{item[key]}</span>
                {selected && <Check size={15} aria-hidden />}
              </button>
            )
          })}
        </div>
        <div className="fx-heading listen-more">
          <LayoutGrid size={18} />
          <h3>{tr('更多音效', 'More scenes')}</h3>
        </div>
        <div className="listen-list">
          {studioScenes.map((item) => {
            return (
              <button
                key={item.id}
                data-scene={item.id}
                aria-pressed={current === item}
                onClick={() => set(item.patch)}
              >
                {current === item ? <Check size={16} /> : <SceneGlyph id={item.id} size={15} />}
                {item[key]}
              </button>
            )
          })}
        </div>
      </section>
      <div className="studio-column">
        <section className="fx-module">
          <div className="fx-heading">
            <SlidersHorizontal size={18} />
            <h3>{tr('音效微调', 'Fine-tune')}</h3>
            <button
              aria-label={tr('重置当前场景', 'Reset current scene')}
              onClick={() => set(current.patch)}
            >
              <Icon name="resetScene" size={16} />
            </button>
          </div>
          <SettingExplanation pref="soundScene" en={en} title={title} />
          {adjust('fidelity', tr('高保真度', 'Fidelity'))}
          {adjust('subBass', tr('超重低音', 'Deep bass'))}
          {adjust('surround', tr('环绕强度', 'Surround'))}
          {adjust('punch', tr('动态推进', 'Punch'))}
          <p role="status">
            {p.mono
              ? tr('单声道已启用，环绕暂停。', 'Surround is suspended in mono.')
              : current.id === 'cinema'
                ? tr(
                    '通过双声道虚拟中置、低频及后方声场，输出仍为立体声。',
                    'Virtual center, low end and rear reflections. Output remains stereo.'
                  )
                : current.id === 'auto'
                  ? tr(
                      '按音乐中的低频能量自动收敛低音增强。',
                      'Bass lift adapts to the low-frequency energy of the music.'
                    )
                  : tr(
                      '选择关闭可清除场景及四项增强，保留均衡器和声学适配。',
                      'Off clears the scene and four enhancements. EQ and acoustic tuning are kept.'
                    )}
          </p>
        </section>
        <section className="fx-module">
          <div className="fx-heading">
            <AudioLines size={18} />
            <h3>{tr('共用调节', 'Shared controls')}</h3>
            <button
              aria-label={tr('重置共用调节', 'Reset shared controls')}
              onClick={() => set({ pan: 0, reverb: 0 })}
            >
              <Icon name="commonReset" size={16} />
            </button>
          </div>
          {adjust('reverb', tr('混响强度', 'Reverb'))}
          {adjust('pan', tr('声道平衡', 'Balance'))}
        </section>
      </div>
    </div>
  )
}
