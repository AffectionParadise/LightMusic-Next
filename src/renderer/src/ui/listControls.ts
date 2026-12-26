export type ListControls = {
  count: number
  selected: number
  filter: (text: string) => void
  selectAll: () => void
  invert: () => void
  clear: () => void
  play: () => void
  append: () => void
  insert: () => void
  like: () => void
  remove: () => void
  jot: () => void
  visible: (action: 'play' | 'append' | 'insert') => void
  saveSort: () => void
  filtered: boolean
}

export type LibraryControls = ListControls & { playlist?: string }
