import type { BiliDelivery } from '../../shared/bili'
import type { Local, LxPlayback, Prefs } from '../../shared/model'
import type { NextSource } from './nextSource'

// 换源与媒体协议只共享回调契约，注册器增减其他参数时不改变这些类型。
export type MediaCallbacks = {
  get: (id: string) => Local | undefined
  prefs: (mediaId?: string) => Prefs
  quality: (
    id: string,
    track: Local,
    label: string,
    via?: string,
    lx?: LxPlayback,
    session?: string | null,
    delivery?: BiliDelivery
  ) => void
  watch: (id: string, track: Local, session?: string | null, preview?: string | null) =>
    (error?: unknown, timeout?: boolean) => void
  prepareNext: (track: Local, session: string | null) => NextSource | undefined
}
