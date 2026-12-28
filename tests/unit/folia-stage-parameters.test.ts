import { describe, expect, it } from 'vitest'
import { editStageParameter, visibleStageParameters } from '../../src/folia/editStageParameter'

describe('动效单项设置的联动边界', () => {
  it.each(['lizi-imessage-504:delivered', 'lizi-669-sent-ios26:stage'])('镜头选择与镜位一起保存 %s', id => {
    const scope = 'visualizer:' + id
    expect(editStageParameter(scope, { shot: '1' })).toEqual({ mode: 'hold', shot: '1' })
    expect(editStageParameter(scope, { every: '3' })).toEqual({ mode: 'auto', every: '3' })
    expect(editStageParameter(scope, { shot: '0', mode: 'free' })).toEqual({ shot: '0', mode: 'free' })
  })

  it('显式配色优先，手动返回跟随不清空颜色', () => {
    const scope = 'visualizer:lizi-681-kinetic-type:stage'
    expect(editStageParameter(scope, { primaryColor: '#123456' })).toEqual({
      primaryColor: '#123456', accentMode: 'custom'
    })
    const manual = editStageParameter(scope, { accentColor: '#00bb55' })
    expect(manual.followTheme).toBe(false)
    expect({ ...manual, ...editStageParameter(scope, { followTheme: true }) }).toEqual({
      accentColor: '#00bb55', followTheme: true
    })
    expect(editStageParameter('section:lizi-681-kinetic-type:stage', { primaryColor: '#123456' })).toEqual({
      primaryColor: '#123456'
    })
  })

  it('科克托预设中的每个参数均可单改、与其他参数合并并恢复', async () => {
    const source = '../../third-party/folia/mods/community/cocteau-dreams/lib/settings.mjs'
    const { PRESETS, readSettings } = await import(source)
    const scope = 'visualizer:cocteau-dreams:lyric'
    for (const key of Object.keys(PRESETS)) {
      const profile = { showCover: true, ...editStageParameter(scope, { preset: key }, {}, PRESETS) }
      const initial = readSettings(profile)
      const prior = { ...profile, flow: 1.45 }
      expect(visibleStageParameters(scope, prior, PRESETS).flow).toBe(initial.flow)
      expect(visibleStageParameters(scope, { ...prior, preset: 'custom' }, PRESETS).flow).toBe(1.45)
      expect(prior.flow).toBe(1.45)
      for (const field of Object.keys(PRESETS[key])) {
        const changed = typeof initial[field] === 'boolean' ? !initial[field] : 0
        const patch = editStageParameter(scope, { [field]: changed }, profile, PRESETS)
        const restored = JSON.parse(JSON.stringify({ ...profile, ...patch }))
        const expected = readSettings({ ...initial, [field]: changed, preset: 'custom' })
        expect(readSettings(restored)).toEqual(expected)
        expect(expected[field]).not.toEqual(initial[field])
        const second = field === 'ribbonMatch' ? { flow: 1.75 } : { ribbonMatch: false }
        const next = editStageParameter(scope, second, restored, PRESETS)
        expect(readSettings({ ...restored, ...next })[field]).toEqual(expected[field])
        expect(next).toEqual(second)
      }
    }
    expect(editStageParameter(scope, { flow: 1.6 }, {}, PRESETS).preset).toBe('custom')
    expect(editStageParameter(scope, { showCover: false }, {}, PRESETS)).toEqual({ showCover: false })
    expect(editStageParameter(scope, { preset: 'soft', flow: 1.7 }, {}, PRESETS)).toEqual({ preset: 'soft', flow: 1.7 })
  })
})
