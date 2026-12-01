import React from 'react';

interface BrandEmblemProps {
  size?: 'sm' | 'md' | 'lg';
}

export const BrandEmblem: React.FC<BrandEmblemProps> = ({ size = 'md' }) => {
  const dim =
    size === 'lg'
      ? 'h-24 w-24'
      : size === 'sm'
      ? 'h-10 w-10'
      : 'h-16 w-16';

  return (
    <svg
      viewBox="0 0 128 128"
      className={`${dim} shrink-0 drop-shadow-[0_6px_18px_rgba(212,168,58,0.28)]`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="mfGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F8E295" />
          <stop offset="48%" stopColor="#D4A83A" />
          <stop offset="100%" stopColor="#9A7118" />
        </linearGradient>
        <linearGradient id="mfGoldCoin" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F6DC84" />
          <stop offset="100%" stopColor="#8F6614" />
        </linearGradient>
      </defs>
      {/* Bag crown & tie */}
      <path d="M51 22 C55 16 73 16 77 22 L72 34 L56 34 Z" fill="url(#mfGold)" />
      <rect x="52" y="33" width="24" height="6" rx="3" fill="#0A0A0D" stroke="url(#mfGold)" strokeWidth="2.2" />
      {/* Money bag body */}
      <path
        d="M55 40 C36 47 26 67 29 88 C31 103 44 111 64 111 C84 111 97 103 99 88 C102 67 92 47 73 40 Z"
        fill="url(#mfGold)"
      />
      {/* Rupee symbol */}
      <path
        d="M53 59 H76 M53 68 H76 M60 59 C68 59 71 63 71 67 C71 73 66 76 58 76 H54 L71 94"
        fill="none"
        stroke="#12100B"
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Stacked gold coins */}
      <ellipse cx="33" cy="107" rx="14" ry="4.5" fill="url(#mfGoldCoin)" stroke="#070709" strokeWidth="1.5" />
      <ellipse cx="33" cy="101" rx="14" ry="4.5" fill="url(#mfGold)" stroke="#070709" strokeWidth="1.5" />
      <ellipse cx="33" cy="95" rx="14" ry="4.5" fill="#F8E295" stroke="#070709" strokeWidth="1.5" />
    </svg>
  );
};
