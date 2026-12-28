import type { Send } from '../../lib/appContract'
import type { EffectProfile } from '../../../../shared/effectProfiles'
import { nebbiaPreset } from '../../../../shared/nebbiaPresets'

export function NebbiaControls({ profile, en, send }: { profile?: EffectProfile; en: boolean; send: Send }) {
  return (['appear', 'fade'] as const).map(key => {
    const preset = nebbiaPreset(key, profile?.tuning?.[key], en)
    const title = key === 'appear' ? (en ? 'Entrance' : '雾笺入场') : (en ? 'Exit' : '雾笺淡出')
    const payload = JSON.stringify({ ...profile, tuning: { ...profile?.tuning, [key]: preset.next } })
    return <button className="btn" type="button" key={key} data-nebbia={key}
      onClick={() => send({ type: 'effectProfile', mode: 'nebbia', payload })}>
      <span>{title} · {preset.label}</span>
    </button>
  })
}
