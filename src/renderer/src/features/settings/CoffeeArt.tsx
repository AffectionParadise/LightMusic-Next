// A short, silent toast. The illustration moves independently of the scan target.
export function CoffeeArt({ celebrating }: { celebrating: boolean }) {
  return (
    <svg
      className="coffee-art"
      data-cheers={celebrating}
      viewBox="0 0 320 226"
      fill="none"
      stroke="#282039"
      strokeWidth="3.5"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <ellipse cx="161" cy="198" rx="110" ry="18" fill="#27193e" opacity=".17" stroke="none" />
      <g transform="rotate(-5 162 185)">
        <ellipse cx="162" cy="185" rx="106" ry="23" fill="#191829" />
        <ellipse cx="162" cy="180" rx="106" ry="23" fill="#39314c" />
        <ellipse cx="162" cy="180" rx="91" ry="17.5" stroke="#716684" strokeWidth="1.5" />
        <path d="m79 191 19-4 9 3-11 5m127-28-14 5 15 3 19-4" fill="#968da8" stroke="none" />
        <ellipse cx="162" cy="179" rx="60" ry="13" fill="#ff9a65" />
      </g>
      <g className="coffee-cup">
        <g transform="rotate(6 159 132)">
          <path d="M213 108c44-15 52 34-1 42" strokeWidth="18" />
          <path d="M213 108c44-15 52 34-1 42" stroke="#ffcb8e" strokeWidth="11" />
          <path d="M99 103C89 2 227 1 217 104" strokeWidth="18" />
          <path d="M99 103C89 2 227 1 217 104" stroke="#b6a2ff" strokeWidth="10" />
          <path d="M106 65q11-25 42-30" stroke="white" strokeWidth="3" />
          <path d="M94 98c3 61 23 79 66 79s62-18 66-79Z" fill="#fff4d8" />
          <path d="M112 150c33 25 94 15 101-42l11-8c-4 52-19 75-64 75-25 0-39-9-48-25" fill="#ffcc8f" stroke="none" />
          <ellipse cx="160" cy="97" rx="66" ry="17" fill="#fff9ea" />
          <ellipse cx="160" cy="98" rx="55" ry="10.5" fill="#7f432f" strokeWidth="2.5" />
          <path d="M114 97q16-7 55-6m18 1 9 1" stroke="#dfa06d" strokeWidth="3" />
          <path d="M133 100q13 5 28 3" stroke="#fff3cd" strokeWidth="2" />
          <g fill="#9e86f2">
            <rect x="82" y="95" width="26" height="52" rx="13" transform="rotate(-9 95 121)" />
            <rect x="211" y="95" width="26" height="52" rx="13" transform="rotate(9 224 121)" />
          </g>
          <g fill="#4c3d71" strokeWidth="3">
            <rect x="96" y="92" width="15" height="57" rx="7.5" transform="rotate(-9 104 120)" />
            <rect x="208" y="92" width="15" height="57" rx="7.5" transform="rotate(9 215 120)" />
          </g>
          <path d="M88 115v-6m141-3 1 7" stroke="#f1eaff" strokeWidth="3" />
          <g stroke="none">
            <ellipse cx="132" cy="143" rx="8" ry="4" fill="#ff9584" />
            <ellipse cx="186" cy="143" rx="8" ry="4" fill="#ff9584" />
          </g>
          <path d="M132 134q5-10 10 0m33 0q5-10 10 0" />
          <path d="M151 139q8 3 16 0c-1 14-15 14-16 0Z" fill="#fd796f" strokeWidth="2.8" />
          <path d="M115 119q1 10 5 14" stroke="#fff" strokeWidth="5" />
        </g>
        <g className="coffee-steam" stroke="#ffae72" strokeWidth="4">
          <path d="M140 88c-14-11 7-14-1-26m39 24c9-8-4-11 1-19" />
          <path d="M159 75c-26-14-8-29 0-19 10-11 25 6 0 19Z" stroke="#282039" fill="#ff756f" strokeWidth="2.7" />
        </g>
      </g>
      <g className="coffee-notes" strokeWidth="3">
        <path d="M41 103V77l22-7v24m-22-9 22-7" />
        <path d="M41 103V77l22-7v24m-22-9 22-7" stroke="#72e1c9" strokeWidth="4.5" />
        <g fill="#72e1c9" stroke="none">
          <ellipse cx="35" cy="104" rx="8.5" ry="6" transform="rotate(-21 35 104)" />
          <ellipse cx="57" cy="96" rx="8.5" ry="6" transform="rotate(-21 57 96)" />
        </g>
        <path d="M266 86l-8-25q14 1 16 9" stroke="#ff8f91" strokeWidth="5" />
        <ellipse cx="260" cy="89" rx="9" ry="6" fill="#ff8f91" stroke="none" transform="rotate(-26 260 89)" />
        <g fill="#ffd568" strokeWidth="2">
          <path d="M83 17q1 15 15 16-14 2-15 17-2-15-16-17 14-1 16-16ZM272 130q1 14 14 15-13 2-14 16-2-14-15-16 13-1 15-15Z" />
        </g>
        <path d="M45 145h12m-6-6v12m188-120h10m-5-5v10" stroke="#ffac76" strokeWidth="4" />
        <path d="m68 119-9 6m193-19 10 6M218 17l5-7" stroke="#baabff" strokeWidth="4" />
      </g>
    </svg>
  )
}
