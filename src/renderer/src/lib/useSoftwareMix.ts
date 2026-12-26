import { useSyncExternalStore } from 'react'
import type { State } from '../../../shared/model'
import { stemControls } from '../audio/liveMixer'

const usingMnn = () => stemControls.read().backend === 'mnn'

export function useSoftwareMix(s: State) {
  const native = useSyncExternalStore(stemControls.subscribe, usingMnn)
  return native && s.softwareGraphics
}
