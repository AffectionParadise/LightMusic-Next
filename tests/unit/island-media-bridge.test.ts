import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { spawn } from 'node:child_process'
import { expect, it, vi } from 'vitest'
import { windowsMedia } from '../../src/main/integrations/windowsMedia'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))

function bridge() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), kill: vi.fn()
  })
  vi.mocked(spawn).mockReturnValueOnce(child as unknown as ReturnType<typeof spawn>)
  const sent: string[] = []
  child.stdin.on('data', chunk => sent.push(String(chunk).trim()))
  const receive = vi.fn()
  const connection = windowsMedia(receive)
  const reply = (revision: number, accepted?: boolean, id = 1, confirmCover?: boolean) => child.stdout.write(JSON.stringify({
    accepted, confirmCover,
    players: [{ id, name: 'cloudmusic.exe' }],
    track: {
      id, revision, title: '合唱', artist: '甲、乙', album: '', playing: true, toggle: true,
      next: true, previous: true, seek: true, position: 1, duration: 30, rate: 1, updated: 1000
    }
  }) + '\n')
  const pin = (pin: number) => connection.request({ action: 'poll', pin, revision: 0 })
  const check = (verified: () => void) => connection.request({ action: 'poll', pin: 0, revision: 2, verified })
  return { sent, connection, receive, reply, pin, check }
}

it('confirms split metadata promptly without delaying a new transport command or continuously polling', () => {
  vi.useFakeTimers()
  const { connection, sent, reply } = bridge()
  try {
    reply(1, undefined, 1, true)
    vi.advanceTimersByTime(150)
    expect(sent).toHaveLength(2)
    reply(1, undefined, 1, true)
    connection.request({ action: 'next', pin: 0, revision: 1 })
    expect(sent[2]).toBe('next 0 1 0')
    reply(1, true)
    vi.advanceTimersByTime(90)
    reply(2)
    vi.advanceTimersByTime(300)
    expect(sent).toHaveLength(4)
  } finally {
    connection.close()
    vi.useRealTimers()
  }
})

it('discards in-flight polls after a round trip, then verifies only the most recent click', () => {
  const { sent, connection, receive, reply, pin, check } = bridge()
  try {
    pin(1)
    pin(0)
    reply(1)
    expect(receive).not.toHaveBeenCalled()
    expect(sent).toEqual(['poll 0 0 0', 'select 0 0 0'])
    reply(2)
    expect(receive).toHaveBeenCalledOnce()
    connection.request({ action: 'toggle', pin: 0, revision: 2 })
    const obsolete = vi.fn(), current = vi.fn()
    check(obsolete)
    check(current)
    reply(2)
    expect(current).not.toHaveBeenCalled()
    expect(sent.slice(2)).toEqual(['toggle 0 2 0', 'poll 0 2 0'])
    reply(2)
    expect(obsolete).not.toHaveBeenCalled()
    expect(current).toHaveBeenCalledOnce()
    check(obsolete)
    reply(3)
    expect(obsolete).not.toHaveBeenCalled()
    check(obsolete)
    pin(1)
    reply(2)
    expect(obsolete).not.toHaveBeenCalled()
  } finally {
    connection.close()
  }
})

it('reports a seek target only for a confirmed command on the same recording', () => {
  const { connection, receive, reply } = bridge()
  const seek = { action: 'seek', pin: 0, revision: 2, time: 13 } as const
  try {
    reply(2)
    connection.request(seek)
    reply(2, true)
    expect(receive.mock.lastCall![0].acceptedSeek).toBe(13)
    connection.request(seek)
    reply(2, false)
    expect(receive.mock.lastCall![0].acceptedSeek).toBeUndefined()
    connection.request(seek)
    reply(3, true)
    expect(receive.mock.lastCall![0].acceptedSeek).toBeUndefined()
  } finally {
    connection.close()
  }
})

it('waits for the next revision between rapid skips and ignores the outgoing artist', () => {
  vi.useFakeTimers()
  const { sent, connection, receive, reply, check } = bridge()
  const open = vi.fn()
  const next = { action: 'next', pin: 0, revision: 2 } as const
  try {
    reply(2)
    connection.request(next)
    connection.request(next)
    check(open)
    reply(2, true)
    vi.advanceTimersByTime(90)
    expect(sent.at(-1)).toBe('poll 0 0 0')
    reply(2)
    check(open)
    vi.advanceTimersByTime(90)
    reply(3)
    expect(sent).toEqual(['poll 0 0 0', 'next 0 2 0', 'poll 0 0 0', 'poll 0 0 0', 'next 0 3 0'])
    reply(3, true)
    vi.advanceTimersByTime(90)
    reply(4)
    expect(receive.mock.calls.map(([report]) => report.track.revision)).toEqual([2, 3, 4])
    expect(open).not.toHaveBeenCalled()
    expect(next.revision).toBe(2)
  } finally {
    connection.close()
    vi.useRealTimers()
  }
})

it('never transfers queued skips to another player or an expired transition', () => {
  vi.useFakeTimers()
  const { sent, connection, reply, pin } = bridge()
  const burst = (revision: number) => {
    connection.request({ action: 'next', pin: 0, revision })
    connection.request({ action: 'previous', pin: 0, revision })
    reply(revision, true)
    vi.advanceTimersByTime(90)
  }
  try {
    reply(2)
    burst(2)
    reply(3, undefined, 2)
    burst(3)
    vi.advanceTimersByTime(2001)
    reply(4)
    burst(4)
    pin(1)
    reply(5)
    reply(6)
    expect(sent.filter(line => line.startsWith('next'))).toHaveLength(3)
    expect(sent.some(line => line.startsWith('previous'))).toBe(false)
    expect(sent.at(-1)).toBe('select 1 0 0')
  } finally {
    connection.close()
    vi.useRealTimers()
  }
})
