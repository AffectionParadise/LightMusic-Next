const normalize = (value: string) => value.normalize('NFKC').toLowerCase().trim()

export function catalogueFilter(query: string) {
  const words = normalize(query).split(/\s+/u).filter(Boolean)
  return (text: string) => {
    const normalized = normalize(text)
    return words.every((word) => normalized.includes(word))
  }
}

// The music search UI sends the source code for an empty directory query.
export function directoryQuery(source: 'FA' | 'LZ', term: string) {
  return term.trim() === source ? '' : term.trim()
}

export function directoryPage<T>(matches: T[], page: number) {
  return { rows: matches.slice((page - 1) * 30, page * 30), more: matches.length > page * 30 }
}
