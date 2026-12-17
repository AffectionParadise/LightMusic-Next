const s = encodeURIComponent('夜曲')
for (const path of [
  'search/get/web?s=' + s + '&type=1&limit=30&offset=0',
  'search/get?s=' + s + '&type=1&limit=30&offset=0'
]) {
  const r = await fetch('https://music.163.com/api/' + path, {
    redirect: 'manual',
    signal: AbortSignal.timeout(7000)
  })
  const j = await r.json().catch(() => null)
  const rows = j?.result?.songs
  console.log(
    r.status,
    j?.code,
    Object.keys(j || {}),
    rows?.length,
    rows?.length ? Object.keys(rows[0]) : ''
  )
}
