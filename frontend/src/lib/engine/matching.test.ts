import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTasteAnalytics,
  evaluateConsensus,
  filterCatalogByRoomPreferences,
  pickRouletteMovie,
  roomBasicsSchema,
  searchMoviesIntelligent,
  submitIdempotentVote,
} from './matching';
import type { Movie, RoomPreferences, VoteRecord } from '../../types';

const sampleMovies: Movie[] = [
  {
    id: 'after-the-horizon',
    title: 'After the Horizon',
    tagline: 'Beyond the map.',
    synopsis: 'A crew ventures beyond the known edge of space and finds a world that changes what it means to be home.',
    genres: ['Science Fiction', 'Adventure', 'Drama'],
    year: 2025,
    runtimeMinutes: 132,
    language: 'English',
    rating: 8.6,
    artworkVariant: 'photo',
    artworkTone: '#6f7b7d',
    director: 'Elena Vance',
    cast: [{ name: 'Julian Mercer', role: 'Cmdr. Hale', department: 'Cast' }],
    trailerDuration: '2:18',
    trailerSummary: 'Official theatrical teaser.',
    providers: [{ id: 'mubi', name: 'MUBI', type: 'subscription', region: 'US', url: 'https://mubi.com', updatedAt: '2026-12-01' }],
    collections: ['featured', 'for_the_gang'],
    moodKeywords: ['interstellar', 'space', 'philosophical', 'epic'],
    similarIds: ['orbit-falls'],
    recommendationBasis: 'Matches atmospheric science fiction.',
  },
  {
    id: 'second-chances',
    title: 'Second Chances',
    tagline: 'Golden afternoon.',
    synopsis: 'Two strangers cross paths on a summer train and spend one unforgettable afternoon walking through coastal hills.',
    genres: ['Romance', 'Drama'],
    year: 2024,
    runtimeMinutes: 104,
    language: 'English',
    rating: 8.1,
    artworkVariant: 'photo',
    artworkTone: '#a08c69',
    director: 'Claire Moreau',
    cast: [{ name: 'Nora Lind', role: 'Maya', department: 'Cast' }],
    trailerDuration: '1:54',
    trailerSummary: 'Festival preview.',
    providers: [{ id: 'criterion', name: 'Criterion', type: 'subscription', region: 'US', url: 'https://criterionchannel.com', updatedAt: '2026-12-01' }],
    collections: ['for_you', 'quick'],
    moodKeywords: ['romantic', 'warm', 'intimate', 'sunlit'],
    similarIds: ['blue-hour'],
    recommendationBasis: 'Short romantic drama under two hours.',
  },
  {
    id: 'static',
    title: 'Static',
    tagline: 'Listen between channels.',
    synopsis: 'A late-night radio archivist decodes a psychological thriller broadcast with an unpredictable ending.',
    genres: ['Thriller', 'Science Fiction', 'Mystery'],
    year: 2026,
    runtimeMinutes: 112,
    language: 'Japanese',
    rating: 8.4,
    artworkVariant: 'photo',
    artworkTone: '#3c5358',
    director: 'Kenji Sato',
    cast: [{ name: 'Ren Takahashi', role: 'Kai', department: 'Cast' }],
    trailerDuration: '2:02',
    trailerSummary: 'Teaser reel.',
    providers: [{ id: 'apple', name: 'Apple TV', type: 'rent', region: 'US', url: 'https://tv.apple.com', updatedAt: '2026-12-01' }],
    collections: ['trending', 'hidden_gems'],
    moodKeywords: ['psychological', 'unpredictable', 'noir', 'rain'],
    similarIds: ['orbit-falls'],
    recommendationBasis: 'Tense thriller with atmospheric cinematography.',
  },
];

