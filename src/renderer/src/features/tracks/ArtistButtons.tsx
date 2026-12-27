import { creditHint, type creditLabels } from '../../../../shared/trackCredits'

// The tray and island receive public labels only. The main process resolves
// the slot against the session that was displayed when it was clicked.
export function ArtistButtons({ by, en, visit }: {
  by: ReturnType<typeof creditLabels>
  en: boolean
  visit: (slot: number) => void
}) {
  return by.map(({ name, person, direct }, i) => {
    const label = creditHint(person, name, direct, en)
    return (
      <span key={i} className="credit-person">
        {i > 0 && ' / '}
        {name === '—' || name === '-' ? name : (
          <button data-tip={label} aria-label={label} onClick={() => visit(i)}>{name}</button>
        )}
      </span>
    )
  })
}
