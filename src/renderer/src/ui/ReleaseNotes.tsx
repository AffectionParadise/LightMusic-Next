import { Fragment, useMemo, type ReactNode } from 'react'
import { lexer, type MarkedToken, type Token, type Tokens } from 'marked'
import { isReleaseLink, type ReleaseInfo } from '../../../shared/update'

// Only render the built-in lexer tokens as React nodes. No HTML parser, embedded
// resources, arbitrary attributes or browser navigation from a release manifest.
function renderTokens(tokens: Token[], depth = 0): ReactNode {
  if (depth > 24) return tokens.map((t) => t.raw).join('')
  const children = (items: Token[]) => renderTokens(items, depth + 1)
  const cells = (row: Tokens.TableCell[]) =>
    row.map((cell, i) => {
      const Cell = cell.header ? 'th' : 'td'
      return (
        <Cell key={i} style={{ textAlign: cell.align || undefined }}>
          {children(cell.tokens)}
        </Cell>
      )
    })
  function render(token: MarkedToken): ReactNode {
    switch (token.type) {
      case 'heading': {
        const Heading = (['h3', 'h3', 'h4', 'h5', 'h6', 'h6'] as const)[token.depth - 1]
        return <Heading>{children(token.tokens)}</Heading>
      }
      case 'paragraph':
        return <p>{children(token.tokens)}</p>
      case 'list': {
        const items = token.items.map((item, i) => <li key={i}>{children(item.tokens)}</li>)
        return token.ordered ? (
          <ol start={token.start === 1 || token.start === '' ? undefined : token.start}>{items}</ol>
        ) : (
          <ul>{items}</ul>
        )
      }
      case 'strong':
      case 'em':
      case 'del':
      case 'blockquote': {
        const Tag = token.type
        return <Tag>{children(token.tokens)}</Tag>
      }
      case 'codespan':
        return <code>{token.text}</code>
      case 'code':
        return (
          <pre>
            <code>{token.text}</code>
          </pre>
        )
      case 'hr':
        return <hr />
      case 'br':
        return <br />
      case 'table':
        return (
          <div className="release-table" tabIndex={0}>
            <table>
              <thead>
                <tr>{cells(token.header)}</tr>
              </thead>
              <tbody>
                {token.rows.map((row, i) => (
                  <tr key={i}>{cells(row)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      case 'link':
        return isReleaseLink(token.href) ? (
          <button
            type="button"
            role="link"
            data-tip={token.href}
            onClick={() => void window.light.send({ type: 'updateLink', url: token.href })}
          >
            {children(token.tokens)}
          </button>
        ) : (
          children(token.tokens)
        )
      case 'text':
        return token.tokens ? children(token.tokens) : token.text
      case 'image':
      case 'escape':
        return token.text
      case 'def':
      case 'space':
        return null
      default:
        return token.raw
    }
  }
  return tokens.map((token, i) => <Fragment key={i}>{render(token as MarkedToken)}</Fragment>)
}

export default function ReleaseNotes({ version, notes }: ReleaseInfo) {
  return useMemo(() => {
    try {
      const tokens = lexer(notes, { gfm: true })
      const first = tokens[0]
      if (first?.type === 'heading' && first.depth === 1 && first.text === 'LightMusic-Next ' + version)
        tokens.shift()
      return renderTokens(tokens)
    } catch {
      return <p>{notes}</p>
    }
  }, [version, notes])
}