test('evaluateConsensus handles unanimous, majority, and custom thresholds accurately', () => {
  const votes: VoteRecord[] = [
    { idempotencyKey: 'k1', roundId: 'r1', movieId: 'm1', userId: 'u1', decision: 'like', createdAt: '2026-12-29T00:00:00Z' },
    { idempotencyKey: 'k2', roundId: 'r1', movieId: 'm1', userId: 'u2', decision: 'like', createdAt: '2026-12-29T00:00:01Z' },
    { idempotencyKey: 'k3', roundId: 'r1', movieId: 'm1', userId: 'u3', decision: 'like', createdAt: '2026-12-29T00:00:02Z' },
    { idempotencyKey: 'k4', roundId: 'r1', movieId: 'm1', userId: 'u4', decision: 'pass', createdAt: '2026-12-29T00:00:03Z' },
  ];

  const unanimous = evaluateConsensus(votes, 'r1', 'm1', 4, { mode: 'unanimous' });
  assert.equal(unanimous.matched, false);
  assert.equal(unanimous.requiredCount, 4);

  const majority = evaluateConsensus(votes, 'r1', 'm1', 4, { mode: 'majority' });
  assert.equal(majority.matched, true);
  assert.equal(majority.requiredCount, 3);
  assert.equal(majority.yesCount, 3);

  const custom = evaluateConsensus(votes, 'r1', 'm1', 4, { mode: 'custom', customThreshold: 2 });
  assert.equal(custom.matched, true);
  assert.equal(custom.requiredCount, 2);
});

test('submitIdempotentVote prevents duplicate keys and duplicate user votes per movie', () => {
  const first = submitIdempotentVote([], {
    idempotencyKey: 'idem-1',
    roundId: 'r1',
    movieId: 'after-the-horizon',
    userId: 'u1',
    decision: 'like',
  });
  assert.equal(first.accepted, true);
  assert.equal(first.votes.length, 1);

  const dupKey = submitIdempotentVote(first.votes, {
    idempotencyKey: 'idem-1',
    roundId: 'r1',
    movieId: 'after-the-horizon',
    userId: 'u1',
    decision: 'like',
  });
  assert.equal(dupKey.accepted, false);
  assert.equal(dupKey.duplicate, true);
  assert.equal(dupKey.votes.length, 1);

  const dupTarget = submitIdempotentVote(first.votes, {
    idempotencyKey: 'idem-2',
    roundId: 'r1',
    movieId: 'after-the-horizon',
    userId: 'u1',
    decision: 'pass',
  });
  assert.equal(dupTarget.accepted, false);
  assert.equal(dupTarget.votes.length, 1);
});

test('filterCatalogByRoomPreferences and pickRouletteMovie respect hard constraints and dislikes', () => {
  const prefs: RoomPreferences = {
    genres: ['Science Fiction', 'Romance'],
    languages: [],
    maxRuntimeMinutes: 120,
    yearMin: 2020,
    yearMax: 2026,
    region: 'US',
    providers: [],
    excludedMovieIds: ['static'],
  };

  const filtered = filterCatalogByRoomPreferences(sampleMovies, prefs);
  assert.deepEqual(filtered.map((m) => m.id), ['second-chances']);

  const picked = pickRouletteMovie(sampleMovies, prefs, ['second-chances'], 1);
  assert.equal(picked, null);

  const pickedAllowed = pickRouletteMovie(sampleMovies, prefs, [], 0);
  assert.equal(pickedAllowed?.id, 'second-chances');
});

test('searchMoviesIntelligent parses natural-language runtime and mood queries', () => {
  const romanticShort = searchMoviesIntelligent(sampleMovies, 'Romantic films under two hours');
  assert.equal(romanticShort.length, 1);
  assert.equal(romanticShort[0].movie.id, 'second-chances');

  const likeInterstellar = searchMoviesIntelligent(sampleMovies, 'Movies like Interstellar');
  assert.equal(likeInterstellar[0].movie.id, 'after-the-horizon');
});

test('computeTasteAnalytics withholds fabricated metrics when history is below threshold', () => {
  const sparse = computeTasteAnalytics(sampleMovies, [{ movieId: 'static', addedAt: '2026-12-20', watched: false }], []);
  assert.equal(sparse.hasEnoughData, false);
  assert.equal(sparse.diversityScore, 0);

  const rich = computeTasteAnalytics(
    sampleMovies,
    [
      { movieId: 'after-the-horizon', addedAt: '2026-12-20', watched: true },
      { movieId: 'second-chances', addedAt: '2026-12-21', watched: false },
    ],
    [{ id: 'd1', movieId: 'static', watchedAt: '2026-12-22', rating: 5 }]
  );
  assert.equal(rich.hasEnoughData, true);
  assert.equal(rich.averageRating, 5);
  assert.ok(rich.favoriteGenres.length >= 3);
});

test('roomBasicsSchema rejects empty or 1-character room names', () => {
  const bad = roomBasicsSchema.safeParse({ name: ' ' });
  assert.equal(bad.success, false);
  const good = roomBasicsSchema.safeParse({ name: 'Friday Night Crew' });
  assert.equal(good.success, true);
});
