import { useId } from 'react'

// Decorative covers stay local even when a subscription or server is unreachable.
export function MediaLandscape({ home }: { home: boolean }) {
  const id = useId()
  const paint = (name: string) => 'url(#' + id + name + ')'
  const ink = home ? '#07292f' : '#24194a'
  const lake = home ? '#41b0a6' : '#9474e5'
  const light = home ? '#ffe497' : '#ffba9a'
  return (
    <svg viewBox="0 0 320 440" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'sky'} x2="0" y2="1">
          <stop stopColor={home ? '#103951' : '#423291'} />
          <stop offset=".46" stopColor={home ? '#43abbb' : '#a684ff'} />
          <stop offset=".72" stopColor={light} />
        </linearGradient>
        <linearGradient id={id + 'water'} x2="0" y2="1">
          <stop stopColor={lake} />
          <stop offset="1" stopColor={ink} />
        </linearGradient>
        <linearGradient id={id + 'sun'} x2="0" y2="1">
          <stop stopColor="#fff9db" />
          <stop offset="1" stopColor={light} />
        </linearGradient>
        <linearGradient id={id + 'chrome'}>
          <stop stopColor="#fff5da" />
          <stop offset=".6" stopColor="#ffb99d" />
          <stop offset="1" stopColor="#eb7897" />
        </linearGradient>
        <path
          id={id + 'pine'}
          d="M0 0l-5 18 2-1-5 13 3-1-6 14 4-1-7 17 13-3v9h2v-9l13 3-7-17 4 1-6-14 3 1-5-13 2 1z"
        />
        <path id={id + 'star'} d="M0-5Q0 0 4 0Q0 0 0 5Q0 0-4 0Q0 0 0-5" />
      </defs>
      <path fill={paint('sky')} d="M0 0h320v440H0z" />
      <g fill="white">
        {Array.from({ length: 50 }, (_, i) => (
          <circle
            key={i}
            cx={(i * 83) % 319}
            cy={(i * i * 11 + 31) % 171}
            opacity={0.35 + (i % 5) * 0.13}
            r={i % 3 === 0 ? 1.2 : 0.7}
          />
        ))}
        {[
          [46, 84],
          [91, 38],
          [268, 124],
          [215, 69],
          [32, 163],
          [277, 46]
        ].map(([x, y]) => (
          <use key={x} href={'#' + id + 'star'} x={x} y={y} />
        ))}
        <path opacity=".6" d="M248 32l-58 32 9-7zM124 55L70 91l7-7z" />
        <path opacity=".18" d="M0 170q36-22 62-4l55 6H0zm320-46q-29-12-46-3l-43 6h89z" />
      </g>
      <g transform={home ? 'translate(206 124)' : 'translate(160 171)'}>
        <circle r={home ? 51 : 86} fill={paint('sun')} />
        {[1, 2, 3].map((n) => (
          <circle key={n} fill="none" stroke="#fff8df" opacity={0.36 / n} r={(home ? 51 : 86) + n * 14} />
        ))}
      </g>
      <path
        fill={home ? '#519799' : '#ad78b3'}
        d="M0 204l35-20 62 44 27-9 82-45 21 13 21-4 49-29 23 10v134H0z"
      />
      <path fill={home ? '#237c86' : '#7754ab'} d="M0 181l53 24 31 3 34 24 32 7 77-27 17 4 76-40v123H0z" />
      <path fill={home ? '#195569' : '#503686'} d="M0 214q83 2 121 44l39 6 68-23 24 1 68-37v104H0z" />
      {home ? (
        <g>
          <path fill="#103844" d="M95 206l55-64 90 16 48 63-9 41-89 7-95-14z" />
          <path fill="#a45c42" d="M102 202l48-56 48 64v53l-96-7z" />
          <path fill="#683e3a" d="M198 210l80 6v44l-80 3z" />
          <path fill="#122b3c" d="M84 206l65-77 99 15 52 74-102-7-49-62-50 59z" />
          <path fill="#c3e7d5" d="M84 206l65-77 99 15 52 74-57-69-88-11 47 71-53-69-56 66z" />
          <path fill="#192d34" d="M225 156v-38h17v49zM124 253v-53l25-31 26 31v57z" />
          <path
            fill={paint('sun')}
            d="M129 207v-5l18-22v27zm22-27 19 22v5h-19zm-22 31h18v39h-18zm22 0h19v39h-19zm64 11h13v20h-13zm17 1h14v19h-14zm20 1h12v18h-12z"
          />
          <path fill="#ffb452" d="M120 250h56l22 18H82z" />
          <path
            fill="none"
            stroke="#fcffff"
            opacity=".65"
            strokeWidth="2"
            d="M232 109c19-9-17-15 4-28m6 20q5-4 1-9"
          />
        </g>
      ) : (
        <g transform="translate(160 166) rotate(12)">
          <g fill="none" stroke={ink} strokeWidth="9" strokeLinecap="round">
            <path d="M-50 1v9a50 50 0 00100 0V1M0 61v55" />
            <path
              stroke="#fff3ef"
              strokeWidth="3.5"
              d="M-59-58q-22 21 0 44m-13-55q-31 32 0 66M59-58q22 21 0 44m13-55q31 32 0 66"
            />
          </g>
          <rect x="-39" y="-77" width="78" height="121" rx="39" fill={ink} />
          <rect x="-34" y="-72" width="68" height="109" rx="34" fill={paint('chrome')} />
          <g fill="none" stroke={ink} strokeLinecap="round" strokeWidth="5">
            {[-51, -40, -29, -18, -7, 4].map((y) => (
              <path key={y} d={'M-32 ' + y + 'h22m20 0h22'} />
            ))}
            <path d="M-11 20h22" strokeWidth="8" />
          </g>
          <circle cy="20" cx="-9" r="2" fill="white" />
        </g>
      )}
      <path fill={paint('water')} d="M0 260h320v180H0z" />
      <g fill={light}>
        {Array.from({ length: 14 }, (_, i) => (
          <rect
            key={i}
            x={104 + ((i * 37) % 45)}
            y={261 + i * 4.2}
            width={25 + ((i * 19) % 49)}
            height={2}
            opacity={0.9 - i * 0.06}
          />
        ))}
      </g>
      <g fill={ink}>
        <path d="M0 240q59 20 134 19l-30 5H0zm320-15-54 27-97 9 64 5h87z" />
        {[
          [0, 259, 1.7],
          [24, 260, 1.25],
          [44, 261, 0.9],
          [61, 260, 0.7],
          [76, 260, 0.83],
          [93, 259, 0.4],
          [283, 261, 0.75],
          [304, 259, 1.55],
          [320, 255, 1.8],
          [5, 341, 2.3],
          [35, 341, 1.4],
          [60, 344, 1],
          [298, 340, 1.9],
          [273, 332, 1.5],
          [242, 343, 0.92]
        ].map(([x, y, k], i) => (
          <use
            key={i}
            href={'#' + id + 'pine'}
            transform={'translate(' + x + ' ' + (y - 60 * k) + ') scale(' + k + ')'}
          />
        ))}
        <path d="M0 284q83 41 135 47 96 2 185-46v155H0z" />
      </g>
    </svg>
  )
}
