import {
  getInitials,
  LANGUAGE_LABELS,
  pickAvatarTone,
} from '../constants';
import type {
  CastMember,
  ConsensusMode,
  Movie,
  Participant,
  Room,
  RoomMatch,
  RoomStatus,
  StreamingProvider,
} from '../../types';

// --- Backend DTOs ---

export interface BackendGenre {
  id: string;
  provider_id: number;
  name: string;
}

export interface BackendMovieSummary {
  id: string;
  tmdb_id: number;
  title: string;
  original_title: string;
  overview: string;
  release_date: string | null;
  runtime: number | null;
  language: string;
  adult: boolean;
  vote_average: number;
  vote_count: number;
  popularity: number;
  poster_path: string | null;
  backdrop_path: string | null;
  genres: string[];
}

export interface BackendMovieDetail extends BackendMovieSummary {
  keywords: string[];
  cast_crew: {
    directors?: string[];
    cast?: string[];
  };
  metadata_updated_at: string;
}

export interface BackendWatchProviderOffer {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  offer_type: 'flatrate' | 'rent' | 'buy' | 'free' | 'ads';
  source_link: string | null;
  attribution: string;
}

export interface BackendWatchProvidersResponse {
  movie_id: string;
  region: string;
  status: 'available' | 'unknown' | 'stale';
  stale: boolean;
  fetched_at: string | null;
  attribution: string;
  disclaimer: string;
  offers: BackendWatchProviderOffer[];
}

export interface BackendRoomMember {
  principal_id: string;
  role: 'host' | 'member' | 'guest';
  display_name: string;
  joined_at: string;
  online: boolean;
}

export interface BackendRoundSummary {
  id: string;
  room_id: string;
  number: number;
  status: 'CREATED' | 'VOTING' | 'MATCHED' | 'FINALIZED' | 'CANCELLED';
  consensus_rule: ConsensusMode;
  threshold: number;
  eligible_count: number;
  candidate_count: number;
  match_count: number;
  version: number;
  selected_movie_id: string | null;
  created_at: string;
}

export interface BackendRoomSnapshot {
  id: string;
  name: string;
  host_id: string;
  status: 'LOBBY' | 'ACTIVE' | 'CLOSED' | 'EXPIRED';
  region: string;
  settings: {
    languages?: string[];
    include_genre_ids?: number[];
    exclude_genre_ids?: number[];
    min_runtime?: number | null;
    max_runtime?: number | null;
    min_year?: number | null;
    max_year?: number | null;
    required_provider_ids?: number[];
    exclude_movie_ids?: string[];
    consensus_rule?: ConsensusMode;
    custom_proportion?: number | null;
    deck_size?: number;
  };
  version: number;
  last_sequence: number;
  expires_at: string;
  members: BackendRoomMember[];
  active_round: BackendRoundSummary | null;
}

export interface BackendMatch {
  id: string;
  round_id: string;
  movie_id: string;
  title: string;
  vote_count: number;
  created_at: string;
}

export interface BackendLibraryItem {
  movie_id: string;
  title: string;
  status: 'watchlist' | 'watched' | 'dropped';
  rating: number | null;
  notes: string | null;
  watched_at: string | null;
  updated_at: string;
}

const ARTWORK_VARIANTS: Movie['artworkVariant'][] = [
  'orbit',
  'dish',
  'meridian',
  'sapporo',
  'thaw',
  'salt',
  'velvet',
];

const ARTWORK_TONES = [
  '#303e47',
  '#4e4659',
  '#464e4b',
  '#2d3d48',
  '#4c5b64',
  '#746e64',
  '#3d2d32',
];

function resolveBackdropUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('/src/')) {
    return path;
  }
  return `https://image.tmdb.org/t/p/w780${path}`;
}

export function mapBackendMovie(
  raw: BackendMovieSummary | BackendMovieDetail,
  existing?: Movie,
  reasons?: string[]
): Movie {
  const year = raw.release_date ? Number(raw.release_date.slice(0, 4)) : 2020;
  const runtime = raw.runtime ?? 110;
  const detail = 'cast_crew' in raw ? raw : undefined;
  const directors = detail?.cast_crew?.directors ?? [];
  const castNames = detail?.cast_crew?.cast ?? [];

  const cast: CastMember[] = [
    ...directors.map((name) => ({
      name,
      role: 'Director',
      department: 'Director' as const,
    })),
    ...castNames.map((name) => ({
      name,
      role: 'Starring',
      department: 'Cast' as const,
    })),
  ];

  const backdropUrl = resolveBackdropUrl(raw.backdrop_path || raw.poster_path);
  const hashIdx = Math.abs(raw.tmdb_id) % ARTWORK_VARIANTS.length;

  const collections: Movie['collections'] = [];
  if (raw.popularity >= 110) collections.push('trending', 'featured');
  if (raw.vote_average >= 7.8) collections.push('for_you', 'for_the_gang');
  if (raw.popularity < 105 && raw.vote_average >= 7.6) collections.push('hidden_gems');
  if (runtime <= 115) collections.push('quick');
  if (collections.length === 0) collections.push('for_the_gang');

  return {
    id: raw.id,
    title: raw.title,
    originalTitle: raw.original_title,
    tagline: raw.overview.slice(0, 90),
    synopsis: raw.overview || 'No synopsis available.',
    genres: raw.genres || [],
    year: Number.isFinite(year) ? year : 2020,
    runtimeMinutes: runtime,
    language: LANGUAGE_LABELS[raw.language.toLowerCase()] || raw.language.toUpperCase(),
    rating: Number(raw.vote_average || 0),
    backdropUrl,
    artworkVariant: backdropUrl ? 'photo' : ARTWORK_VARIANTS[hashIdx],
    artworkTone: ARTWORK_TONES[hashIdx],
    director: directors[0] || existing?.director || 'Catalog Director',
    cast: cast.length > 0 ? cast : existing?.cast || [],
    trailerDuration: '2:15',
    trailerSummary: raw.overview || 'Official catalog overview.',
    providers: existing?.providers || [],
    collections,
    moodKeywords: detail?.keywords ?? existing?.moodKeywords ?? [],
    similarIds: existing?.similarIds || [],
    recommendationBasis:
      reasons && reasons.length > 0
        ? reasons.join(' · ')
        : existing?.recommendationBasis ||
          `Rated ${raw.vote_average.toFixed(1)}/10 across ${raw.vote_count.toLocaleString()} votes.`,
  };
}

