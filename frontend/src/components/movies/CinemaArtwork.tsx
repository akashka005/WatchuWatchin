import React, { useState } from 'react';
import type { Movie } from '../../types';

interface CinemaArtworkProps {
  movie: Movie;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
}

/**
 * Renders cinema still photography when available, and luminous
 * celestial/nocturne SVG art plates when no backdrop URL is present.
 */
export const CinemaArtwork: React.FC<CinemaArtworkProps> = ({
  movie,
  className = '',
  imgClassName = '',
  priority = false,
}) => {
  const [failed, setFailed] = useState(false);

  if (movie.backdropUrl && !failed) {
    return (
      <div className={`relative overflow-hidden bg-zinc-900 ${className}`}>
        <img
          src={movie.backdropUrl}
          alt={`${movie.title} (${movie.year}) film frame`}
          referrerPolicy="no-referrer"
          loading={priority ? 'eager' : 'lazy'}
          onError={() => setFailed(true)}
          className={`w-full h-full object-cover outline-1 -outline-offset-1 outline-white/10 ${imgClassName}`}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden select-none bg-[#0B0D1D] ${className}`}
      role="img"
      aria-label={`${movie.title} (${movie.year}) cinema still`}
    >
      <ArtPlate variant={movie.artworkVariant} />
    </div>
  );
};

const ArtPlate: React.FC<{ variant: Movie['artworkVariant'] }> = ({ variant }) => {
  switch (variant) {
    case 'orbit':
      return (
        <svg viewBox="0 0 640 360" className="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="eth-orb" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#090B1A" />
              <stop offset="50%" stopColor="#251F4B" />
              <stop offset="100%" stopColor="#143D4B" />
            </linearGradient>
            <radialGradient id="eth-orb-halo" cx="68%" cy="38%" r="48%">
              <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.82" />
              <stop offset="45%" stopColor="#5EEAD4" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#090B1A" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="640" height="360" fill="url(#eth-orb)" />
          <rect width="640" height="360" fill="url(#eth-orb-halo)" />
          <circle cx="440" cy="150" r="138" fill="none" stroke="rgba(224,215,255,0.28)" strokeWidth="1.2" />
          <circle cx="440" cy="150" r="96" fill="none" stroke="rgba(94,234,212,0.24)" strokeWidth="1" />
          <circle cx="150" cy="90" r="2" fill="#FFF" opacity="0.7" />
          <circle cx="235" cy="64" r="1.5" fill="#C4B5FD" opacity="0.8" />
          <circle cx="520" cy="70" r="2.2" fill="#5EEAD4" opacity="0.75" />
          <path d="M0 295 Q 240 245 480 285 T 640 270 L 640 360 L 0 360 Z" fill="#060711" opacity="0.92" />
        </svg>
      );
    case 'dish':
      return (
        <svg viewBox="0 0 640 360" className="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="eth-dish" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#121029" />
              <stop offset="52%" stopColor="#432854" />
              <stop offset="82%" stopColor="#9D6B84" />
              <stop offset="100%" stopColor="#0E0B1A" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#eth-dish)" />
          <circle cx="320" cy="185" r="120" fill="#F5D0A9" opacity="0.16" />
          <circle cx="320" cy="185" r="68" fill="#FDA4AF" opacity="0.22" />
          <path d="M0 272 Q 190 250 390 276 T 640 264 L 640 360 L 0 360 Z" fill="#090714" />
          <circle cx="120" cy="60" r="1.8" fill="#FFF" opacity="0.7" />
          <circle cx="500" cy="88" r="2" fill="#F5D0A9" opacity="0.8" />
        </svg>
      );
    case 'meridian':
      return (
        <svg viewBox="0 0 640 360" className="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="eth-mer" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0D1926" />
              <stop offset="55%" stopColor="#1B3A4B" />
              <stop offset="100%" stopColor="#080B16" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#eth-mer)" />
          <polygon points="90,360 320,40 550,360" fill="rgba(94,234,212,0.10)" />
          <rect x="200" y="64" width="240" height="220" fill="none" stroke="rgba(196,181,253,0.34)" strokeWidth="1.5" />
          <line x1="320" y1="64" x2="320" y2="284" stroke="rgba(94,234,212,0.28)" strokeWidth="1.2" />
        </svg>
      );
    case 'sapporo':
      return (
        <svg viewBox="0 0 640 360" className="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="eth-sap" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0B132B" />
              <stop offset="65%" stopColor="#1C2541" />
              <stop offset="100%" stopColor="#3A506B" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#eth-sap)" />
          <rect x="96" y="72" width="196" height="165" rx="16" fill="#F5D0A9" opacity="0.18" stroke="rgba(245,208,169,0.4)" strokeWidth="1.5" />
          <rect x="340" y="72" width="204" height="165" rx="16" fill="#C4B5FD" opacity="0.16" stroke="rgba(196,181,253,0.35)" strokeWidth="1.5" />
          <rect x="0" y="270" width="640" height="90" fill="#070A16" opacity="0.92" />
        </svg>
      );
    case 'velvet':
      return (
        <svg viewBox="0 0 640 360" className="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="eth-vel" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1A0E24" />
              <stop offset="55%" stopColor="#461E47" />
              <stop offset="100%" stopColor="#0D0916" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#eth-vel)" />
          <circle cx="240" cy="170" r="110" fill="none" stroke="rgba(253,164,175,0.35)" strokeWidth="1.6" />
          <circle cx="410" cy="175" r="88" fill="none" stroke="rgba(196,181,253,0.32)" strokeWidth="1.4" />
          <circle cx="320" cy="172" r="46" fill="rgba(245,208,169,0.16)" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 640 360" className="w-full h-full object-cover" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="eth-def" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0A0D1F" />
              <stop offset="50%" stopColor="#1F234B" />
              <stop offset="100%" stopColor="#112E3C" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" fill="url(#eth-def)" />
          <circle cx="480" cy="120" r="120" fill="#A78BFA" opacity="0.20" />
          <circle cx="170" cy="240" r="105" fill="#5EEAD4" opacity="0.16" />
          <path d="M0 260 L190 165 L350 230 L510 135 L640 225 L640 360 L0 360 Z" fill="#060812" opacity="0.88" />
        </svg>
      );
  }
};
