

export type CommentPage = {
  id: string
  kind: string
  hot: boolean
  page: number
  offset: number
  size: number
  signal: AbortSignal
}
