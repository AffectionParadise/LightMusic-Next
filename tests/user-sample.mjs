export async function profileTracks(get, source, route) {
  if (route === 'authorHot') {
    const list = (await get('hot')).items
    const tracks = list[0] ? (await get('playlistId', list[0].id)).songs : []
    const author = tracks.flatMap((t) => t.credits || []).find((c) => c.id)
    return author ? (await get('userHotId', author.id)).songs : []
  }
  const user = (await get('user', source === 'FS' ? '音乐' : '周杰伦')).items[0]
  if (!user) return []
  if (route === 'userList') {
    const list = (await get('userId', user.id)).items.find((t) => t.kind === 'playlist')
    return list ? (await get('playlistId', list.id)).songs : []
  }
  const kind = {
    userAll: 'userAllId',
    userWeek: 'userWeekId',
    userHot: 'userHotId',
    userDesc: 'userDescId',
    user: 'userId'
  }[route]
  if (!kind) throw Error('Unknown profile test')
  return (await get(kind, user.id)).songs
}
