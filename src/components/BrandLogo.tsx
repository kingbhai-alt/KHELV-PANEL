import React, { useState, useEffect } from 'react';
import { PANDA_LOGO_URL } from '../assets/pandaMascot';

interface BrandLogoProps {
  src?: string;
  alt?: string;
  className?: string;
}

/**
 * Resilient KHELV GAME PENEL brand crest styled to harmonize with the
 * Neo-Brutalist Cream & Ink Black theme with inline SVG fallback.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  src = PANDA_LOGO_URL,
  alt = 'KHELV GAME PENEL',
  className = 'w-11 h-11 rounded-xl',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  if (imgFailed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${className} flex items-center justify-center bg-[#111318] border-2 border-[#111318] shadow-[2px_2px_0px_#111318] overflow-hidden shrink-0`}
      >
        <svg viewBox="0 0 64 64" className="w-[82%] h-[82%]" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="32" cy="32" r="28" stroke="#F8CE3B" strokeWidth="3" />
          <path
            d="M16 26L22 17L32 23L42 17L48 26L44 33H20L16 26Z"
            fill="#F8CE3B"
            stroke="#111318"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <text
            x="32"
            y="45"
            textAnchor="middle"
            fill="#FAF8F2"
            fontSize="8.5"
            fontWeight="900"
            fontFamily="monospace"
            letterSpacing="0.8"
          >
            KHELV
          </text>
          <text
            x="32"
            y="53"
            textAnchor="middle"
            fill="#F8CE3B"
            fontSize="6.2"
            fontWeight="800"
            fontFamily="monospace"
            letterSpacing="0.5"
          >
            PENEL
          </text>
        </svg>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${className} object-cover shrink-0 bg-[#111318]`}
    />
  );
};
