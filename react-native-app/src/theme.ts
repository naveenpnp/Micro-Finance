export const COLORS = {
  bgCanvas: '#070709',
  bgSurface: '#121216',
  bgElevated: '#1A1A20',
  bgInput: '#16161C',
  borderGold: 'rgba(212, 168, 58, 0.28)',
  borderGoldStrong: 'rgba(212, 168, 58, 0.55)',
  borderSubtle: 'rgba(243, 232, 208, 0.10)',

  gold: '#D4A83A',
  goldLight: '#F3D27A',
  goldDark: '#9A7118',
  cream: '#F3E8D0',
  muted: '#C8BFA8',
  subtle: '#8E8778',

  // Vibrant stat tiles matching the 16-screen mockup
  tilePurpleBg: '#4C2889',
  tilePurpleBorder: '#7C4DFF',
  tileGreenBg: '#115E3B',
  tileGreenBorder: '#22C55E',
  tileBlueBg: '#1D468A',
  tileBlueBorder: '#3B82F6',
  tileRedBg: '#7F1D2B',
  tileRedBorder: '#EF4444',

  // Status colors
  paid: '#22C55E',
  paidBg: 'rgba(34, 197, 94, 0.16)',
  partial: '#F59E0B',
  partialBg: 'rgba(245, 158, 11, 0.18)',
  missed: '#EF4444',
  missedBg: 'rgba(239, 68, 68, 0.18)',
  pending: '#94A3B8',
  pendingBg: 'rgba(148, 163, 184, 0.16)',
} as const;

export const AVATAR_COLORS = [
  '#8C5A2B',
  '#5A3E7A',
  '#2D6A4F',
  '#8A2C3B',
  '#2C557E',
  '#7A6024',
];

export function getInitials(name: string): string {
  const clean = name.replace(/\[Demo\]/gi, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function getAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}
