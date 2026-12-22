export function releaseDate(value: unknown) {
  const raw = typeof value === 'number' || typeof value === 'string' ? String(value).trim() : ''
  if (!raw || /^0+$/.test(raw)) return
  if (/^\d{10}(?:\d{3})?$/.test(raw)) {
    const date = new Date(Number(raw) * (raw.length === 10 ? 1000 : 1))
    if (!Number.isFinite(date.getTime())) return
    return new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: 'Asia/Shanghai'
    }).format(date)
  }
  const found = raw.match(/^((?:18|19|20)\d\d)(?:[-\/.年]?(\d{1,2})[-\/.月]?(\d{1,2}))?(?:日|\s|T|$)/)
  if (!found) return
  if (!found[2]) return found[1]
  const date = found
    .slice(1, 4)
    .map((part) => part.padStart(2, '0'))
    .join('-')
  const valueOfDate = Date.parse(date)
  return Number.isFinite(valueOfDate) && new Date(valueOfDate).toISOString().startsWith(date)
    ? date
    : undefined
}

export function albumByline(value: string) {
  if (!value) return ''
  if (/^\d{1,2}:\d{2}:\d{2}$/.test(value)) return ''
  if (/^\d{4}[-./年]\d{1,2}[-./月]\d{1,2}(?:日|\s|T|$)/.test(value)) return releaseDate(value) || ''
  return value.replace(/(\d{4}[-./]\d{1,2}[-./]\d{1,2})[ T]00:00:00(?:\.0+)?(?=$|\s|[·,，])/g, '$1')
}
