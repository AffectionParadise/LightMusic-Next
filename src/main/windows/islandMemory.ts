import { z } from 'zod'
import { miniLimits } from '../../core/mini'
import { defaults, readPlacement, type IslandPlacementV1, type Placement } from '../../core/islandPlacement'
import type { IslandPreferences, IslandSetting, IslandMove } from '../../shared/island'

const id = z.number().int().positive().safe()
const delta = z.number().finite().min(-100000).max(100000)
const local = z.number().int().min(0).max(4096)
const [minSize, maxSize] = miniLimits.islandLyricSize
export const moveSchema: z.ZodType<IslandMove> = z.union([
  z.object({
    kind: z.literal('lyrics'),
    patch: z.union([
      z.object({ islandLyricOnly: z.boolean() }).strict(),
      z.object({ islandLyricAlign: z.enum(['left', 'center', 'right']) }).strict(),
      z.object({ islandLyricBackground: z.boolean() }).strict(),
      z.object({ islandLyricSize: z.number().int().min(minSize).max(maxSize) }).strict()
    ])
  }).strict(),
  z
    .object({
      kind: z.literal('menu'),
      pointer: z.boolean().optional(),
      anchor: z.object({ x: local, y: local, height: local }).strict().optional()
    })
    .strict(),
  z
    .object({
      kind: z.enum([
        'dismiss',
        'follow',
        'pin',
        'dock',
        'lock',
        'reset',
        'find',
        'keep',
        'revert',
        'undo',
        'return',
        'retry',
        'musicAccounts',
        'main'
      ])
    })
    .strict(),
  z.object({ kind: z.literal('start'), id, x: delta, y: delta, touch: z.boolean() }).strict(),
  z.object({ kind: z.enum(['drag', 'end']), id, x: delta, y: delta, alt: z.boolean() }).strict(),
  z.object({ kind: z.enum(['cancel', 'confirm']), id }).strict(),
  z
    .object({
      kind: z.literal('step'),
      id,
      x: z.number().int().min(-8).max(8),
      y: z.number().int().min(-8).max(8)
    })
    .strict(),
  z.object({ kind: z.literal('move'), target: z.enum(['strip', 'card']) }).strict(),
  z.object({ kind: z.literal('preset'), index: z.number().int().min(0).max(8) }).strict(),
  z.object({ kind: z.literal('display'), index: z.number().int().safe() }).strict()
])

// 会话布局在卡片关闭后仍保留，仅将明确决定交给写入器。
export class IslandMemory {
  value: Placement
  remember: boolean
  found = false
  back = false
  failed = false
  private previous?: Placement
  private dirty = false
  constructor(
    raw: unknown,
    private write: (data: IslandPlacementV1) => void,
    private notify: (p: IslandPreferences) => void
  ) {
    const data = readPlacement(raw)
    this.remember = data.remember
    this.value = data.remember
      ? { strip: data.strip, cards: data.cards, locked: data.locked, orientation: data.orientation }
      : defaults()
  }
  get status(): IslandPreferences {
    return {
      remember: this.remember,
      locked: this.value.locked,
      undo: !!this.previous,
      found: this.found,
      back: this.back,
      failed: this.failed
    }
  }
  sync() {
    this.notify(this.status)
  }
  saved(ok: boolean) {
    if (!this.dirty) return
    if (ok) this.dirty = false
    if (this.failed !== !ok) {
      this.failed = !ok
      this.sync()
    }
  }
  private persist() {
    this.dirty = true
    this.write(
      this.remember ? { version: 1, remember: true, ...this.value } : { version: 1, remember: false }
    )
  }
  commit(next: Placement, undo = false) {
    this.previous = undo ? this.value : undefined
    this.value = next
    if (this.remember) this.persist()
    this.sync()
  }
  setting(action: IslandSetting) {
    const value = this.value
    switch (action) {
      case 'undo':
        if (this.previous) this.commit(this.previous)
        return
      case 'reset':
        this.commit(defaults(), true)
        return
      case 'lock':
      case 'unlock':
        this.commit({ ...value, locked: action === 'lock' })
        return
      case 'retry':
        if (this.failed) this.persist()
        return
      case 'remember':
      case 'forget':
        this.remember = action === 'remember'
        this.previous = undefined
        this.persist()
        this.sync()
    }
  }
  close() {
    this.found = this.back = false
    if (!this.remember) {
      this.value = defaults()
      this.previous = undefined
    }
    this.sync()
  }
}
