// LightMusic host for the bundled Folia renderers (AGPL-3.0, see resources/folia/LICENSE).
import { bindFont } from '../shared/registerFont'
import '../shared/fonts.css'
import React, { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { motionValue } from 'framer-motion'
import Renderer from '@/components/visualizer/VisualizerRenderer'
import { findLatestActiveLineIndex } from '@/utils/appPlaybackHelpers'
import i18n from '@/i18n/config'
import modules from 'virtual:folia-mods'
import '@/index.css'

// Expose just the stage registration and per-session preferences. There is
// no main-process bridge, provider API or filesystem in this document.
function loadStage(id, load) {
  return lazy(async () => {
    const [{ default: activate }, { visualizersRegistry }, helpers] = await Promise.all([
      load(),
      import('@/mods/folium/registries/visualizers'),
      import('@/mods/folium/sharedHelpers')
    ])
    const values = new Map()
    const noop = () => {}
    await activate({
      env: { context: 'export' },
      log: console,
      events: { on: () => noop },
      storage: {
        get: async (key) => values.get(key),
        set: async (key, value) => {
          values.set(key, value)
        },
        delete: async (key) => {
          values.delete(key)
        }
      },
      registries: {
        visualizers: { register: (def) => visualizersRegistry.register(id, def) },
        commands: { register: () => noop },
        settingsSections: {
          register: ({ settings }) => {
            const defaults = Object.fromEntries(settings.map((item) => [item.key, item.defaultValue]))
            if (id === 'huajian') Object.assign(defaults, { ai: false, prefetch: false })
            return { settings: { get: () => defaults, onChange: () => noop } }
          }
        }
      },
      theme: helpers.FOLIUM_THEME_HELPERS,
      lyrics: helpers.FOLIUM_LYRICS_HELPERS
    })
    return { default: Renderer }
  })
}
const stages = new Map([...modules].map(([mode, args]) => [mode, loadStage(...args)]))
const currentTime = motionValue(0)
const audioPower = motionValue(0)
const audioBands = {
  bass: motionValue(0),
  lowMid: motionValue(0),
  mid: motionValue(0),
  vocal: motionValue(0),
  treble: motionValue(0),
  spectrum: motionValue(new Uint8Array(0))
}

function Stage({ port }) {
  const [settings, configure] = useState(null)
  const [index, setIndex] = useState(-1)
  useEffect(() => {
    let clock,
      frame,
      lastIndex = -1,
      lines = []
    function tick() {
      if (!clock) return
      const elapsed = clock.paused ? 0 : Math.max(0, Math.min(0.35, (Date.now() - clock.sent) / 1000))
      const time = clock.time + elapsed * clock.speed
      currentTime.set(time)
      const next = findLatestActiveLineIndex(lines, time)
      if (next !== lastIndex) {
        lastIndex = next
        setIndex(next)
      }
      if (elapsed < 0.35 && !clock.paused) frame = requestAnimationFrame(tick)
    }
    port.onmessage = ({ data }) => {
      if (data.config) {
        const { language, fontKey, ...props } = data.config
        bindFont('stage', fontKey || 'system')
        if (i18n.language !== language) void i18n.changeLanguage(language)
        lines = props.lines
        configure(props)
      } else {
        clock = data
        if (data.bins) {
          audioBands.spectrum.set(data.bins)
          for (const key in data.bands) audioBands[key].set(data.bands[key])
          audioPower.set((data.bands.bass + data.bands.lowMid) / 2)
        }
      }
      cancelAnimationFrame(frame)
      tick()
    }
    return () => {
      cancelAnimationFrame(frame)
      port.close()
    }
  }, [port])
  if (!settings) return null
  const Visualizer = stages.get(settings.mode) || Renderer
  return (
    <Suspense fallback={null}>
      <Visualizer
        {...settings}
        currentTime={currentTime}
        currentLineIndex={index}
        audioPower={audioPower}
        audioBands={audioBands}
        showText
        isPlayerChromeHidden
        showHarmonySubtitle
        harmonySubtitleBackground
        showSubtitleTranslation
        subtitleOverlayBackground
        subtitleUpcomingLyricsBlur
        lyricsFontScale={1}
        visualizerOpacity={1}
        staticMode={false}
      />
    </Suspense>
  )
}

function connect(event) {
  if (event.source !== parent || event.data !== 'lightmusic-stage' || !event.ports[0]) return
  window.removeEventListener('message', connect)
  const port = event.ports[0]
  createRoot(document.getElementById('stage')).render(<Stage port={port} />)
}
window.addEventListener('message', connect)
