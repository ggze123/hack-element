import { useId } from "react";

/**
 * ทันไฟ brand mark: the Thai letter ท whose head is a flame and whose
 * right arch turns into smoke that fades out as it drifts down.
 * Keep the shapes in sync with src/app/icon.svg.
 */
export function BrandMark({ className }: { className?: string }) {
  const smokeId = `brand-smoke-${useId().replace(/:/g, "")}`;

  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={smokeId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B4BCC6" />
          <stop offset=".55" stopColor="#8B949F" stopOpacity=".85" />
          <stop offset="1" stopColor="#8B949F" stopOpacity=".15" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#1C2026" />
      <path
        d="M35.5 22C38.5 16.5 46 17 46 25c0 5-2 8-.5 12.5S47.5 43.5 46 47"
        fill="none"
        stroke={`url(#${smokeId})`}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="50.5" cy="40" r="1.8" fill="#8B949F" fillOpacity=".45" />
      <circle cx="52.5" cy="33.5" r="1.3" fill="#8B949F" fillOpacity=".3" />
      <path
        d="M21 26v21l14.5-25"
        fill="none"
        stroke="#F3EEE9"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M21 8.5c4.5 5 6.5 8.5 6.5 12a6.5 6.5 0 0 1-13 0c0-4 3-7.5 6.5-12Z"
        fill="#F08A5D"
      />
      <circle cx="21" cy="21" r="2.2" fill="#1C2026" />
    </svg>
  );
}
