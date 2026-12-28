import { creditHint, type creditLabels } from '../../../../shared/trackCredits'

// 托盘和音乐岛仅接收公开标签，主进程按点击时显示的会话解析对应位置。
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
