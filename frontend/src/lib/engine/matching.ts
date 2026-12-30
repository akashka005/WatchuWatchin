import { z } from 'zod';
import type {
  ConsensusRule,
  DiaryEntry,
  Movie,
  RoomPreferences,
  SearchQueryFilters,
  SearchResultItem,
  TasteAnalytics,
  VoteDecision,
  VoteRecord,
  WatchlistItem,
} from '../../types';

export interface ConsensusEvaluation {
  matched: boolean;
  yesCount: number;
  totalEligible: number;
  requiredCount: number;
}

export function requiredLikesForConsensus(
  rule: ConsensusRule,
  totalEligible: number
): number {
  const safeTotal = Math.max(1, totalEligible);
  if (rule.mode === 'unanimous') {
    return safeTotal;
  }
  if (rule.mode === 'majority') {
    return Math.floor(safeTotal / 2) + 1;
  }
  const threshold = rule.customThreshold ?? Math.max(2, Math.ceil(safeTotal * 0.6));
  return Math.min(safeTotal, Math.max(1, threshold));
}

export function evaluateConsensus(
  votes: VoteRecord[],
  roundId: string,
  movieId: string,
  totalEligible: number,
  rule: ConsensusRule
): ConsensusEvaluation {
  const uniqueLikers = new Set<string>();
  for (const vote of votes) {
    if (vote.roundId === roundId && vote.movieId === movieId && vote.decision === 'like') {
      uniqueLikers.add(vote.userId);
    }
  }
  const yesCount = uniqueLikers.size;
  const requiredCount = requiredLikesForConsensus(rule, totalEligible);
  return {
    matched: yesCount >= requiredCount,
    yesCount,
    totalEligible: Math.max(1, totalEligible),
    requiredCount,
  };
}

export interface IdempotentVoteResult {
  votes: VoteRecord[];
  accepted: boolean;
  duplicate: boolean;
  record: VoteRecord;
}

export function submitIdempotentVote(
  existingVotes: VoteRecord[],
  input: {
    idempotencyKey: string;
    roundId: string;
    movieId: string;
    userId: string;
    decision: VoteDecision;
    createdAt?: string;
  }
): IdempotentVoteResult {
  const duplicateByKey = existingVotes.find(
    (v) => v.idempotencyKey === input.idempotencyKey
  );
  if (duplicateByKey) {
    return {
      votes: existingVotes,
      accepted: false,
      duplicate: true,
      record: duplicateByKey,
    };
  }

  const duplicateByTarget = existingVotes.find(
    (v) =>
      v.roundId === input.roundId &&
      v.movieId === input.movieId &&
      v.userId === input.userId
  );
  if (duplicateByTarget) {
    return {
      votes: existingVotes,
      accepted: false,
      duplicate: true,
      record: duplicateByTarget,
    };
  }

  const record: VoteRecord = {
    idempotencyKey: input.idempotencyKey,
    roundId: input.roundId,
    movieId: input.movieId,
    userId: input.userId,
    decision: input.decision,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };

  return {
    votes: [...existingVotes, record],
    accepted: true,
    duplicate: false,
    record,
  };
}

export function filterCatalogByRoomPreferences(
  movies: Movie[],
  prefs: RoomPreferences
): Movie[] {
  const excludedSet = new Set(prefs.excludedMovieIds);
  const genreSet = new Set(prefs.genres.map((g) => g.toLowerCase()));
  const langSet = new Set(prefs.languages.map((l) => l.toLowerCase()));
  const providerSet = new Set(prefs.providers.map((p) => p.toLowerCase()));

  return movies.filter((movie) => {
    if (excludedSet.has(movie.id)) return false;
    if (movie.runtimeMinutes > prefs.maxRuntimeMinutes) return false;
    if (movie.year < prefs.yearMin || movie.year > prefs.yearMax) return false;

    if (genreSet.size > 0) {
      const hasGenre = movie.genres.some((g) => genreSet.has(g.toLowerCase()));
      if (!hasGenre) return false;
    }

    if (langSet.size > 0 && !langSet.has(movie.language.toLowerCase())) {
      return false;
    }

    if (providerSet.size > 0) {
      const hasProvider = movie.providers.some((p) =>
        providerSet.has(p.name.toLowerCase())
      );
      if (!hasProvider) return false;
    }

    return true;
  });
}

export function pickRouletteMovie(
  movies: Movie[],
  prefs: RoomPreferences,
  dislikedMovieIds: string[] = [],
  randomSeed?: number
): Movie | null {
  const disliked = new Set(dislikedMovieIds);
  const eligible = filterCatalogByRoomPreferences(movies, prefs).filter(
    (movie) => !disliked.has(movie.id)
  );
  if (eligible.length === 0) return null;
  const r =
    typeof randomSeed === 'number'
      ? Math.abs(randomSeed) % eligible.length
      : Math.floor(Math.random() * eligible.length);
  return eligible[r];
}

