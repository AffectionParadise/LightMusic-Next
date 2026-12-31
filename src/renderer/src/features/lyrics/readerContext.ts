import { createContext } from 'react'
import { regularDefaults } from '../../../../shared/regularAppearance'

export const Appearance = createContext(regularDefaults)
export type VoiceMetrics = { font: string; tracking: string; width: number }
export const ReaderMetrics = createContext<Map<string, VoiceMetrics> | null>(null)
