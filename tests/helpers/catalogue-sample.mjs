export const reason = (e) =>
  e.cause?.code ||
  e.detail ||
  (/^(schema( -?\d+)?|restricted|HTTP \d+)$/.test(e.message) ? e.message : e.constructor.name)

export async function pageStats(output, first, getNext) {
  output.total = first.total
  output.more = first.more
  if (first.more === true) {
    try {
      const next = await getNext()
      output.second = next.songs.length
      output.repeatsFirstPage =
        first.songs.length > 0 &&
        first.songs.length === next.songs.length &&
        first.songs.every((x, i) => x.id === next.songs[i].id)
    } catch (e) {
      output.second = reason(e)
    }
  }
}

export function logSample(source, output) {
  console.log(
    source,
    output.details?.titleMatch,
    output.total,
    output.count,
    output.second,
    output.repeatsFirstPage,
    output.play?.bytes || output.play,
    output.download?.bytes || output.download,
    output.error
  )
}
