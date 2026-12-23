export type MovieFormat = { width: number; height: number; fps: number; frames: number }
// The lower-third template paints below 60%. Keep its empty top out of IPC.
export const lyricBand = (height: number) => Math.ceil(height * 0.4)
export type MovieRequest =
  | { type: 'start'; token: string; format: MovieFormat; session: number }
  | { type: 'append'; token: string; index: number; rgba: Uint8Array }
  | { type: 'probe' | 'cancel' | 'finish'; token: string }
export type MovieStatus = 'ok' | 'error' | 'cancel'
