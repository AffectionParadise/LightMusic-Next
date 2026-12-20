export interface KugouDetails {
  unavailable?: number
  intro?: string
  issue?: string
  periods?: string[]
  dynamicCover?: boolean
  index?: { date: string; rank?: number; score: number; listeners?: number; increase?: number }
}
