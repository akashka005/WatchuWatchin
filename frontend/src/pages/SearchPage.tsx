import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Search, X } from 'lucide-react';
import { formatRuntime } from '../lib/engine/matching';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import type { SearchResultItem } from '../types';
import { EmptyState, GlassPanel } from '../components/glass/GlassPrimitives';
import { CinemaArtwork } from '../components/movies/CinemaArtwork';

const EXAMPLE_PROMPTS = [
  'Movies like Interstellar',
  'Romantic films under two hours',
  'Psychological thrillers with unpredictable endings',
  'Something everyone in the group might enjoy',
];

const GENRES = ['Science Fiction', 'Drama', 'Romance', 'Thriller', 'Adventure', 'Mystery', 'Comedy'];
const LANGUAGES = ['English', 'French', 'Japanese', 'Swedish', 'Norwegian', 'German', 'Spanish'];

export const SearchPage: React.FC = () => {
  const movies = useAppStore((s) => s.movies);
  const searchBackendMovies = useAppStore((s) => s.searchBackendMovies);
  const recentSearches = useAppStore((s) => s.recentSearches);
  const addRecentSearch = useAppStore((s) => s.addRecentSearch);
  const clearRecentSearches = useAppStore((s) => s.clearRecentSearches);
  const { search, navigate } = useRouter();

  const initialQ = useMemo(() => new URLSearchParams(search).get('q') ?? '', [search]);
  const [query, setQuery] = useState(initialQ);
  const [debounced, setDebounced] = useState(initialQ);
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('');
  const [maxRuntime, setMaxRuntime] = useState<number | undefined>(undefined);
  const [backendResults, setBackendResults] = useState<SearchResultItem[]>([]);

  useEffect(() => {
    setQuery(initialQ);
    setDebounced(initialQ);
  }, [initialQ]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebounced(query);
      if (query.trim().length > 2) {
        addRecentSearch(query.trim());
      }
    }, 220);
    return () => window.clearTimeout(t);
  }, [query, addRecentSearch]);

  useEffect(() => {
    let active = true;
    void searchBackendMovies(debounced).then((items) => {
      if (active) setBackendResults(items);
    });
    return () => {
      active = false;
    };
  }, [debounced, movies, searchBackendMovies]);

  const results = useMemo(
    () =>
      backendResults.filter(({ movie }) => {
        if (genre && !movie.genres.includes(genre)) return false;
        if (language && movie.language.toLowerCase() !== language.toLowerCase()) return false;
        if (maxRuntime && movie.runtimeMinutes > maxRuntime) return false;
        return true;
      }),
    [backendResults, genre, language, maxRuntime]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-[28px] font-medium text-white tracking-[-0.02em]">
          Intelligent search
        </h1>
        <p className="text-sm text-white/75 mt-1">
          Search by title, director, runtime, or natural mood — every match shows its catalog basis.
        </p>
      </div>

      {/* Search Bar & Filters */}
      <GlassPanel level="frosted" className="space-y-4">
        <div className="flex items-center gap-3 px-4 py-3 rounded-[16px] bg-white/14 border border-white/30">
          <Search className="w-4 h-4 text-white/75 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Try 'Romantic films under two hours' or 'Kenji Sato'..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-white/55 focus:outline-none"
            aria-label="Search movies"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 text-white/70 hover:text-white cursor-pointer"
              aria-label="Clear search query"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMaxRuntime(maxRuntime === 120 ? undefined : 120)}
            className={`px-3.5 py-1.5 rounded-full text-xs transition-colors cursor-pointer ${
              maxRuntime === 120
                ? 'bg-[#F7F7F5] text-[#282B29] font-medium'
                : 'bg-white/12 text-white/85 hover:bg-white/20'
            }`}
          >
            Under 2 hours
          </button>

          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            aria-label="Filter by genre"
            className="px-3.5 py-1.5 rounded-full bg-white/12 border border-white/25 text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="" className="text-[#343735]">All genres</option>
            {GENRES.map((g) => (
              <option key={g} value={g} className="text-[#343735]">
                {g}
              </option>
            ))}
          </select>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Filter by language"
            className="px-3.5 py-1.5 rounded-full bg-white/12 border border-white/25 text-xs text-white focus:outline-none cursor-pointer"
          >
            <option value="" className="text-[#343735]">All languages</option>
            {LANGUAGES.map((l) => (
              <option key={l} value={l} className="text-[#343735]">
                {l}
              </option>
            ))}
          </select>

          {(genre || language || maxRuntime || query) && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setGenre('');
                setLanguage('');
                setMaxRuntime(undefined);
              }}
              className="text-xs text-white/75 hover:text-white ml-auto cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>

        {/* Example queries & recent */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/14">
          {EXAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => setQuery(prompt)}
              className="px-3 py-1 rounded-full bg-white/8 hover:bg-white/18 text-xs text-white/85 transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        {recentSearches.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/70">
            <span>Recent:</span>
            {recentSearches.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setQuery(item)}
                className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
              >
                <Clock className="w-3 h-3" />
                {item}
              </button>
            ))}
            <button
              type="button"
              onClick={clearRecentSearches}
              className="ml-auto text-[11px] text-white/60 hover:text-white cursor-pointer"
            >
              Clear history
            </button>
          </div>
        )}
      </GlassPanel>

      {/* Results */}
      {results.length === 0 ? (
        <EmptyState
          headline="Nothing in the script."
          description="No films matched those filters. Try broadening your runtime or genre."
          actionLabel="Reset search"
          onAction={() => {
            setQuery('');
            setGenre('');
            setLanguage('');
            setMaxRuntime(undefined);
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {results.map(({ movie, explanation }) => (
            <button
              key={movie.id}
              type="button"
              onClick={() => navigate(`/movies/${movie.id}`)}
              className="glass-frosted rounded-[22px] overflow-hidden text-left group hover:border-white/50 transition-all cursor-pointer flex flex-col"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden">
                <CinemaArtwork
                  movie={movie}
                  className="w-full h-full"
                  imgClassName="group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/78 via-black/15 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4">
                  <h2 className="text-base font-semibold text-white truncate">
                    {movie.title}
                  </h2>
                  <p className="text-xs text-white/80">
                    {movie.year} · {formatRuntime(movie.runtimeMinutes)} · {movie.language}
                  </p>
                </div>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                <p className="text-xs text-white/82 line-clamp-2 leading-relaxed">
                  {movie.synopsis}
                </p>
                <p className="text-[11px] font-medium text-[#CFE6D3] pt-1 border-t border-white/14">
                  Why it matched: {explanation}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
