// LightMusic's standalone Folia rendering test. The fixture and scoring rules
// ship with the bundled renderer. The optional second pass is synchronised
// with analysis in a separate process. No audio is passed to this frame.
import React, { Suspense, useEffect, useState } from 'react'
import { motionValue } from 'framer-motion'
import Renderer from '@/components/visualizer/VisualizerRenderer'
import { LyricRenderQualityGlobalContext } from '@/components/visualizer/renderQuality/lyricRenderQualityPin'
import { DEFAULT_THEME } from '@/services/baseThemes'
import { buildFixtureLines, fixtureBands, FIXTURE_SECONDS } from '@/components/perfCheck/perfCheckFixture'
import {
  buildPerfCheckLadder,
  frameStats,
  framesSmooth,
  medianOf,
  recommendStep,
  targetIntervalMs
} from '@/components/perfCheck/perfCheckPlan'
import { findLatestActiveLineIndex } from '@/utils/appPlaybackHelpers'
import { setGlobalVisualizerFrameRate } from '@/utils/frameRateLimiter'
import { setGlowBlurQuantized } from '@/utils/glowBlurQuantize'

const lines = buildFixtureLines()
const position = motionValue(0),
  power = motionValue(0)
const bands = Object.fromEntries(
  ['bass', 'lowMid', 'mid', 'vocal', 'treble'].map((k) => [k, motionValue(0)])
)
const tuning = {}

export function Benchmark({ port, config }) {
  const [step, show] = useState(null)
  const [line, setLine] = useState(-1)
  useEffect(() => {
    let frame,
      previous = 0,
      lastLine = -1
    const calibration = []
    const results = []
    let loaded = false
    setGlowBlurQuantized(config.quantize)
    function calibrate(now) {
      if (previous && now > previous) calibration.push(now - previous)
      previous = now
      if (calibration.length < 24) {
        frame = requestAnimationFrame(calibrate)
        return
      }
      const refreshMs = medianOf(calibration)
      const plan = buildPerfCheckLadder(config.settings, { refreshMs, autoAntialias: false })
      function measure(index) {
        if (index === plan.length) {
          if (config.analysis && !loaded) {
            port.onmessage = ({ data }) => {
              if (data !== 'ready') return
              port.onmessage = null
              loaded = true
              measure(0)
            }
            port.postMessage({ startAnalysis: true })
            return
          }
          const best = recommendStep(results)
          port.postMessage({ results, best })
          return
        }
        const { settings } = plan[index]
        const target = targetIntervalMs(settings.frameRate, refreshMs)
        setGlobalVisualizerFrameRate(settings.frameRate)
        show({ settings, index: loaded ? plan.length + index : index })
        port.postMessage({ run: index + 1, total: plan.length, settings, loaded })
        const intervals = []
        let start, prev
        function draw(t) {
          start ??= t
          const elapsed = t - start
          const time = (elapsed / 1000) % FIXTURE_SECONDS
          position.set(time)
          const sample = fixtureBands(time)
          power.set(sample.power)
          for (const key of Object.keys(bands)) bands[key].set(sample[key])
          const next = findLatestActiveLineIndex(lines, time)
          if (lastLine !== next) {
            lastLine = next
            setLine(next)
          }
          if (elapsed >= 2000) {
            if (prev && t > prev) intervals.push(t - prev)
            prev = t
          }
          if (elapsed < (config.analysis ? 5500 : 11000)) {
            frame = requestAnimationFrame(draw)
            return
          }
          if (!intervals.length || !document.querySelector('canvas')) {
            port.postMessage({ failed: true })
            return
          }
          const stats = frameStats(intervals, target)
          if (loaded) {
            results[index].picture = results[index].withAnalysis
            results[index].withAnalysis = stats
            results[index].smooth = framesSmooth(stats)
          } else results.push({ settings, withAnalysis: stats, smooth: framesSmooth(stats) })
          measure(index + 1)
        }
        frame = requestAnimationFrame(draw)
      }
      measure(0)
    }
    frame = requestAnimationFrame(calibrate)
    return () => {
      cancelAnimationFrame(frame)
      port.onmessage = null
      setGlobalVisualizerFrameRate('off')
    }
  }, [port, config])
  if (!step) return null
  return (
    <LyricRenderQualityGlobalContext.Provider value={step.settings}>
      <Suspense fallback={null}>
        <Renderer
          key={step.index}
          mode="tempera"
          visualizerTunings={tuning}
          currentTime={position}
          duration={FIXTURE_SECONDS}
          currentLineIndex={line}
          lines={lines}
          theme={DEFAULT_THEME}
          isDaylight={false}
          audioPower={power}
          audioBands={bands}
          songTitle="LightMusic"
          songArtist="Folia"
          showText
          seed="perf-check"
          paused={false}
          isPlayerChromeHidden
        />
      </Suspense>
    </LyricRenderQualityGlobalContext.Provider>
  )
}
