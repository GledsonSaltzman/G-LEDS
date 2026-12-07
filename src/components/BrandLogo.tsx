import { useState } from 'react';
import gledsLogoUrl from '../assets/images/gleds_brand_logo_1796658811832.jpg';

export const GLEDS_LOGO_PATH = gledsLogoUrl;

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-9 h-9 rounded-lg',
  md: 'w-12 h-12 rounded-xl',
  lg: 'w-20 h-20 rounded-xl',
};

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} ${className} bg-[#0D2137] border border-amber-400/35 flex items-center justify-center shrink-0 select-none`}
        aria-label="Logo G-leds"
      >
        <svg viewBox="0 0 48 48" className="w-3/4 h-3/4" fill="none" aria-hidden="true">
          <circle cx="24" cy="24" r="16" stroke="#F5A623" strokeWidth="3.2" strokeDasharray="84 18" />
          <path d="M24 24H37" stroke="#F5A623" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M18 30L33 11" stroke="#FCD34D" strokeWidth="3" strokeLinecap="round" />
          <circle cx="34" cy="10" r="2.5" fill="#F5A623" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${SIZE_CLASSES[size]} ${className} overflow-hidden bg-[#0D2137] border border-white/15 shrink-0`}
    >
      <img
        src={GLEDS_LOGO_PATH}
        alt="Logo G-leds"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}