export function parseNaturalLanguageHints(rawQuery: string): {
  maxRuntime?: number;
  inferredGenres: string[];
  cleanedTerms: string[];
} {
  const q = rawQuery.trim().toLowerCase();
  let maxRuntime: number | undefined;

  if (/\b(under\s+two\s+hours|under\s+2\s*h|under\s+120|quick\s+watch|short)\b/.test(q)) {
    maxRuntime = 120;
  } else {
    const minMatch = q.match(/under\s+(\d{2,3})\s*(min|minutes|m)?/);
    if (minMatch) {
      maxRuntime = Number(minMatch[1]);
    }
  }

  const genreAliases: Record<string, string[]> = {
    'Science Fiction': ['sci-fi', 'scifi', 'science fiction', 'space', 'interstellar', 'orbit', 'planet'],
    Romance: ['romantic', 'romance', 'love', 'couple', 'date night'],
    Thriller: ['thriller', 'psychological', 'unpredictable', 'suspense', 'mind-bending'],
    Drama: ['drama', 'emotional', 'quiet', 'indie', 'poetic'],
    Adventure: ['adventure', 'road trip', 'journey', 'expedition', 'travel'],
    Mystery: ['mystery', 'enigmatic', 'secret', 'signal'],
    Comedy: ['comedy', 'funny', 'lighthearted', 'warm'],
  };

  const inferredGenres: string[] = [];
  for (const [genre, aliases] of Object.entries(genreAliases)) {
    if (aliases.some((alias) => q.includes(alias))) {
      inferredGenres.push(genre);
    }
  }

  const stopWords = new Set([
    'movies',
    'movie',
    'films',
    'film',
    'something',
    'like',
    'with',
    'for',
    'the',
    'and',
    'under',
    'two',
    'hours',
    'everyone',
    'in',
    'group',
    'room',
    'might',
    'enjoy',
    'tonight',
    'a',
    'an',
  ]);

  const cleanedTerms = q
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !stopWords.has(token));

  return { maxRuntime, inferredGenres, cleanedTerms };
}

