type Props = {
  kind: string
  term: string
  en: boolean
  open: (kind: string, term: string, label: string) => void
}

export function QiPanel({ kind, term, en, open }: Props) {
  if (!['music', 'album', 'artist'].includes(kind) || !term.trim()) return null
  const label = en ? 'All results' : '综合搜索'
  return (
    <div className="row categories" role="group" aria-label={en ? 'Qianqian Music' : '千千音乐'}>
      <button type="button" className="pill" onClick={() => open('qiOverview', term, label + ' · ' + term)}>
        {label}
      </button>
    </div>
  )
}
