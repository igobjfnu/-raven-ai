import { useId } from 'react';

interface RavenLogoProps {
  size?: number;
  className?: string;
  animated?: boolean;
}

export function RavenLogo({ size = 32, className = '', animated = false }: RavenLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `ravenLogoBg-${uid}`;
  const ribbonId = `ravenRibbonGrad-${uid}`;
  const highlightId = `ravenRibbonHighlight-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${animated ? 'raven-logo-thinking' : ''} ${className}`.trim()}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#090D1A" />
          <stop offset="100%" stopColor="#04060C" />
        </linearGradient>
        <linearGradient id={ribbonId} x1="14" y1="14" x2="52" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--color-violet-400, #A855F7)' }} />
          <stop offset="52%" style={{ stopColor: 'var(--color-violet-600, #7C3AED)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--raven-accent-secondary, #3B82F6)' }} />
        </linearGradient>
        <linearGradient id={highlightId} x1="20" y1="12" x2="45" y2="35" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--color-violet-300, #C084FC)', stopOpacity: 0.92 }} />
          <stop offset="100%" style={{ stopColor: 'var(--color-violet-500, #8B5CF6)', stopOpacity: 0.45 }} />
        </linearGradient>
      </defs>

      {/* Rounded App Icon Container */}
      <rect
        width="64"
        height="64"
        rx="14"
        fill={`url(#${bgId})`}
        stroke="#273258"
        strokeWidth="1.2"
      />

      {/* Flowing Ribbon R Monogram */}
      <path
        d="M20 18C20 16.8954 20.8954 16 22 16H42C48.0751 16 53 20.9249 53 27C53 33.0751 48.0751 38 42 38H33L46 48C46.75 48.6 46.85 49.7 46.2 50.45C45.55 51.2 44.45 51.3 43.7 50.65L29.5 39.5H22C20.8954 39.5 20 38.6046 20 37.5V18Z"
        fill={`url(#${ribbonId})`}
      />

      {/* Top Loop Curve Highlight */}
      <path
        d="M23 20C23 18.8954 23.8954 18 25 18H41C45.9706 18 50 22.0294 50 27C50 31.9706 45.9706 36 41 36H25C23.8954 36 23 35.1046 23 34V20Z"
        fill={`url(#${highlightId})`}
      />

      {/* Inner negative space / eye of R */}
      <path
        d="M26 24C26 23.4477 26.4477 23 27 23H39C41.7614 23 44 25.2386 44 28C44 30.7614 41.7614 33 39 33H27C26.4477 33 26 32.5523 26 32V24Z"
        fill="#070B16"
      />
    </svg>
  );
}
