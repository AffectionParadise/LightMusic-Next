const base = 'https://music.163.com/api/'
async function get(route) {
  try {
    const r = await fetch(base + route, { signal: AbortSignal.timeout(10000), redirect: 'error' })
    const data = await r.json()
    console.log(
      route.split('?')[0],
      r.status,
      data.code,
      Object.keys(data).slice(0, 8),
      Object.keys(data.result || {}).slice(0, 4)
    )
    return data
  } catch (e) {
    console.log(route.split('?')[0], e.message.slice(0, 60))
    return {}
  }
}
const rank = await get('toplist')
const top = rank.list?.[0]
if (top) {
  const a = await get('v6/playlist/detail?id=' + top.id + '&n=40&s=0')
  console.log('rank tracks', a.playlist?.tracks?.length)
}
for (const route of [
  'personalized/newsong',
  'playlist/highquality/list?limit=15',
  'discovery/newAlbum',
  'v1/artist/list?limit=15',
  'search/get/web?s=%E6%B5%B7&type=1000&limit=12',
  'search/get/web?s=%E6%B5%B7&type=10&limit=12',
  'search/get/web?s=%E6%B5%B7&type=100&limit=12',
  'search/get/web?s=%E6%B5%B7&type=1002&limit=12'
]) {
  const d = await get(route)
  const album = d.result?.albums?.[0]
  const artist = d.result?.artists?.[0]
  if (artist) await get('artists/' + artist.id)
  if (album) await get('album/' + album.id)
  if (route === 'personalized/newsong' && Array.isArray(d.result)) {
    console.log('new songs', d.result.length)
    for (const item of d.result.slice(0, 2)) {
      const r = await fetch(
        base + 'song/enhance/player/url?id=' + item.id + '&ids=[' + item.id + ']&br=128000',
        { signal: AbortSignal.timeout(8000), redirect: 'error' }
      ).catch(() => null)
      const audio = (await r?.json().catch(() => null))?.data?.[0]
      console.log('public audio', audio?.code, !!audio?.url, audio?.type, !!audio?.freeTrialInfo)
    }
  }
}
