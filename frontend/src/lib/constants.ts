import type { UserSettings } from '../types';

export const ARCHITECTURAL_BG_URL =
  '/src/assets/images/bg_architectural_room_1798537777769.jpg';

export const DEFAULT_SETTINGS: UserSettings = {
  region: 'US',
  preferredLanguages: ['en'],
  preferredProviders: [],
  notifications: {
    matchAlerts: true,
    roomInvites: true,
    roundStarted: true,
  },
  privacy: {
    hidePrivateVotes: true,
    allowFriendCompatibility: true,
  },
  reducedMotion: false,
  reducedTransparency: false,
  soundEffects: false,
};

export const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  fr: 'French',
  ja: 'Japanese',
  ko: 'Korean',
  hi: 'Hindi',
  es: 'Spanish',
  de: 'German',
  it: 'Italian',
  sv: 'Swedish',
  no: 'Norwegian',
};

export const LANGUAGE_CODES: Record<string, string> = Object.fromEntries(
  Object.entries(LANGUAGE_LABELS).map(([code, label]) => [label.toLowerCase(), code])
);

export const AVATAR_TONES = [
  '#636866',
  '#7a756c',
  '#6e767d',
  '#6f6b73',
  '#62736d',
  '#797067',
];

export function pickAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'WW';
  return (
    clean
      .split(/\s+/)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
      .slice(0, 2) || 'WW'
  );
}
