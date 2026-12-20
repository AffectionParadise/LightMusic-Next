import { useId } from 'react'
import './playlistChoices.css'

type Choice<K extends string> = {
  key: K
  title: string
  detail: string
  badge?: string
  disabled?: boolean
}

type Props<K extends string> = {
  label: string
  note: string
  options: readonly Choice<K>[]
  value: K
  change: (key: K) => void
}

export function PlaylistChoices<K extends string>({ label, note, options, value, change }: Props<K>) {
  const id = useId()
  return (
    <div className={options.length > 2 ? 'playlist-choices multi-row' : 'playlist-choices'}>
      <div className="playlist-choices-heading">
        <strong id={id}>{label}</strong>
        <span id={id + '-note'}>{note}</span>
      </div>
      <div
        className="decision-choices"
        role="radiogroup"
        aria-labelledby={id}
        aria-describedby={id + '-note'}
      >
        {options.map(({ key, title, badge, detail, disabled }) => (
          <label key={key}>
            <span className="playlist-choice-title">
              <strong>{title}</strong>
              {badge && (
                <span className="playlist-choice-count" id={id + key + '-count'}>
                  {badge}
                </span>
              )}
            </span>
            <small id={id + key}>{detail}</small>
            <input
              type="radio"
              name={id}
              value={key}
              aria-label={title}
              aria-describedby={badge ? id + key + '-count ' + id + key : id + key}
              checked={value === key}
              disabled={disabled}
              onChange={() => change(key)}
            />
          </label>
        ))}
      </div>
    </div>
  )
}
