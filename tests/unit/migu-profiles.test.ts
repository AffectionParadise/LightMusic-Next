import { afterEach, expect, it, vi } from 'vitest'
import { comments } from '../../src/services/catalogue/comments'
import { playlistInfo } from '../../src/services/catalogue/playlistInfo'
import { commentAuthor } from '../../src/shared/comments'
import { userLink } from '../../src/shared/user'

afterEach(() => {
  vi.unstubAllGlobals()
})
const id = '12345678-abcd-1234-abcd-000000000001'
const numeric = '12345678901234567890123'
const avatar = 'https://pl.nf.migu.cn/portrait.jpg'
const labels = {
  userIdentityInfoItems: [{ name: '乐评人' }],
  userTagInfos: [
    { name: '乐评人' },
    { name: '音乐创作者', actionUrl: 'https://example.org' },
    { name: 'https://example.org/' },
    { name: 'x'.repeat(99) }
  ]
}
const playlist = {
  musicListId: '123',
  title: '测试歌单',
  ownerId: id,
  ownerName: '歌单作者',
  ownerPic: avatar,
  ...labels
}
async function owner(change: object = {}) {
  vi.stubGlobal('fetch', async () =>
    Response.json({ code: '000000', resource: [{ ...playlist, ...change }] })
  )
  return playlistInfo('MG', '123', new AbortController().signal)
}
it('binds public owner information only to its original Migu playlist', async () => {
  const data = await owner()
  expect(data.publicOwner).toEqual({
    id,
    source: 'MG',
    name: playlist.ownerName,
    avatar,
    labels: ['乐评人', '音乐创作者'],
    local: { text: playlist.title, playlist: true }
  })
  expect(userLink('MG', id)).toBeUndefined()
  expect((await owner({ ownerPic: 'https://example.org/avatar.jpg' })).publicOwner?.avatar).toBeUndefined()
  await expect(owner({ musicListId: '456' })).rejects.toThrow('id')
})
it.each([
  { musicListId: null },
  { ownerId: 0 },
  { ownerId: 1e22 },
  { ownerId: '../x' },
  { ownerCancelled: true },
  { ownerName: '' }
])('does not link an unverified playlist owner %j', async (patch) => {
  expect((await owner(patch)).publicOwner).toBeUndefined()
})
it('preserves long IDs and resolves reply authors independently of the parent and display name', async () => {
  const user = { nickName: '同名', userId: numeric, bigIcon: avatar, ...labels }
  const item = (patch: object) => ({ commentInfo: '音乐', user: { ...user, ...patch } })
  vi.stubGlobal('fetch', async (input: string) =>
    input.includes('resourceinfo')
      ? Response.json({ resource: [{ copyrightId: '60054701934', songId: '2768' }] })
      : Response.json({
          data: {
            comments: [
              {
                ...item({}),
                replyComments: [item({ userId: id }), item({ cancelled: true }), item({ userId: 1e22 })]
              }
            ]
          }
        })
  )
  const data = await comments('MG', 'new.song.60054701934', 1, new AbortController().signal)
  const entry = data.threads![0]
  const author = commentAuthor('MG', entry)
  expect(author).toMatchObject({ id: numeric, labels: ['乐评人', '音乐创作者'], local: { text: '音乐' } })
  expect(JSON.stringify(author)).not.toContain('example.org')
  expect(commentAuthor('MG', entry.replies[0])?.id).toBe(id)
  expect(entry.replies[1].avatar).toBeUndefined()
  expect(entry.replies[1].authorLabels).toBeUndefined()
  for (const child of entry.replies.slice(1)) expect(commentAuthor('MG', child)).toBeUndefined()
})
