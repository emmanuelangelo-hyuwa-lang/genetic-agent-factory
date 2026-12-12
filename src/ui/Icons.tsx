import type { CSSProperties } from 'react'
const shapes: Record<string, string> = {
  play: 'M8 5l11 7-11 7z',
  stop: 'M6 6h12v12H6z',
  edit: 'm4 16-1 5 5-1L20 8l-4-4z M13 7l4 4',
  tree: 'M5 12h6m0 0 5-6h4m-9 6 5 6h4',
  chain: 'M4 12h16 M7 9v6m5-6v6m5-6v6',
  wave: 'M2 13h4l3-8 4 15 3-10 2 3h4',
  flag: 'M5 21V4m0 1c5-4 8 4 14 0v9c-6 4-9-4-14 0',
  mountain: 'm2 19 7-12 4 7 3-5 6 10z',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  time: 'M12 3a9 9 0 1 0 0.1 0M12 6v6l4 2',
  back: 'm14 5-7 7 7 7',
  repeat: 'M5 8a8 8 0 1 1-1 6 M4 3v6h6',
  close: 'm6 6 12 12M6 18 18 6',
  pause: 'M8 5v14M16 5v14',
  code: 'm8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 16',
}
export function Icon({
  name,
  size = 16,
  style,
}: {
  name: string
  size?: number
  style?: CSSProperties
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d={shapes[name]} />
    </svg>
  )
}
export function Brand() {
  return (
    <span className="brand">
      <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32">
        <rect width="32" height="32" rx="8" fill="#b6ef69" />
        <path
          d="M6 23 15 7h4l-9 16zm9 0 6-11 5 11h-4l-1.3-3.4-2 3.4z"
          fill="#15200c"
        />
      </svg>
      Genetic Agent Factory
    </span>
  )
}
