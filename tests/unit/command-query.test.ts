import { describe, expect, it } from 'vitest'
import {
  matchCommands,
  numericArgument,
  parseQuery,
  queueMatches
} from '../../src/renderer/src/features/commands/commandQuery'

describe('command palette', () => {
  it('keeps free text intact and distinguishes argument entry from command filtering', () => {
    expect(parseQuery(' > 搜索  Shape Of You')).toEqual({ id: 'search', text: 'Shape Of You' })
    expect(parseQuery('VOL：３５％')).toEqual({ id: 'volume', text: '３５％' })
    expect(parseQuery('倍速1.25')).toEqual({ id: 'speed', text: '1.25' })
    expect(parseQuery('queue ')).toEqual({ id: 'queue', text: '' })
    expect(parseQuery('播放队列').id).toBeUndefined()
    expect(parseQuery('queue').id).toBeUndefined()
    expect(parseQuery('volumeDown').id).toBeUndefined()
  })
  it('validates clock components, unit suffixes and playback limits before execution', () => {
    expect(numericArgument('volume', '３５％')).toBe(35)
    expect(numericArgument('volume', '100')).toBe(100)
    expect(numericArgument('volume', '101')).toBeUndefined()
    expect(numericArgument('volume', '+5', 2, 35)).toBe(40)
    expect(numericArgument('volume', '-10', 2, 5)).toBe(0)
    expect(numericArgument('seek', '1:09:50')).toBe(4190)
    expect(numericArgument('seek', '5:60')).toBeUndefined()
    expect(numericArgument('forward', '15 秒')).toBe(15)
    expect(numericArgument('rewind', '-15')).toBeUndefined()
    expect(numericArgument('speed', '1.25×')).toBe(1.25)
    expect(numericArgument('speed', '2.5')).toBeUndefined()
    expect(numericArgument('speed', '2.5', 3)).toBe(2.5)
    expect(numericArgument('sleep', '30 min')).toBe(30)
    expect(numericArgument('sleep', '1441')).toBeUndefined()
    expect(numericArgument('sleep', 'off')).toBe(0)
    for (const invalid of ['', '0x34', 'NaN', '1e2', '99% extra', 'Infinity', '1:10']) {
      expect(numericArgument('volume', invalid)).toBeUndefined()
    }
  })
  it('ranks exact aliases first and matches multi-word bilingual queries', () => {
    const list = [
      { id: 'queuePanel', zh: '打开播放队列', en: 'Open play queue' },
      { id: 'find', zh: '在队列中选歌', en: 'Find in queue', aliases: '队列 dl queue' }
    ]
    expect(matchCommands(list, '队列')[0]).toBe(list[1])
    expect(matchCommands(list, 'QUEUE')[0]).toBe(list[1])
    expect(matchCommands(list, 'dl')).toEqual([list[1]])
    expect(matchCommands(list, '打开 queue')).toEqual([list[0]])
    expect(matchCommands(list, 'not registered')).toEqual([])
  })
  it('addresses queue occurrences with one-based numbers or metadata', () => {
    expect(queueMatches('Coast', 'Light', '蓝色', 2, '#3')).toBe(true)
    expect(queueMatches('Coast', 'Light', '蓝色', 1, '#3')).toBe(false)
    expect(queueMatches('Coast', 'Light', '蓝色', 1, '蓝色 LIGHT')).toBe(true)
  })
})