export function searchMoviesIntelligent(
  movies: Movie[],
  query: string,
  filters: SearchQueryFilters = {}
): SearchResultItem[] {
  const trimmed = query.trim();
  const hints = parseNaturalLanguageHints(trimmed);
  const effectiveMaxRuntime = filters.maxRuntime ?? hints.maxRuntime;

  const results: SearchResultItem[] = [];

  for (const movie of movies) {
    if (filters.genre && !movie.genres.some((g) => g.toLowerCase() === filters.genre!.toLowerCase())) {
      continue;
    }
    if (filters.language && movie.language.toLowerCase() !== filters.language.toLowerCase()) {
      continue;
    }
    if (effectiveMaxRuntime && movie.runtimeMinutes > effectiveMaxRuntime) {
      continue;
    }

    if (!trimmed) {
      results.push({
        movie,
        score: movie.rating,
        explanation: `${movie.genres.slice(0, 2).join(' · ')} · ${formatRuntime(movie.runtimeMinutes)}`,
      });
      continue;
    }

    let score = 0;
    const reasons: string[] = [];
    const lowerQ = trimmed.toLowerCase();

    if (movie.title.toLowerCase().includes(lowerQ)) {
      score += 50;
      reasons.push('Title match');
    }

    if (movie.director.toLowerCase().includes(lowerQ)) {
      score += 35;
      reasons.push(`Directed by ${movie.director}`);
    }

    const castHit = movie.cast.find((c) => c.name.toLowerCase().includes(lowerQ));
    if (castHit) {
      score += 30;
      reasons.push(`Features ${castHit.name}`);
    }

    const matchedGenres = movie.genres.filter((g) =>
      hints.inferredGenres.includes(g)
    );
    if (matchedGenres.length > 0) {
      score += matchedGenres.length * 18;
      reasons.push(`Matches ${matchedGenres.join(' & ')}`);
    }

    const matchedKeywords = movie.moodKeywords.filter(
      (kw) =>
        lowerQ.includes(kw.toLowerCase()) ||
        hints.cleanedTerms.some((term) => kw.toLowerCase().includes(term))
    );
    if (matchedKeywords.length > 0) {
      score += matchedKeywords.length * 14;
      reasons.push(`Themes: ${matchedKeywords.slice(0, 2).join(', ')}`);
    }

    for (const term of hints.cleanedTerms) {
      if (movie.synopsis.toLowerCase().includes(term)) {
        score += 8;
      }
      if (movie.title.toLowerCase().includes(term)) {
        score += 15;
      }
    }

    const hasTopicalQuery = hints.inferredGenres.length > 0 || hints.cleanedTerms.length > 0;
    if (hints.maxRuntime && movie.runtimeMinutes <= hints.maxRuntime && (!hasTopicalQuery || score > 0)) {
      score += 10;
      reasons.push(`Runs ${formatRuntime(movie.runtimeMinutes)}`);
    }

    if (lowerQ.includes('everyone') || lowerQ.includes('group') || lowerQ.includes('gang')) {
      if (movie.collections.includes('for_the_gang')) {
        score += 22;
        reasons.push('High group-night appeal');
      }
    }

    if (score > 0) {
      results.push({
        movie,
        score: score + movie.rating,
        explanation:
          reasons.length > 0
            ? reasons.slice(0, 2).join(' · ')
            : `Matches "${trimmed}" in synopsis & catalog metadata`,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}

export function computeTasteAnalytics(
  movies: Movie[],
  watchlist: WatchlistItem[],
  diary: DiaryEntry[],
  likedMovieIds: string[] = []
): TasteAnalytics {
  const movieMap = new Map(movies.map((m) => [m.id, m]));
  const interactedIds = new Set<string>([
    ...watchlist.map((w) => w.movieId),
    ...diary.map((d) => d.movieId),
    ...likedMovieIds,
  ]);

  const interactedMovies = Array.from(interactedIds)
    .map((id) => movieMap.get(id))
    .filter((m): m is Movie => Boolean(m));

  const minimumRequired = 3;
  const totalInteractions = interactedMovies.length;
  const hasEnoughData = totalInteractions >= minimumRequired;

  const genreCounts = new Map<string, number>();
  const languageCounts = new Map<string, number>();
  const eraCounts = new Map<string, number>();
  const runtimeCounts = new Map<string, number>([
    ['< 100m', 0],
    ['100–125m', 0],
    ['126m+', 0],
  ]);

  let totalGenreTags = 0;

  for (const movie of interactedMovies) {
    for (const g of movie.genres) {
      genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
      totalGenreTags += 1;
    }
    languageCounts.set(movie.language, (languageCounts.get(movie.language) ?? 0) + 1);

    const decade = `${Math.floor(movie.year / 10) * 10}s`;
    eraCounts.set(decade, (eraCounts.get(decade) ?? 0) + 1);

    if (movie.runtimeMinutes < 100) {
      runtimeCounts.set('< 100m', (runtimeCounts.get('< 100m') ?? 0) + 1);
    } else if (movie.runtimeMinutes <= 125) {
      runtimeCounts.set('100–125m', (runtimeCounts.get('100–125m') ?? 0) + 1);
    } else {
      runtimeCounts.set('126m+', (runtimeCounts.get('126m+') ?? 0) + 1);
    }
  }

  const favoriteGenres = Array.from(genreCounts.entries())
    .map(([name, count]) => ({
      name,
      count,
      share: totalGenreTags > 0 ? Math.round((count / totalGenreTags) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const preferredLanguages = Array.from(languageCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const eraBreakdown = Array.from(eraCounts.entries())
    .map(([era, count]) => ({ era, count }))
    .sort((a, b) => a.era.localeCompare(b.era));

  const runtimeBuckets = Array.from(runtimeCounts.entries()).map(([bucket, count]) => ({
    bucket,
    count,
  }));

  const ratingBuckets = [1, 2, 3, 4, 5].map((r) => ({
    rating: `${r}★`,
    count: diary.filter((d) => Math.round(d.rating) === r).length,
  }));

  const averageRating =
    diary.length > 0
      ? Number(
          (diary.reduce((acc, entry) => acc + entry.rating, 0) / diary.length).toFixed(1)
        )
      : null;

  const uniqueGenreRatio =
    movies.length > 0
      ? Math.min(100, Math.round((genreCounts.size / 7) * 100))
      : 0;

  return {
    hasEnoughData,
    totalInteractions,
    minimumRequired,
    filmsWatched: diary.length,
    savedCount: watchlist.length,
    averageRating,
    diversityScore: hasEnoughData ? uniqueGenreRatio : 0,
    favoriteGenres,
    preferredLanguages,
    eraBreakdown,
    runtimeBuckets,
    ratingDistribution: ratingBuckets,
  };
}

export function formatRuntime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h <= 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function generateRoomCode(seed?: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'RM';
  let s = seed ?? Math.floor(Math.random() * 1_000_000);
  for (let i = 0; i < 3; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    out += chars[s % chars.length];
  }
  return out;
}

export const roomBasicsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Give the room a name (at least 2 characters).')
    .max(48, 'Keep the room name under 48 characters.'),
  description: z.string().trim().max(140, 'Description must be under 140 characters.').optional(),
});

export const joinRoomSchema = z.object({
  code: z
    .string()
    .trim()
    .min(8, 'Paste a valid room invite token or invite link.')
    .max(256, 'Invite token looks too long.'),
  guestName: z.string().trim().min(2, 'Tell the gang what to call you.').max(80),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your display name.').max(32),
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});
