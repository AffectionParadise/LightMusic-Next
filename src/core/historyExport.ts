import type { HistoryEvent } from '../shared/playHistory'

// Only include display data. Local IDs may themselves contain paths.
function label(value = '') {
  return /(?:https?|file|blob|data):|(?:^|\s)(?:[a-z]:[\\/]|\\\\|\/[^/\s]+\/)/i.test(value)
    ? ''
    : value.replace(/[\x00-\x1f]/g, ' ').trim()
}
const columns = [
  'title',
  'artist',
  'album',
  'source',
  'origin',
  'quality',
  'startedUTC',
  'durationSeconds',
  'positionSeconds',
  'listenedMs',
  'reportMs',
  'status'
]
function fields(e: HistoryEvent) {
  return {
    title: label(e.title),
    artist: label(e.artist),
    album: label(e.album),
    source: label(e.source),
    origin: label(e.origin),
    quality: label(e.quality),
    startedUTC: e.started ? new Date(e.started).toISOString() : null,
    durationSeconds: e.duration || null,
    positionSeconds: e.started || e.position ? e.position : null,
    listenedMs: e.started ? e.ms : null,
    reportMs: e.started ? Object.values(e.slots).reduce((a, b) => a + b, 0) : null,
    status: e.started ? e.end : 'legacy'
  }
}
function cell(value: unknown) {
  const field = String(value ?? '')
  return '"' + (/^[=+@-]/.test(field) ? "'" : '') + field.replaceAll('"', '""') + '"'
}

// One bounded chunk at a time. Separators belong to records, so chunk boundaries
// never introduce extra headers, empty lines, or duplicate JSON delimiters.
export function* historyExportChunks(rows: HistoryEvent[], format: 'csv' | 'json') {
  const csv = format === 'csv'
  let chunk = csv ? '\uFEFF' + columns.join(',') : '{\n  "version": 1,\n  "records": ['
  for (let i = 0; i < rows.length; i++) {
    const item = fields(rows[i])
    if (csv) chunk += '\r\n' + Object.values(item).map(cell).join(',')
    else chunk += (i ? ',\n' : '\n') + '    ' + JSON.stringify(item, null, 2).replaceAll('\n', '\n    ')
    if (chunk.length >= 65536) {
      yield chunk
      chunk = ''
    }
  }
  if (!csv) chunk += (rows.length ? '\n  ' : '') + ']\n}'
  if (chunk) yield chunk
}

export function historyExport(rows: HistoryEvent[], format: 'csv' | 'json') {
  return [...historyExportChunks(rows, format)].join('')
}
