export interface KugouDetails {
  unavailable?: number
  unavailablePositions?: number[]
  special?: 'salesDay' | 'salesAll' | 'ai' | 'uni' | 'merchandise' | 'ringtones'
  excerpt?: { rank: number; name: string; by: string }[]
  intro?: string
  issue?: string
  periods?: { id: string; name: string }[]
  tags?: { id: string; name: string }[]
  bookRanks?: { id: string; name: string }[]
  dynamicCover?: boolean
  downloadTiers?: string[]
  trend?: { date: string; score: number }[]
  charts?: { id: string; name: string; highest: number; times: number }[]
  index?: { date: string; rank?: number; score: number; listeners?: number; increase?: number }
}
