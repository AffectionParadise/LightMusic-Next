import React from 'react'
import { Group } from '@/components/modal/settings/kit'
import { SliderRow, ToggleRow, times } from '@/components/visualizer/panelRows'
import {
  BEAT_EFFECT_STRENGTH_MAX, offeredBeatEffects, resolveBeatEffectSetting, resolveBeatEffectPartStrength
} from '@/services/beatFx/beatEffects'
import { Reveal } from '../renderer/src/ui/Disclosure'

// Use the embedded editor's draft and reset/save flow, not Folia's global
// settings store. Keep alternate scenes editable even when currently hidden.
export function BeatControls({ effects, value = {}, change, t, en }) {
  const offered = offeredBeatEffects(effects)
  if (!offered.length) return null
  return (
    <Group
      def={{ id: 'lm-beat-effects', titleKey: 'options.beatEffects' }}
      foot={en
        ? 'During playback these controls use the beats, drum hits or vocals available from track analysis or AutoMix.'
        : '播放时按整曲分析或智能混音提供的拍点、鼓点和人声生效。'}
    >
      {offered.map(effect => {
        const setting = resolveBeatEffectSetting({ effects: value }, effect.id)
        const update = patch => change({ ...value, [effect.id]: { ...setting, ...patch } })
        const label = t(effect.nameKey)
        const slider = part => (
          <SliderRow
            key={part?.key ?? effect.id}
            label={label + ' · ' + t(part?.nameKey ?? 'options.beatEffectStrength')}
            min={0} max={BEAT_EFFECT_STRENGTH_MAX} step={0.05} format={times} marks={[{ value: 1 }]} sub
            value={part ? resolveBeatEffectPartStrength(setting, part.key) : setting.strength}
            onChange={strength => update(part
              ? { parts: { ...setting.parts, [part.key]: strength } }
              : { strength })}
          />
        )
        return (
          <React.Fragment key={effect.id}>
            <ToggleRow label={label} note={t(effect.descKey)} checked={setting.on} onChange={on => update({ on })} />
            <Reveal>
              {setting.on && (effect.parts?.length ? effect.parts.map(slider) : slider())}
            </Reveal>
          </React.Fragment>
        )
      })}
    </Group>
  )
}
