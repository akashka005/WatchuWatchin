import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  Eye,
  Grid2x2,
  List,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { formatRuntime } from '../lib/engine/matching';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import {
  EmptyState,
  GlassButton,
  GlassInput,
  GlassPanel,
} from '../components/glass/GlassPrimitives';
import { CinemaArtwork } from '../components/movies/CinemaArtwork';

export const WatchlistPage: React.FC = () => {
  const movies = useAppStore((s) => s.movies);
  const watchlist = useAppStore((s) => s.watchlist);
  const toggleWatchlist = useAppStore((s) => s.toggleWatchlist);
  const toggleWatched = useAppStore((s) => s.toggleWatched);
  const { navigate } = useRouter();

  const [statusFilter, setStatusFilter] = useState<'all' | 'unwatched' | 'watched'>('all');
  const [genreFilter, setGenreFilter] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState<'recent' | 'rating' | 'runtime'>('recent');

  const items = useMemo(() => {
    const joined = watchlist
      .map((entry) => {
        const movie = movies.find((m) => m.id === entry.movieId);
        return movie ? { entry, movie } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const filtered = joined.filter(({ entry, movie }) => {
      if (statusFilter === 'watched' && !entry.watched) return false;
      if (statusFilter === 'unwatched' && entry.watched) return false;
      if (genreFilter && !movie.genres.includes(genreFilter)) return false;
      return true;
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'rating') return b.movie.rating - a.movie.rating;
      if (sortBy === 'runtime') return a.movie.runtimeMinutes - b.movie.runtimeMinutes;
      return b.entry.addedAt.localeCompare(a.entry.addedAt);
    });
  }, [watchlist, movies, statusFilter, genreFilter, sortBy]);

  const genres = useMemo(
    () => Array.from(new Set(movies.flatMap((m) => m.genres))).sort(),
    [movies]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium text-white tracking-[-0.02em]">
            Watchlist
          </h1>
          <p className="text-sm text-white/75 mt-1">
            Your saved cinema queue · {watchlist.length}{' '}
            {watchlist.length === 1 ? 'film' : 'films'} saved
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <GlassButton variant="clear" size="sm" onClick={() => navigate('/diary')}>
            <BookOpen className="w-3.5 h-3.5" />
            Movie diary
          </GlassButton>
          <GlassButton variant="pearl" size="sm" onClick={() => navigate('/discover')}>
            Browse catalog
          </GlassButton>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-full glass-clear">
          {(['all', 'unwatched', 'watched'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3.5 py-1.5 rounded-full text-xs capitalize transition-colors cursor-pointer ${
                statusFilter === tab
                  ? 'bg-[#F7F7F5] text-[#282B29] font-medium'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={genreFilter}
            onChange={(e) => setGenreFilter(e.target.value)}
            aria-label="Filter watchlist by genre"
            className="px-3 py-1.5 rounded-full bg-white/12 border border-white/25 text-xs text-white cursor-pointer"
          >
            <option value="" className="text-[#343735]">All genres</option>
            {genres.map((g) => (
              <option key={g} value={g} className="text-[#343735]">
                {g}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'rating' | 'runtime')}
            aria-label="Sort watchlist"
            className="px-3 py-1.5 rounded-full bg-white/12 border border-white/25 text-xs text-white cursor-pointer"
          >
            <option value="recent" className="text-[#343735]">Recently added</option>
            <option value="rating" className="text-[#343735]">Highest rated</option>
            <option value="runtime" className="text-[#343735]">Shortest runtime</option>
          </select>

          <div className="flex items-center p-1 rounded-full glass-clear">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-full cursor-pointer ${
                viewMode === 'grid' ? 'bg-white/25 text-white' : 'text-white/70'
              }`}
              aria-label="Poster grid layout"
            >
              <Grid2x2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-full cursor-pointer ${
                viewMode === 'list' ? 'bg-white/25 text-white' : 'text-white/70'
              }`}
              aria-label="Compact list layout"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          headline="Your plot starts here."
          description="Save films from Discover or Movie Details to build your personal queue."
          actionLabel="Explore movies"
          onAction={() => navigate('/discover')}
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map(({ entry, movie }) => (
            <GlassPanel key={movie.id} level="frosted" className="p-0 overflow-hidden">
              <button
                type="button"
                onClick={() => navigate(`/movies/${movie.id}`)}
                className="relative aspect-[16/10] w-full block overflow-hidden group cursor-pointer"
              >
                <CinemaArtwork
                  movie={movie}
                  className="w-full h-full"
                  imgClassName="group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 text-left">
                  <h2 className="text-base font-semibold text-white truncate">{movie.title}</h2>
                  <p className="text-xs text-white/80">
                    {movie.genres[0]} · {movie.year} · {formatRuntime(movie.runtimeMinutes)}
                  </p>
                </div>
              </button>
              <div className="p-3.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => toggleWatched(movie.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                    entry.watched
                      ? 'bg-[#A8C5AE] text-[#1f2921]'
                      : 'bg-white/12 text-white hover:bg-white/20'
                  }`}
                >
                  {entry.watched ? <Check className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {entry.watched ? 'Watched' : 'Mark watched'}
                </button>
                <button
                  type="button"
                  onClick={() => toggleWatchlist(movie.id)}
                  className="p-2 rounded-full text-white/75 hover:text-white hover:bg-white/12 cursor-pointer"
                  aria-label={`Remove ${movie.title} from watchlist`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </GlassPanel>
          ))}
        </div>
      ) : (
        <GlassPanel level="frosted" className="divide-y divide-white/14 p-2">
          {items.map(({ entry, movie }) => (
            <div key={movie.id} className="flex items-center gap-3.5 p-2.5">
              <button
                type="button"
                onClick={() => navigate(`/movies/${movie.id}`)}
                className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
              >
                <CinemaArtwork
                  movie={movie}
                  className="w-20 h-12 rounded-[10px] shrink-0 border border-white/25"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{movie.title}</p>
                  <p className="text-xs text-white/70 truncate">
                    {movie.genres.slice(0, 2).join(' · ')} · {movie.year} ·{' '}
                    {formatRuntime(movie.runtimeMinutes)}
                  </p>
                </div>
              </button>
              <GlassButton
                variant={entry.watched ? 'match' : 'clear'}
                size="sm"
                onClick={() => toggleWatched(movie.id)}
              >
                {entry.watched ? 'Watched' : 'Mark watched'}
              </GlassButton>
              <button
                type="button"
                onClick={() => toggleWatchlist(movie.id)}
                className="p-2 text-white/70 hover:text-white cursor-pointer"
                aria-label={`Remove ${movie.title}`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </GlassPanel>
      )}
    </div>
  );
};

export const DiaryPage: React.FC = () => {
  const movies = useAppStore((s) => s.movies);
  const diary = useAppStore((s) => s.diary);
  const addDiaryEntry = useAppStore((s) => s.addDiaryEntry);
  const removeDiaryEntry = useAppStore((s) => s.removeDiaryEntry);
  const { navigate } = useRouter();

  const [searchTerm, setSearchTerm] = useState('');
  const [showLogForm, setShowLogForm] = useState(false);
  const [selectedMovieId, setSelectedMovieId] = useState(movies[0]?.id ?? '');
  const [watchedAt, setWatchedAt] = useState(new Date().toISOString().slice(0, 10));
  const [rating, setRating] = useState(4);
  const [note, setNote] = useState('');

  const grouped = useMemo(() => {
    const filtered = diary
      .map((entry) => ({
        entry,
        movie: movies.find((m) => m.id === entry.movieId),
      }))
      .filter((item): item is { entry: typeof diary[number]; movie: NonNullable<typeof item.movie> } => {
        if (!item.movie) return false;
        if (!searchTerm.trim()) return true;
        const q = searchTerm.toLowerCase();
        return (
          item.movie.title.toLowerCase().includes(q) ||
          (item.entry.note ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.entry.watchedAt.localeCompare(a.entry.watchedAt));

    const map = new Map<string, typeof filtered>();
    for (const item of filtered) {
      const d = new Date(`${item.entry.watchedAt}T00:00:00`);
      const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const list = map.get(label) ?? [];
      list.push(item);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [diary, movies, searchTerm]);

  const handleLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMovieId) return;
    addDiaryEntry({
      movieId: selectedMovieId,
      watchedAt,
      rating,
      note: note.trim() || undefined,
    });
    setNote('');
    setShowLogForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium text-white tracking-[-0.02em]">
            Movie diary
          </h1>
          <p className="text-sm text-white/75 mt-1">
            Your chronological viewing archive · {diary.length} logged{' '}
            {diary.length === 1 ? 'screening' : 'screenings'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <GlassButton variant="clear" size="sm" onClick={() => navigate('/watchlist')}>
            <Bookmark className="w-3.5 h-3.5" />
            Watchlist
          </GlassButton>
          <GlassButton variant="pearl" size="sm" onClick={() => setShowLogForm((v) => !v)}>
            <Plus className="w-3.5 h-3.5" />
            Log a film
          </GlassButton>
        </div>
      </div>

      {showLogForm && (
        <GlassPanel level="dense">
          <form onSubmit={handleLog} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="diary-movie" className="block text-xs font-medium text-white/90">
                Film
              </label>
              <select
                id="diary-movie"
                value={selectedMovieId}
                onChange={(e) => setSelectedMovieId(e.target.value)}
                className="w-full rounded-[14px] bg-white/14 border border-white/30 px-4 py-2.5 text-sm text-white"
              >
                {movies.map((m) => (
                  <option key={m.id} value={m.id} className="text-[#343735]">
                    {m.title} ({m.year})
                  </option>
                ))}
              </select>
            </div>

            <GlassInput
              label="Date watched"
              type="date"
              value={watchedAt}
              onChange={(e) => setWatchedAt(e.target.value)}
            />

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-white/90">Personal rating</span>
              <div className="flex items-center gap-1.5 pt-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      star <= rating
                        ? 'bg-[#F7F7F5] text-[#282B29]'
                        : 'bg-white/12 text-white/60 hover:bg-white/20'
                    }`}
                    aria-label={`Rate ${star} out of 5`}
                  >
                    <Star className="w-4 h-4 fill-current" />
                  </button>
                ))}
              </div>
            </div>

            <GlassInput
              label="Short reflection (optional)"
              placeholder="What stuck with you after the credits?"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />

            <div className="md:col-span-2 flex justify-end gap-2">
              <GlassButton variant="clear" size="sm" onClick={() => setShowLogForm(false)}>
                Cancel
              </GlassButton>
              <GlassButton variant="pearl" size="sm" type="submit">
                Save entry
              </GlassButton>
            </div>
          </form>
        </GlassPanel>
      )}

      <div className="max-w-sm">
        <GlassInput
          placeholder="Filter diary by film or note..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          aria-label="Filter movie diary"
        />
      </div>

      {grouped.length === 0 ? (
        <EmptyState
          headline="No screenings logged yet."
          description="Record what you watch with dates, ratings, and quick reflections."
          actionLabel="Log your first film"
          onAction={() => setShowLogForm(true)}
        />
      ) : (
        <div className="space-y-6">
          {grouped.map(([monthLabel, entries]) => (
            <section key={monthLabel} className="space-y-2.5">
              <h2 className="text-sm font-medium text-white/80">{monthLabel}</h2>
              <GlassPanel level="frosted" className="divide-y divide-white/14 p-2">
                {entries.map(({ entry, movie }) => (
                  <div
                    key={entry.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-3.5 p-3"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/movies/${movie.id}`)}
                      className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <CinemaArtwork
                        movie={movie}
                        className="w-20 h-12 rounded-[10px] shrink-0 border border-white/25"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{movie.title}</p>
                        <p className="text-xs text-white/70 tabular-nums">
                          {entry.watchedAt} · {movie.genres[0]} ·{' '}
                          {formatRuntime(movie.runtimeMinutes)}
                        </p>
                        {entry.note && (
                          <p className="text-xs text-white/82 mt-1 line-clamp-1">{entry.note}</p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="text-xs font-medium text-white tabular-nums">
                        {'★'.repeat(entry.rating)}
                        <span className="text-white/35">{'★'.repeat(5 - entry.rating)}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => removeDiaryEntry(entry.id)}
                        className="p-1.5 text-white/65 hover:text-white cursor-pointer"
                        aria-label={`Delete diary entry for ${movie.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </GlassPanel>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
