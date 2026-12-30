export type ConsensusMode = 'unanimous' | 'majority' | 'custom';

export type VoteDecision = 'like' | 'pass';

export type RoomStatus = 'lobby' | 'voting' | 'finalized' | 'closed';

export type ConnectionState = 'connected' | 'reconnecting' | 'offline' | 'recovered' | 'demo';

export interface StreamingProvider {
  id: string;
  name: string;
  type: 'subscription' | 'rent' | 'buy';
  region: string;
  url: string;
  updatedAt: string;
}

export interface CastMember {
  name: string;
  role: string;
  department: 'Director' | 'Cast' | 'Writer' | 'Cinematography';
}

export interface Movie {
  id: string;
  title: string;
  originalTitle?: string;
  tagline: string;
  synopsis: string;
  genres: string[];
  year: number;
  runtimeMinutes: number;
  language: string;
  rating: number;
  backdropUrl?: string;
  artworkVariant: 'photo' | 'orbit' | 'dish' | 'meridian' | 'sapporo' | 'thaw' | 'salt' | 'velvet';
  artworkTone: string;
  director: string;
  cast: CastMember[];
  trailerDuration: string;
  trailerSummary: string;
  providers: StreamingProvider[];
  collections: Array<
    'featured' | 'for_you' | 'trending' | 'hidden_gems' | 'for_the_gang' | 'recent' | 'taste' | 'quick'
  >;
  moodKeywords: string[];
  similarIds: string[];
  recommendationBasis: string;
}

export interface Participant {
  id: string;
  name: string;
  initials: string;
  avatarTone: string;
  isHost: boolean;
  isGuest?: boolean;
  isOnline: boolean;
  isReady: boolean;
  votesCast: number;
}

export interface RoomPreferences {
  genres: string[];
  languages: string[];
  maxRuntimeMinutes: number;
  yearMin: number;
  yearMax: number;
  region: string;
  providers: string[];
  excludedMovieIds: string[];
}

export interface ConsensusRule {
  mode: ConsensusMode;
  customThreshold?: number; // minimum likes needed when mode === 'custom'
}

export interface VoteRecord {
  idempotencyKey: string;
  roundId: string;
  movieId: string;
  userId: string;
  decision: VoteDecision;
  createdAt: string;
}

export interface RoomMatch {
  movieId: string;
  roundId: string;
  agreementCount: number;
  eligibleCount: number;
  matchedAt: string;
  status: 'eligible' | 'selected' | 'revoked';
}

export interface Room {
  id: string;
  code: string;
  inviteToken: string;
  inviteExpiresAt: string;
  name: string;
  description?: string;
  status: RoomStatus;
  roundId: string;
  isPrivate: boolean;
  allowGuests: boolean;
  preferencesLocked: boolean;
  preferences: RoomPreferences;
  consensus: ConsensusRule;
  participants: Participant[];
  candidateMovieIds: string[];
  votes: VoteRecord[];
  matches: RoomMatch[];
  selectedMovieId: string | null;
  createdAt: string;
}

export interface WatchlistItem {
  movieId: string;
  addedAt: string;
  watched: boolean;
}

export interface DiaryEntry {
  id: string;
  movieId: string;
  watchedAt: string; // YYYY-MM-DD
  rating: number; // 1..5
  note?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  initials: string;
  avatarTone: string;
  isGuest: boolean;
  region: string;
  preferredLanguages: string[];
  preferredProviders: string[];
}

export interface UserSettings {
  region: string;
  preferredLanguages: string[];
  preferredProviders: string[];
  notifications: {
    matchAlerts: boolean;
    roomInvites: boolean;
    roundStarted: boolean;
  };
  privacy: {
    hidePrivateVotes: boolean;
    allowFriendCompatibility: boolean;
  };
  reducedMotion: boolean;
  reducedTransparency: boolean;
  soundEffects: boolean;
}

export interface SearchQueryFilters {
  genre?: string;
  maxRuntime?: number;
  language?: string;
}

export interface SearchResultItem {
  movie: Movie;
  score: number;
  explanation: string;
}

export interface TasteAnalytics {
  hasEnoughData: boolean;
  totalInteractions: number;
  minimumRequired: number;
  filmsWatched: number;
  savedCount: number;
  averageRating: number | null;
  diversityScore: number; // 0..100 computed from unique genres over total
  favoriteGenres: Array<{ name: string; count: number; share: number }>;
  preferredLanguages: Array<{ name: string; count: number }>;
  eraBreakdown: Array<{ era: string; count: number }>;
  runtimeBuckets: Array<{ bucket: string; count: number }>;
  ratingDistribution: Array<{ rating: string; count: number }>;
}

export type WsEventType =
  | 'room.member_joined'
  | 'room.member_left'
  | 'room.settings_changed'
  | 'round.started'
  | 'vote.progress'
  | 'match.created'
  | 'match.revoked'
  | 'round.finalized'
  | 'round.cancelled'
  | 'room.closed'
  | 'presence.changed';

export interface WsEventEnvelope {
  seq: number;
  type: WsEventType;
  roomId: string;
  timestamp: string;
  payload: Record<string, unknown>;
}
