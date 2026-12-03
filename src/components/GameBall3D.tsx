import React from 'react';

interface GameBall3DProps {
  value: number | string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isK3?: boolean;
  jackpotGlow?: boolean;
  activeRing?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<GameBall3DProps['size']>, string> = {
  xs: 'w-6 h-6 text-[11px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-9 h-9 text-sm',
  lg: 'w-12 h-12 text-lg',
  xl: 'w-14 h-14 text-2xl',
};

/**
 * Official WinGo / K3 3D Color-Matched Sphere with Neo-Brutalist Ink Border:
 * - 0 -> Red + Violet dual split
 * - 5 -> Green + Violet dual split
 * - 1, 3, 7, 9 -> Emerald Mint Green
 * - 2, 4, 6, 8 -> Coral Red
 * - K3 sums >= 11 -> Coral Red | <= 10 -> Emerald Mint Green
 */
export function getWinGoBallColorClass(numVal: number, isK3: boolean = false): string {
  if (isK3) {
    return numVal >= 11 ? 'ball-3d-red' : 'ball-3d-green';
  }
  const digit = ((Math.round(numVal) % 10) + 10) % 10;
  if (digit === 0) return 'ball-3d-red-violet';
  if (digit === 5) return 'ball-3d-green-violet';
  if (digit === 1 || digit === 3 || digit === 7 || digit === 9) return 'ball-3d-green';
  return 'ball-3d-red';
}

export const GameBall3D: React.FC<GameBall3DProps> = ({
  value,
  size = 'md',
  isK3 = false,
  jackpotGlow = false,
  activeRing = false,
  className = '',
}) => {
  const numericVal = Number(value);
  const safeNum = Number.isFinite(numericVal) ? numericVal : 0;
  const colorClass = getWinGoBallColorClass(safeNum, isK3);
  const sizeClass = SIZE_CLASSES[size];

  return (
    <span
      className={`relative inline-flex items-center justify-center rounded-full font-mono font-black text-white tabular-nums select-none shrink-0 ball-3d-base ${colorClass} ${sizeClass} ${
        jackpotGlow
          ? 'ring-2 ring-[#F8CE3B] shadow-[0_0_0_2px_#111318,0_3px_0_#111318]'
          : activeRing
          ? 'ring-2 ring-[#38BDF8]'
          : ''
      } ${className}`}
    >
      <span className="ball-3d-specular pointer-events-none" />
      <span className="relative z-10 drop-shadow-[0_1px_1.5px_rgba(17,19,24,0.85)]">
        {value}
      </span>
    </span>
  );
};
