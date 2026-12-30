import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Dices, RefreshCw, Sparkles, Ticket } from 'lucide-react';
import {
  computeTasteAnalytics,
  formatRuntime,
  pickRouletteMovie,
} from '../lib/engine/matching';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import type { Movie, RoomPreferences } from '../types';
import { EmptyState, GlassButton, GlassPanel } from '../components/glass/GlassPrimitives';
import { CinemaArtwork } from '../components/movies/CinemaArtwork';

export const TasteDnaPage: React.FC = () => {
  const movies = useAppStore((s) => s.movies);
  const watchlist = useAppStore((s) => s.watchlist);
  const diary = useAppStore((s) => s.diary);
  const rooms = useAppStore((s) => s.rooms);
  const user = useAppStore((s) => s.user);
  const { navigate } = useRouter();

  const likedMovieIds = useMemo(() => {
    const ids: string[] = [];
    for (const room of rooms) {
      for (const vote of room.votes) {
        if (vote.userId === user.id && vote.decision === 'like') {
          ids.push(vote.movieId);
        }
      }
    }
    return ids;
  }, [rooms, user.id]);

  const analytics = useMemo(
    () => computeTasteAnalytics(movies, watchlist, diary, likedMovieIds),
    [movies, watchlist, diary, likedMovieIds]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium text-white tracking-[-0.02em]">
            Taste DNA
          </h1>
          <p className="text-sm text-white/75 mt-1">
            Computed directly from your saved films, diary logs, and room likes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <GlassButton variant="clear" size="sm" onClick={() => navigate('/roulette')}>
            <Dices className="w-3.5 h-3.5" />
            Movie Roulette
          </GlassButton>
          <GlassButton variant="clear" size="sm" onClick={() => navigate('/settings')}>
            Settings
          </GlassButton>
        </div>
      </div>

      {!analytics.hasEnoughData ? (
        <EmptyState
          headline="Not enough cinema history yet."
          description={`Save or log at least ${analytics.minimumRequired} films so Taste DNA can reflect your real preferences instead of guessing.`}
          actionLabel="Explore movies"
          onAction={() => navigate('/discover')}
        />
      ) : (
        <>
          {/* Clean Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { label: 'Films logged', value: String(analytics.filmsWatched) },
              { label: 'Saved to watchlist', value: String(analytics.savedCount) },
              {
                label: 'Average rating',
                value: analytics.averageRating ? `${analytics.averageRating} / 5` : '—',
              },
              { label: 'Genre breadth', value: `${analytics.diversityScore}%` },
            ].map((stat) => (
              <GlassPanel key={stat.label} level="frosted" className="py-4 px-5">
                <p className="text-xs text-white/70">{stat.label}</p>
                <p className="text-2xl font-semibold text-white mt-1 tabular-nums">{stat.value}</p>
              </GlassPanel>
            ))}
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <GlassPanel level="frosted" className="space-y-3">
              <div>
                <h2 className="text-base font-medium text-white">Favourite genres</h2>
                <p className="text-xs text-white/70">Count across your interacted catalog</p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.favoriteGenres}
                    margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.14)" />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: 'rgba(255,255,255,0.82)', fontSize: 11 }}
                      axisLine={{ stroke: 'rgba(255,255,255,0.22)' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: 'rgba(255,255,255,0.75)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(72, 77, 74, 0.94)',
                        border: '1px solid rgba(255,255,255,0.28)',
                        borderRadius: 12,
                        color: '#F7F7F5',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="count" fill="#F7F7F5" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </GlassPanel>

            <GlassPanel level="frosted" className="space-y-3">
              <div>
                <h2 className="text-base font-medium text-white">Runtime & ratings</h2>
                <p className="text-xs text-white/70">Distribution of your watched films</p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.ratingDistribution}
                    margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.14)" />
                    <XAxis
                      dataKey="rating"
                      tick={{ fill: 'rgba(255,255,255,0.82)', fontSize: 11 }}
                      axisLine={{ stroke: 'rgba(255,255,255,0.22)' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: 'rgba(255,255,255,0.75)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(72, 77, 74, 0.94)',
                        border: '1px solid rgba(255,255,255,0.28)',
                        borderRadius: 12,
                        color: '#F7F7F5',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="count" fill="#A8C5AE" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </GlassPanel>
          </div>

          {/* Languages, Eras & Runtime Buckets */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <GlassPanel level="frosted" className="space-y-2.5">
              <h2 className="text-sm font-medium text-white">Preferred languages</h2>
              <ul className="space-y-1.5 text-xs">
                {analytics.preferredLanguages.map((l) => (
                  <li key={l.name} className="flex justify-between text-white/85">
                    <span>{l.name}</span>
                    <span className="tabular-nums text-white/70">{l.count}</span>
                  </li>
                ))}
              </ul>
            </GlassPanel>

            <GlassPanel level="frosted" className="space-y-2.5">
              <h2 className="text-sm font-medium text-white">Cinematic eras</h2>
              <ul className="space-y-1.5 text-xs">
                {analytics.eraBreakdown.map((era) => (
                  <li key={era.era} className="flex justify-between text-white/85">
                    <span>{era.era}</span>
                    <span className="tabular-nums text-white/70">{era.count}</span>
                  </li>
                ))}
              </ul>
            </GlassPanel>

            <GlassPanel level="frosted" className="space-y-2.5">
              <h2 className="text-sm font-medium text-white">Runtime comfort zone</h2>
              <ul className="space-y-1.5 text-xs">
                {analytics.runtimeBuckets.map((b) => (
                  <li key={b.bucket} className="flex justify-between text-white/85">
                    <span>{b.bucket}</span>
                    <span className="tabular-nums text-white/70">{b.count}</span>
                  </li>
                ))}
              </ul>
            </GlassPanel>
          </div>
        </>
      )}
    </div>
  );
};

export const RoulettePage: React.FC = () => {
  const movies = useAppStore((s) => s.movies);
  const rooms = useAppStore((s) => s.rooms);
  const activeRoomId = useAppStore((s) => s.activeRoomId);
  const finalizeSelection = useAppStore((s) => s.finalizeSelection);
  const { navigate } = useRouter();

  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? rooms[0];
  const [genreFilter, setGenreFilter] = useState<string>('');
  const [maxRuntime, setMaxRuntime] = useState<number>(150);
  const [isSpinning, setIsSpinning] = useState(false);
  const [reelIndex, setReelIndex] = useState(0);
  const [pickedMovie, setPickedMovie] = useState<Movie | null>(null);

  const prefs: RoomPreferences = useMemo(
    () => ({
      genres: genreFilter ? [genreFilter] : [],
      languages: [],
      maxRuntimeMinutes: maxRuntime,
      yearMin: 2000,
      yearMax: 2026,
      region: 'US',
      providers: [],
      excludedMovieIds: activeRoom?.preferences.excludedMovieIds ?? [],
    }),
    [genreFilter, maxRuntime, activeRoom]
  );

  const dislikedInRoom = useMemo(() => {
    if (!activeRoom) return [];
    return activeRoom.votes.filter((v) => v.decision === 'pass').map((v) => v.movieId);
  }, [activeRoom]);

  const handleSpin = () => {
    if (isSpinning) return;
    setIsSpinning(true);
    setPickedMovie(null);

    let step = 0;
    const interval = window.setInterval(() => {
      step += 1;
      setReelIndex((prev) => (prev + 1) % movies.length);
      if (step >= 10) {
        window.clearInterval(interval);
        const result = pickRouletteMovie(movies, prefs, dislikedInRoom);
        setPickedMovie(result);
        setIsSpinning(false);
      }
    }, 90);
  };

  const displayMovie = pickedMovie ?? movies[reelIndex % Math.max(1, movies.length)] ?? movies[0];

  if (!displayMovie) {
    return (
      <EmptyState
        headline="Loading catalog…"
        description="Movies are being fetched from the WatchuWatchin backend."
        actionLabel="Back to Discover"
        onAction={() => navigate('/discover')}
      />
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl sm:text-[28px] font-medium text-white tracking-[-0.02em]">
          Movie Roulette
        </h1>
        <p className="text-sm text-white/75 mt-1">
          Indecisive room? Let Roulette choose an eligible film while respecting your dislikes and
          runtime ceiling.
        </p>
      </div>

      {/* Constraints */}
      <GlassPanel level="frosted" className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <label htmlFor="roulette-genre" className="text-xs text-white/80">
            Genre
          </label>
          <select
            id="roulette-genre"
            value={genreFilter}
            onChange={(e) => setGenreFilter(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-white/12 border border-white/25 text-xs text-white cursor-pointer"
          >
            <option value="" className="text-[#343735]">Any genre</option>
            {['Science Fiction', 'Drama', 'Romance', 'Thriller', 'Adventure', 'Mystery', 'Comedy'].map(
              (g) => (
                <option key={g} value={g} className="text-[#343735]">
                  {g}
                </option>
              )
            )}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="roulette-runtime" className="text-xs text-white/80">
            Max runtime
          </label>
          <input
            id="roulette-runtime"
            type="range"
            min={95}
            max={160}
            step={5}
            value={maxRuntime}
            onChange={(e) => setMaxRuntime(Number(e.target.value))}
            className="accent-[#F7F7F5]"
          />
          <span className="text-xs text-white tabular-nums">{maxRuntime}m</span>
        </div>
      </GlassPanel>

      {/* Animated Film Stage */}
      <GlassPanel level="dense" className="p-0 overflow-hidden">
        <div className="relative aspect-[16/9]">
          <CinemaArtwork
            movie={displayMovie}
            priority
            className="w-full h-full"
            imgClassName={isSpinning ? 'blur-[2px] scale-105 transition-all duration-100' : 'transition-all duration-300'}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/84 via-black/24 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-6">
            <p className="text-xs text-white/80">
              {isSpinning
                ? 'Cooking up some cinema…'
                : pickedMovie
                ? 'Selected by Movie Roulette'
                : 'Ready to spin'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-medium text-white mt-1">
              {displayMovie.title}
            </h2>
            <p className="text-xs text-white/80 mt-1">
              {displayMovie.genres.join(' · ')} · {displayMovie.year} ·{' '}
              {formatRuntime(displayMovie.runtimeMinutes)}
            </p>
          </div>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-3">
          <GlassButton variant="pearl" size="lg" onClick={handleSpin} disabled={isSpinning}>
            {isSpinning ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            Screw it, surprise us.
          </GlassButton>

          {pickedMovie && activeRoom && (
            <div className="flex flex-wrap items-center gap-2">
              <GlassButton
                variant="clear"
                size="sm"
                onClick={() => navigate(`/movies/${pickedMovie.id}`)}
              >
                Inspect dossier
              </GlassButton>
              <GlassButton
                variant="match"
                size="sm"
                onClick={() => {
                  void finalizeSelection(activeRoom.id, pickedMovie.id).then((ok) => {
                    if (ok) navigate(`/rooms/${activeRoom.id}/selection`);
                  });
                }}
              >
                <Ticket className="w-3.5 h-3.5" />
                Lock for {activeRoom.name}
              </GlassButton>
            </div>
          )}
        </div>
      </GlassPanel>
    </div>
  );
};
