// Interactive only. Keep the same native game HWND and swap chain alive
// through each transition, including direct exclusive/borderless swaps.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { displayOf } from './frame-probe.mjs'

export async function gameModes(api) {
  const {
    station,
    ids,
    role,
    playerRoles,
    focus,
    saved,
    validate,
    box,
    center,
    hit,
    same,
    fg,
    knownRole,
    check,
    present,
    place,
    guarded,
    until,
    openTray,
    visible,
    post,
    coverProbe,
    openOverlay,
    style
  } = api
  await focus(role)
  const initial = saved()
  const w = station.hwnd
  const onGame = () => same(fg(), w)
  const mode = { windowed: 1, borderless: 2, exclusive: 3 }
  const tracked = playerRoles()
  const pin = (key) => !!(style(ids[key], -20) & 8)
  const target = displayOf(w)
  const fills = () => box(w).every((v, i) => Math.abs(target[i] - v) <= 1)
  const local = tracked.filter((k) => String(displayOf(ids[k])) === String(target))
  const other = tracked.filter((k) => !local.includes(k) && k !== 'main')
  const register = () =>
    [...tracked, 'tray'].forEach((k, i) => {
      assert.ok(post(w, 0x8000 + 13, i, ids[k] || 0))
    })
  // Open another process without registering it as a player or a game.
  // This exercises the same unknown-window path as an unrelated overlay.
  await present(w)
  const overlay = await openOverlay()
  try {
    const [left, top, right, bottom] = box(ids.pip)
    // Keep the witness in its own topmost band without activating it.
    // SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOOWNERZORDER | SWP_NOSENDCHANGING
    assert.ok(place(overlay.hwnd, -1, left, top, right - left, bottom - top, 0x650))
    const coverState = () => ({
      hit: knownRole(hit(...center(ids.pip))),
      overlayTopmost: !!(style(overlay.hwnd, -20) & 8),
      pipTopmost: pin('pip'),
      aligned: box(overlay.hwnd).every((v, i) => v === [left, top, right, bottom][i]),
      expectedHit: same(hit(...center(ids.pip)), overlay.hwnd),
      activated: !onGame()
    })
    console.log('cover start', role, coverState())
    await delay(1660)
    console.log('cover end', role, coverState())
    const observation = coverProbe()
    check(
      same(hit(...center(ids.pip)), overlay.hwnd) &&
        pin('pip') &&
        onGame() &&
        observation?.source === 'display-fixture.exe' &&
        observation.sustained &&
        observation.pinned &&
        !observation.own &&
        observation.points >= 5,
      'external topmost cover isolated',
      observation
    )
  } finally {
    await overlay.close()
  }
  await delay(200)
  check(
    !coverProbe() && same(hit(...center(ids.pip)), ids.pip) && onGame(),
    'PiP recovered without activation'
  )

  // A normal window in the Alt+Tab order precedes the menu's opening.
  await focus(role)
  await openTray()
  const requested = performance.now()
  if (!api.activate(w)) await present(w)
  await until('game from tray', onGame)
  register()
  const rounds = []
  let previous = 0
  const play = async (name, duration) => {
    const start = performance.now()
    const entered = await station.request(name)
    if (entered.hr !== '00000000' || entered.mode !== mode[name])
      throw Error('mode entry failed ' + name + ' ' + entered.hr + ' observed ' + entered.mode)
    await delay(duration)
    let s = await station.request()
    // A successful mode change can return before DXGI delivers frame 1.
    // Preserve the original checkpoint and require an actual Present.
    const windowed = name === 'windowed'
    const settled = local.filter((k) =>
      windowed ? k !== 'main' && !pin(k) : !same(hit(...center(ids[k])), w)
    )
    if (!windowed && settled.length) {
      for (const k of settled)
        console.log('GAME obstruction', role, k, JSON.stringify(api.obstruction(ids[k])))
    }
    if (!s.frames) {
      console.log('GAME awaiting first Present', role, name, duration)
      await until(
        'first Present',
        async () => {
          s = await station.request()
          return s.frames > 0 || !s.mode || s.hr !== '00000000'
        },
        350,
        3
      )
    }
    const sample = {
      name,
      ms: Math.round(performance.now() - start),
      frames: s.frames,
      mode: s.mode,
      full: s.exclusive,
      overlap: s.overlap,
      roles: s.roles,
      again: s.flashes,
      foreign: s.foreign,
      lost: s.lost,
      last: s.lastCover,
      settled,
      other: other.filter((k) => !pin(k)),
      ticks: s.ticks,
      distance: s.distance,
      score: s.score,
      hr: s.hr
    }
    rounds.push(sample)
    console.log('GAME', role, JSON.stringify(sample))
    assert.ok(onGame(), 'foreground left game')
    assert.ok(
      s.current &&
        same(s.hwnd, w) &&
        s.mode === mode[name] &&
        s.exclusive === Number(name === 'exclusive') &&
        windowed !== fills() &&
        s.hr === '00000000' &&
        s.frames > 0 &&
        s.ticks > previous,
      'requested mode, same HWND, live game'
    )
    previous = s.ticks
  }
  try {
    console.log(
      'GAME from tray',
      role,
      Math.round(performance.now() - requested),
      'ms, visible',
      visible(ids.tray)
    )
    await play('borderless', 185)
    await play('windowed', 270)
    check(!visible(ids.tray) && onGame(), 'menu released on game activation')
    for (const duration of [115, 56, 32]) {
      for (const key of ['borderless', 'exclusive', 'borderless', 'windowed', 'exclusive', 'windowed'])
        await play(key, duration)
    }
    await play('borderless', 150)
    await play('exclusive', 215)
    const n = rounds.reduce((sum, r) => sum + r.frames, 0)
    console.log('GAME total', role, n)
    check(
      rounds.every((s) => !s.lost && !s.settled.length && !s.other.length),
      'all modes stable at checkpoints'
    )
    check(
      rounds.every((s) => !s.foreign),
      'no unrelated cover in fullscreen'
    )
    check(
      rounds.every((s) => !s.overlap && !s.again),
      'no player overlap after Present'
    )
    check(rounds.at(-1).score > 0 && rounds.at(-1).distance > 400, 'game continued through mode changes')
    assert.ok(onGame(), 'game still in foreground before Alt+Tab')
    guarded('alt')
    await until('Alt+Tab out of game', () => same(fg(), ids[role]))
    const out = await station.request()
    check(!out.exclusive && !out.mode, 'loss of focus released exclusive')
  } finally {
    await station.request('leave')
  }
  await delay(530)
  validate('native game return', initial)
  check(
    same(fg(), ids[role]) && tracked.filter((k) => k !== 'main').every(pin),
    'player focus and pins restored'
  )

  try {
    // Positive control after the clean sequence. Distinguish an external
    // HWND that survives a fullscreen handoff from the player's own PiP.
    await present(w)
    const normal = await station.request('windowed')
    assert.ok(normal.mode === mode.windowed && !normal.exclusive && onGame(), 'windowed control')
    await until('windowed PiP', () => pin('pip') && same(hit(...center(ids.pip)), ids.pip))
    let interrupted = false
    const blocker = await openOverlay()
    try {
      const [l, t, r, b] = box(ids.pip)
      assert.ok(onGame() && !!(style(blocker.hwnd, -20) & 0x08000000), 'passive overlay and active game')
      const raise = () => assert.ok(place(blocker.hwnd, -1, l, t, r - l, b - t, 0x650))
      raise()
      await delay(160)
      assert.ok(onGame() && same(hit(...center(ids.pip)), blocker.hwnd), 'cover before game switch')
      const full = await station.request('exclusive')
      assert.ok(full.exclusive && full.mode === mode.exclusive && onGame(), 'exclusive control')
      await delay(1200)
      const held = await station.request()
      const top = hit(...center(ids.pip))
      const persisted = same(top, blocker.hwnd)
      const identified = coverProbe()
      check(
        held.exclusive &&
          onGame() &&
          !held.overlap &&
          held.frames > 0 &&
          (persisted
            ? identified?.source === 'display-fixture.exe' && identified.sustained && held.foreign > 0
            : same(top, w) && !identified),
        'pre-existing overlay across exclusive entry',
        { persisted, heldFrames: held.frames, foreign: held.foreign, observation: identified }
      )
      // Raise once more after entry. Only attribute subsequent frame
      // hits to this part of the control.
      raise()
      // Capture the actual first hit, before a game that loses the
      // foreground releases DXGI and the restored PiP moves back on top.
      const first = hit(...center(ids.pip))
      const entry = same(first, blocker.hwnd) && api.sampleCover(ids.pip, first, false)
      await delay(1250)
      const status = await station.request()
      const additional = status.foreign - held.foreign
      const observation = coverProbe()
      const h = hit(...center(ids.pip))
      const external = same(h, blocker.hwnd)
      const covered =
        external &&
        observation?.source === 'display-fixture.exe' &&
        observation.sustained &&
        !observation.own &&
        additional > 0
      const protectedFrame = same(h, w) && !observation && !additional
      // Raising the control can cost the game its foreground and cause
      // it to release DXGI. Require a recorded neutral release, never a
      // player activation, timeout, or switch to an unknown application.
      interrupted = !status.mode && !status.exclusive && status.releaseCause === 1
      const stepped = status.frames > held.frames
      const sustained = status.exclusive && onGame() && stepped && (covered || protectedFrame)
      const revoked =
        interrupted &&
        entry &&
        entry.source === 'display-fixture.exe' &&
        entry.points === 9 &&
        !entry.own &&
        !entry.foreground &&
        entry.pinned &&
        same(h, ids.pip) &&
        pin('pip') &&
        !observation &&
        ['none', 'shell', 'witness'].includes(knownRole(fg()))
      check(
        !status.overlap && (sustained || revoked),
        interrupted
          ? 'external overlay interrupted exclusive without player focus'
          : 'exclusive external-cover control',
        {
          releaseCause: status.releaseCause,
          entry,
          external,
          observation,
          foreground: knownRole(fg()),
          exclusive: status.exclusive,
          frames: status.frames - held.frames,
          foreign: additional,
          overlap: status.overlap
        }
      )
    } finally {
      await blocker.close()
    }
    await delay(510)
    const after = await station.request()
    if (knownRole(fg()) === 'other') {
      console.log('GAME outside foreground', role, JSON.stringify(api.obstruction(ids.pip, fg())))
    }
    if (interrupted) {
      check(
        !after.mode && !after.exclusive && ['none', 'shell', 'witness'].includes(knownRole(fg())),
        'interruption did not activate a player',
        knownRole(fg())
      )
      validate('interrupted game return', initial)
    } else {
      check(
        same(hit(...center(ids.pip)), w) && after.exclusive && onGame() && !coverProbe(),
        'game hit restored after external cover'
      )
    }
    assert.notEqual(knownRole(fg()), 'other', 'unexpected foreground during control')
  } finally {
    await station.request('leave')
  }
  await delay(330)
  validate('external control cleanup', initial)
}
