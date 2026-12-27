import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { spawn } from 'node:child_process'
import { expect, it, vi } from 'vitest'
import { windowsMedia } from '../../src/main/integrations/windowsMedia'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))

it('discards in-flight polls after a round trip, then verifies only the most recent click', () => {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), kill: vi.fn()
  })
  vi.mocked(spawn).mockReturnValueOnce(child as unknown as ReturnType<typeof spawn>)
  const sent: string[] = []
  child.stdin.on('data', chunk => sent.push(String(chunk).trim()))
  const receive = vi.fn()
  const connection = windowsMedia(receive)
  const reply = (revision: number) => child.stdout.write(JSON.stringify({
    players: [{ id: 1, name: 'cloudmusic.exe' }],
    track: {
      id: 1, revision, title: '合唱', artist: '甲、乙', album: '', playing: true, toggle: true,
      next: true, previous: true, seek: true, position: 1, duration: 30, rate: 1, updated: 1000
    }
  }) + '\n')
  const pin = (pin: number) => connection.request({ action: 'poll', pin, revision: 0 })
  const check = (verified: () => void) => connection.request({ action: 'poll', pin: 0, revision: 2, verified })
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
