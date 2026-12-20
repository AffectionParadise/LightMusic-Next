import type { scenes } from '../../../../shared/listening'
import type { IconName } from '../../ui/Controls'

export const sceneIcons = {
  off: 'sceneOff',
  auto: 'sceneAuto',
  club: 'sceneClub',
  panorama: 'scenePanorama',
  cinema: 'cinemaScene',
  deep: 'bassScene',
  voice: 'sceneVoice',
  live: 'liveScene',
  speaker: 'stereoSpeakers',
  silk: 'chinaScene',
  hifi: 'hifiScene',
  hall: 'sceneHall',
  air: 'sceneAir',
  wide: 'sceneWide',
  vr: 'sceneVr',
  pure: 'scenePure',
  front: 'sceneFront',
  warm: 'warmScene',
  mobile: 'sceneMobile'
} as const satisfies Record<(typeof scenes)[number]['id'], IconName>
