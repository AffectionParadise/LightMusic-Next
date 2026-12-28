import { type CommentEntry } from '../../shared/comments'
import { entry, numberId, totalCount } from './commentEntries'
import { body } from '../media/remote'
import { type Results } from './catalogue'
import { type CommentPage } from './commentPage'

export async function dbCommentThreads(
  { id, kind, hot, page, offset, size, signal }: CommentPage,
  finish: (threads: CommentEntry[], more: boolean, total?: number) => Results
) {
  const { load } = await import('cheerio')
  const game = kind === 'radio' && id.startsWith('game_')
  const book = kind === 'radio' && id.startsWith('book_')
  const domain = kind === 'album' ? 'music' : book ? 'book' : 'movie'
  const target = numberId(book || game ? id.slice(5) : id)
  const url = game
    ? 'https://www.douban.com/game/' +
      target +
      '/comments?sort=' +
      (hot ? 'score' : 'time') +
      '&start=' +
      offset
    : 'https://' +
      domain +
      '.douban.com/subject/' +
      target +
      '/comments/?start=' +
      offset +
      '&limit=' +
      size +
      '&status=P&sort=' +
      (hot ? 'new_score' : 'time')
  const $ = load(await body(url, signal))
  const posts = $('.comment-item')
  if (!posts.length && !$('#comments,#comments-list,.comment-list').length) throw Error('restricted')
  const total = totalCount(
    $(game ? '#content h1' : 'li.is-active')
      .text()
      .match(/[（(](\d+)[）)]/)?.[1]
  )
  const threads = posts
    .toArray()
    .slice(0, 100)
    .flatMap((n) => {
      const post = $(n)
      const author = post.find(game ? '.user-info a' : '.comment-info a').first()
      const rating = (
        game ? post.find('.user-info span').eq(2) : post.find('[class*="allstar"]').first()
      )
        .attr('class')
        ?.match(/allstar(\d+)/)?.[1]
      const time = post.find(game ? '.pubtime' : '.comment-time').first()
      const message = post.find(game ? '.short' : 'p.comment-content').first()
      const c = entry(
        [
          author.text(),
          message.length ? message.text() : post.find('.short').text(),
          post
            .find(game ? '.digg span' : '.vote-count')
            .first()
            .text()
            .trim()
        ],
        {
          userId: author.attr('href')?.match(/\/people\/([^/]+)\//)?.[1],
          avatar: post.find('.avatar img').attr('src'),
          timeLabel: time.text().trim().slice(0, 40),
          time: (time.attr('title') || time.text())
            .trim()
            .replace(/[年月]/g, '-')
            .replace('日', ''),
          newAlbumScore: rating ? Math.floor(Number(rating) / 10) * 2 : undefined
        }
      )
      return c ? [c] : []
    })
  return finish(
    threads,
    total != null ? page * size < total : !!$('a.next,.next a, .paginator a.next').length,
    total
  )
}
