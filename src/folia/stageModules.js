// 轻音内置 Folia 渲染器的模组装配（AGPL-3.0，见 resources/folia/LICENSE）。
import { lazy } from 'react'
import { hydrateFoliumParamsForExport, createFoliumParamAccess } from '@/mods/params/paramStore'
import { sanitizeFoliumParams } from '@/mods/params/params'
import { tuningsRegistry } from '@/mods/folium/registries/tunings'
import Renderer from '@/components/visualizer/VisualizerRenderer'
import activateK3 from '../../third-party/folia/mods/extensions/k3panel/client.mjs'
import { modStorage } from './modStorage'
import { foliumHost } from './foliumHost'

export function stageModules(modules, modHost, scenes, isActive) {
  // 已注册效果可使用各自声明的存储。此文档不提供主进程桥、音源接口或文件系统。
  const sections = new Map()
  const blendStages = new Set()
  const stores = new Map()
  async function register(mode, id, load, allowed, canChangeScene) {
    const [{ default: activate }, { visualizersRegistry }, helpers] = await Promise.all([
      load(),
      import('@/mods/folium/registries/visualizers'),
      import('@/mods/folium/sharedHelpers')
    ])
    const store = modStorage(id, allowed)
    if (allowed) stores.set(mode, store)
    const noop = () => {}
    const playback = modHost.service(mode)
    const scene = scenes.service(mode, id, canChangeScene)
    await activate({
      env: { context: 'export' },
      ...playback,
      visualizer: scene.visualizer,
      events: Object.freeze({
        on: (name, handler) => name === 'visualizer.sceneChanged' ? scene.on(handler) : playback.events.on(name, handler)
      }),
      audio: foliumHost.audio(() => isActive(mode)),
      log: console,
      storage: store.data.api,
      cache: store.cache.api,
      registries: {
        visualizers: { register: (def) => {
          const result = visualizersRegistry.register(id, def)
          if (id.startsWith('lizi-') && def.hostLayers?.background) blendStages.add(mode)
          return result
        } },
        commands: { register: () => noop },
        settingsSections: {
          register: ({ settings }) => {
            // 离线舞台不开放远程服务、密钥和后台预取。
            const fields =
              id === 'huajian'
                ? settings.filter((item) => ['motion', 'particles'].includes(item.key))
                : settings.filter((item) => item.type !== 'secret')
            const access = createFoliumParamAccess('section:' + mode, sanitizeFoliumParams(fields, id))
            sections.set(mode, access)
            return {
              settings: {
                ...access,
                get: () => ({ ...access.get(), ...(id === 'huajian' ? { ai: false, prefetch: false } : {}) })
              }
            }
          }
        }
      },
      theme: helpers.FOLIUM_THEME_HELPERS,
      lyrics: helpers.FOLIUM_LYRICS_HELPERS
    })
    return { default: Renderer }
  }
  const stages = new Map([...modules].map(([mode, args]) => [mode, lazy(() => register(mode, ...args))]))
  // K3Panel 1.0.1 使用 params，Folia 0.8.6 使用 settings。
  // 隔离舞台仅向该插件开放数值调节注册表。
  let sonnetScope
  function registerK3() {
    activateK3({ registries: { tunings: { register(def) {
      const { id } = tuningsRegistry.register('k3panel', { ...def, settings: def.params })
      sonnetScope = 'tuning:' + id
    } } } })
  }
  // 旧版轻音配置用绝对百分比表示垂直原点。
  function motionOptions(mode, values = {}) {
    if (!mode.startsWith('mod:lyrics-motion-') || !Number.isFinite(values.offset) || values.vertical != null) return values
    const { offset, ...current } = values
    return { ...current, vertical: Math.min(20, Math.max(-20, offset - 45)) }
  }
  function hydrate(mode, profile) {
    if (mode === 'sonnet') {
      if (!sonnetScope) registerK3()
      hydrateFoliumParamsForExport({ [sonnetScope]: profile.section || {} })
      return
    }
    hydrateFoliumParamsForExport({
      ['visualizer:' + mode.slice(4)]: motionOptions(mode, profile.params),
      ['section:' + mode]: profile.section || {}
    })
  }
  return { sections, blendStages, stores, register, stages, hydrate }
}