export function mapBackendProviders(res: BackendWatchProvidersResponse): StreamingProvider[] {
  const updatedAt = res.fetched_at
    ? new Date(res.fetched_at).toLocaleDateString()
    : 'Recently';
  return res.offers.map((o) => ({
    id: `${res.region}-${o.provider_id}-${o.offer_type}`,
    name: o.provider_name,
    type: o.offer_type === 'flatrate' || o.offer_type === 'free' || o.offer_type === 'ads'
      ? 'subscription'
      : o.offer_type,
    region: res.region,
    url: o.source_link || 'https://www.themoviedb.org/',
    updatedAt: res.stale ? `${updatedAt} (Stale)` : updatedAt,
  }));
}

export function mapBackendRoomStatus(snap: BackendRoomSnapshot): RoomStatus {
  if (snap.status === 'CLOSED' || snap.status === 'EXPIRED') return 'closed';
  if (snap.active_round) {
    if (snap.active_round.status === 'FINALIZED') return 'finalized';
    if (snap.active_round.status === 'VOTING' || snap.active_round.status === 'MATCHED') {
      return 'voting';
    }
  }
  return 'lobby';
}

export function mapBackendRoom(
  snap: BackendRoomSnapshot,
  genresList: BackendGenre[],
  existing?: Room,
  matches?: BackendMatch[]
): Room {
  const genreByProviderId = new Map(genresList.map((g) => [g.provider_id, g.name]));
  const cfg = snap.settings || {};

  const participants: Participant[] = snap.members.map((m) => ({
    id: m.principal_id,
    name: m.display_name,
    initials: getInitials(m.display_name),
    avatarTone: pickAvatarTone(m.principal_id),
    isHost: m.role === 'host' || m.principal_id === snap.host_id,
    isGuest: m.role === 'guest',
    isOnline: m.online,
    isReady: true,
    votesCast: 0,
  }));

  const mappedMatches: RoomMatch[] = matches
    ? matches.map((m) => ({
        movieId: m.movie_id,
        roundId: m.round_id,
        agreementCount: m.vote_count,
        eligibleCount: snap.active_round?.eligible_count ?? participants.length,
        matchedAt: m.created_at,
        status:
          snap.active_round?.selected_movie_id === m.movie_id ? 'selected' : 'eligible',
      }))
    : existing?.matches || [];

  const shortCode = snap.id.replace(/-/g, '').slice(0, 6).toUpperCase();
  const status = mapBackendRoomStatus(snap);

  return {
    id: snap.id,
    code: existing?.code || shortCode,
    inviteToken: existing?.inviteToken || '',
    inviteExpiresAt: existing?.inviteExpiresAt || snap.expires_at,
    name: snap.name,
    status,
    roundId: snap.active_round?.id || '',
    isPrivate: true,
    allowGuests: true,
    preferencesLocked: status === 'voting',
    preferences: {
      genres: (cfg.include_genre_ids || [])
        .map((id) => genreByProviderId.get(id))
        .filter((x): x is string => Boolean(x)),
      languages: (cfg.languages || []).map((c) => LANGUAGE_LABELS[c.toLowerCase()] || c),
      maxRuntimeMinutes: cfg.max_runtime ?? 150,
      yearMin: cfg.min_year ?? 1990,
      yearMax: cfg.max_year ?? 2026,
      region: snap.region,
      providers: [],
      excludedMovieIds: cfg.exclude_movie_ids || [],
    },
    consensus: {
      mode: snap.active_round?.consensus_rule || cfg.consensus_rule || 'unanimous',
      customThreshold: snap.active_round?.threshold,
    },
    participants,
    candidateMovieIds: existing?.candidateMovieIds || [],
    votes: existing?.votes || [],
    matches: mappedMatches,
    selectedMovieId: snap.active_round?.selected_movie_id || null,
    createdAt: snap.active_round?.created_at || new Date().toISOString(),
  };
}
