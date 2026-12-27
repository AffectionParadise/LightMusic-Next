import assert from 'node:assert/strict'

// Compare the full layout, not just the arrow animation. Sampling a paused
// transition is deterministic even when CI drops frames.
export async function checkDisclosure(root, trigger, target = '') {
  const samples = await root.evaluate(
    async (el, { trigger, target }) => {
      const box = () => (target ? el.querySelector(target) : el)
      const height = () => box()?.getBoundingClientRect().height ?? 0
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const measure = () => {
        const heading = el.querySelector(trigger)
        if (!heading.matches('summary')) return
        const style = getComputedStyle(heading)
        const rect = heading.getBoundingClientRect()
        const left = parseFloat(style.paddingLeft)
        const right = parseFloat(style.paddingRight)
        if (left < 8 || left !== right || style.paddingTop !== style.paddingBottom ||
            rect.height < 30 || heading.scrollWidth > heading.clientWidth + 1)
          throw Error('Unbalanced or clipped summary: ' + [el.className, style.padding, rect.height])
        if (el.open) {
          const body = el.querySelector(':scope > .disclosure') || el
          const visible = Array.from(body.children).filter(
            (child) => child !== heading && child.getBoundingClientRect().height > 0
          )
          if (!visible.length) throw Error('Empty disclosure: ' + el.className)
          const bounds = el.getBoundingClientRect()
          const outer = getComputedStyle(el)
          const top = visible[0].getBoundingClientRect().top - rect.bottom
          const bottom = bounds.bottom - parseFloat(outer.borderBottomWidth) -
            parseFloat(outer.paddingBottom) - visible.at(-1).getBoundingClientRect().bottom
          if (top < 5 || Math.abs(top - bottom) > 1)
            throw Error('Uneven disclosure spacing: ' + [el.className, top, bottom])
        }
        return rect.height
      }
      const foldedHeight = measure()
      const sample = async () => {
        const before = height()
        el.querySelector(trigger).click()
        await frame()
        const animations =
          box()
            ?.getAnimations({ subtree: true })
            .filter((a) => a instanceof CSSTransition) || []
        const resize = animations.find((a) =>
          ['height', 'block-size', 'max-height'].includes(a.transitionProperty)
        )
        if (resize) {
          resize.pause()
          resize.currentTime = resize.effect.getTiming().duration * 0.4
        }
        // Chromium does not expose transitions inside the native details slot.
        // Sample it once layout starts changing, which can take several frames.
        const deadline = performance.now() + 350
        do {
          await frame()
        } while (height() === before && performance.now() < deadline)
        await frame()
        const during = height()
        const scaled = el
          .closest('.dialog')
          ?.getAnimations()
          .some((a) => a.constructor === Animation && a.effect.getKeyframes().some((k) => k.scale))
        if (scaled) throw Error('Dialog resized while revealing text')
        resize?.play()
        await Promise.allSettled(animations.map((a) => a.finished))
        await frame()
        const after = height()
        if (foldedHeight && Math.abs(measure() - foldedHeight) > 1)
          throw Error('Disclosure heading changed height')
        return [before, during, after]
      }
      return [await sample(), await sample()]
    },
    { trigger, target }
  )
  const [[short, opening, tall], [full, closing, folded]] = samples
  assert(short < opening && opening < tall && full > closing && closing > folded, JSON.stringify(samples))
  assert(Math.abs(short - folded) < 1 && Math.abs(tall - full) < 1, JSON.stringify(samples))
  return { folded, full }
}
