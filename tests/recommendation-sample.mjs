// Stable source IDs keep the feed, official MV and follow-up routes reproducible.
export async function recommendationTracks(get, source, route) {
  if (route === 'songVideo')
    return (await get('songVideosId', source === 'QQ' ? '000yg6pd41Ysc5' : '1330348068')).songs
  if (route === 'official') return (await get('songVideosId', '1974443814')).songs
  if (route === 'relatedVideo') {
    const video = (await get('mvTop')).songs[0]
    return video?.resourceId ? (await get('related', 'video.' + video.resourceId)).songs : []
  }
  if (route === 'similarMV') return (await get('related', 'video.14688453')).songs
  if (route === 'similarList') {
    const match = (await get('related', 'playlist.2936255937')).items[0]
    return match ? (await get('playlistId', match.id)).songs : []
  }
  if (route === 'organization') {
    const group = (await get('singers')).items.find((t) => t.id.startsWith('org_'))
    const radio = group && (await get('artistId', group.id)).items[0]
    return radio ? (await get('radioId', radio.id)).songs : []
  }
  if (route === 'radioDesc') {
    const radio = (await get('hotRadio')).items[0]
    return radio ? (await get('radioDescId', radio.id)).songs : []
  }
}
