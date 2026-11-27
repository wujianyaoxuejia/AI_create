import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export function OrbitIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <circle cx="12" cy="12" r="2.3" />
      <ellipse cx="12" cy="12" rx="9" ry="4.2" transform="rotate(-28 12 12)" />
      <path d="M18.9 6.7c.7.8 1.1 1.8 1.1 2.9" />
      <circle cx="19.6" cy="5.3" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function ExplodeIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M9 4H5v4M15 4h4v4M9 20H5v-4M15 20h4v-4" />
      <path d="M5.8 5.8l3.1 3.1M18.2 5.8l-3.1 3.1M5.8 18.2l3.1-3.1M18.2 18.2l-3.1-3.1" />
      <rect x="9.4" y="9.4" width="5.2" height="5.2" rx="0.7" />
    </svg>
  )
}

export function IgniteIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M13.1 2.8c.5 3.4-1.7 4.7-2.7 6.4-1.2 2-.4 3.5.9 3.9-.1-1.7.9-3 2.4-3.7 2.2 1.6 3.4 3.6 3.1 6.1-.4 3.4-3 5.7-6.3 5.7-3.5 0-6.1-2.4-6.1-5.8 0-3.1 1.9-5.5 4.6-8 1.5-1.4 2.8-2.7 4.1-4.6Z" />
      <path d="M12 21c-1.7 0-3-1.2-3-2.9 0-1.4.9-2.5 2.1-3.5" />
    </svg>
  )
}

export function ResetIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M4.2 9.2A8.1 8.1 0 1 1 4 14.3" />
      <path d="M4.5 4v5.3H10" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M5 5l14 14M19 5L5 19" />
    </svg>
  )
}

export function LayersIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M12 3l8.5 4.7L12 12.4 3.5 7.7 12 3Z" />
      <path d="M4.2 12.1L12 16.4l7.8-4.3M4.2 16.4L12 20.7l7.8-4.3" />
    </svg>
  )
}

export function TagIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M20.4 13.2l-7.2 7.2a1.7 1.7 0 0 1-2.4 0L3.4 13V3.4H13l7.4 7.4a1.7 1.7 0 0 1 0 2.4Z" />
      <circle cx="7.7" cy="7.7" r="1.2" />
    </svg>
  )
}

export function SunIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  )
}

export function GridIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M3.5 8.5L12 3l8.5 5.5L12 14 3.5 8.5Z" />
      <path d="M3.5 12.5L12 18l8.5-5.5M3.5 16.5L12 22l8.5-5.5" />
    </svg>
  )
}

export function StarIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M12 3l1.5 5.1L18.8 9.5l-5.3 1.7L12 16.4l-1.5-5.2-5.3-1.7 5.3-1.4L12 3Z" />
      <path d="M18.5 15.5l.6 2 2 .6-2 .6-.6 2.1-.6-2.1-2-.6 2-.6.6-2Z" />
    </svg>
  )
}

export function FullscreenIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />
      <path d="M4 4l4.2 4.2M20 4l-4.2 4.2M4 20l4.2-4.2M20 20l-4.2-4.2" />
    </svg>
  )
}

export function FocusIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />
      <circle cx="12" cy="12" r="3.2" />
      <circle cx="12" cy="12" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function ArrowIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M4 12h15M14 6l6 6-6 6" />
    </svg>
  )
}

export function ChevronIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M9 5l7 7-7 7" />
    </svg>
  )
}

export function SignalIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M4 18v-3M9.3 18V9.7M14.7 18V6.5M20 18V3.5" />
    </svg>
  )
}

export function MouseIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <rect x="6.5" y="2.5" width="11" height="19" rx="5.5" />
      <path d="M12 2.5v7M9.8 6.3c.6-.6 3.8-.6 4.4 0" />
    </svg>
  )
}

export function MusicIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...base} {...props}>
      <path d="M9.2 17.2V6.4l9.3-2.1v9.2" />
      <ellipse cx="6.7" cy="18.1" rx="2.5" ry="2.1" />
      <ellipse cx="16" cy="16.1" rx="2.5" ry="2.1" />
      <path d="M9.2 9.4l9.3-2.1" opacity="0.55" />
    </svg>
  )
}
