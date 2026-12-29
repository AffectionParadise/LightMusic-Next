import type { FoliaPair } from './foliaAi'

export type Theme = {
  folia?: FoliaPair
  id: string
  zh: string
  en: string
  mode: string
  background: string
  image: string
  colors: { textPrimary: string; accent: string; lyricHighlight?: string; spectrum?: string }
  opacity?: number
  category?: string
  recommendedFor?: readonly string[]
  contrastLevel?: string
  dynamicBackground?: boolean
  imagePosition?: string
}
