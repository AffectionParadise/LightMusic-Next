export type PipeWireFormat = {
  format?: string
  rate?: number
  channels?: number
  muted?: boolean
  volume?: number
}
export type PipeWireReading =
  | { status: 'unsupported' | 'unavailable' | 'timeout' | 'missing' | 'ambiguous' | 'stale' }
  | {
      status: 'ok'
      stream: PipeWireFormat
      device?: PipeWireFormat
      filters: number
      otherInputs?: number
      clock?: number
    }
