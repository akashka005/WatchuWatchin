import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Clock, Search, SlidersHorizontal, X } from 'lucide-react';
import { formatRuntime } from '../../lib/engine/matching';
import { useRouter } from '../../lib/router/RouterContext';
import { useAppStore } from '../../stores/useAppStore';
import type { SearchResultItem } from '../../types';
import { CinemaArtwork } from '../movies/CinemaArtwork';

const EXAMPLE_QUERIES = [
  'Movies like Interstellar',
  'Romantic films under two hours',
  'Psychological thrillers with unpredictable endings',
  'Something everyone in the group might enjoy',
];

const GENRES = ['Science Fiction', 'Drama', 'Romance', 'Thriller', 'Adventure', 'Mystery', 'Comedy'];

export const CommandPalette: React.FC = () => {
  const isOpen = useAppStore((s) => s.isCommandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const movies = useAppStore((s) => s.movies);
  const searchBackendMovies = useAppStore((s) => s.searchBackendMovies);
  const recentSearches = useAppStore((s) => s.recentSearches);
  const addRecentSearch = useAppStore((s) => s.addRecentSearch);
  const { navigate } = useRouter();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('');
  const [maxRuntime, setMaxRuntime] = useState<number | undefined>(undefined);
  const [backendResults, setBackendResults] = useState<SearchResultItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query), 180);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void searchBackendMovies(debouncedQuery).then((items) => {
      if (active) setBackendResults(items);
    });
    return () => {
      active = false;
    };
  }, [isOpen, debouncedQuery, movies, searchBackendMovies]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!isOpen);
      } else if (e.key === 'Escape' && isOpen) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, setOpen]);

  useEffect(() => {
    if (isOpen) {
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  const results = useMemo(
    () =>
      backendResults.filter(({ movie }) => {
        if (selectedGenre && !movie.genres.includes(selectedGenre)) return false;
        if (maxRuntime && movie.runtimeMinutes > maxRuntime) return false;
        return true;
      }),
    [backendResults, selectedGenre, maxRuntime]
  );

  const handleOpenMovie = (movieId: string) => {
    if (query.trim()) addRecentSearch(query.trim());
    setOpen(false);
    navigate(`/movies/${movieId}`);
  };

  const handleFullSearchPage = () => {
    if (query.trim()) addRecentSearch(query.trim());
    setOpen(false);
    navigate(`/search?q=${encodeURIComponent(query.trim())}`);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] px-4 bg-black/55 backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label="Search movies"
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.2 }}
            className="glass-dense rounded-[28px] w-full max-w-2xl overflow-hidden flex flex-col max-h-[78vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Search input header */}
            <div className="flex items-center gap-3 px-5 py-4 border-b border-white/18">
              <Search className="w-5 h-5 text-white/75 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && query.trim()) {
                    handleFullSearchPage();
                  }
                }}
                placeholder="Search titles, directors, or moods like 'romantic films under two hours'..."
                className="flex-1 bg-transparent text-sm sm:text-base text-white placeholder:text-white/55 focus:outline-none"
                aria-label="Search movies by title, director, or natural language"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-xs text-white/70 hover:text-white px-2 py-1 cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-8 h-8 rounded-full glass-clear flex items-center justify-center text-white/85 hover:text-white cursor-pointer"
                aria-label="Close search"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Compact interactive filter row */}
            <div className="px-5 py-2.5 border-b border-white/14 flex items-center gap-2 overflow-x-auto ww-scroll-hidden">
              <SlidersHorizontal className="w-3.5 h-3.5 text-white/65 shrink-0" />
              <button
                type="button"
                onClick={() => setMaxRuntime(maxRuntime === 120 ? undefined : 120)}
                className={`px-3 py-1 rounded-full text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  maxRuntime === 120
                    ? 'bg-[#F7F7F5] text-[#282B29] font-medium'
                    : 'bg-white/12 text-white/85 hover:bg-white/20'
                }`}
              >
                Under 2 hours
              </button>
              {GENRES.map((genre) => (
                <button
                  key={genre}
                  type="button"
                  onClick={() => setSelectedGenre(selectedGenre === genre ? '' : genre)}
                  className={`px-3 py-1 rounded-full text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selectedGenre === genre
                      ? 'bg-[#F7F7F5] text-[#282B29] font-medium'
                      : 'bg-white/12 text-white/85 hover:bg-white/20'
                  }`}
                >
                  {genre}
                </button>
              ))}
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain ww-scroll space-y-4">
              {!debouncedQuery && !selectedGenre && !maxRuntime && (
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-medium text-white/65 mb-2">Try asking</p>
                    <div className="flex flex-wrap gap-2">
                      {EXAMPLE_QUERIES.map((sample) => (
                        <button
                          key={sample}
                          type="button"
                          onClick={() => setQuery(sample)}
                          className="text-left px-3.5 py-1.5 rounded-full bg-white/12 hover:bg-white/22 border border-white/20 text-xs text-white transition-colors cursor-pointer"
                        >
                          {sample}
                        </button>
                      ))}
                    </div>
                  </div>

                  {recentSearches.length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-white/65 mb-2">Recent</p>
                      <div className="flex flex-wrap gap-2">
                        {recentSearches.map((item) => (
                          <button
                            key={item}
                            type="button"
                            onClick={() => setQuery(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/8 hover:bg-white/18 text-xs text-white/80 cursor-pointer"
                          >
                            <Clock className="w-3 h-3 opacity-70" />
                            {item}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <p className="text-xs font-medium text-white/70">
                    {results.length > 0
                      ? `${results.length} ${results.length === 1 ? 'film' : 'films'} matched`
                      : 'Results'}
                  </p>
                  <button
                    type="button"
                    onClick={handleFullSearchPage}
                    className="inline-flex items-center gap-1 text-xs text-white/85 hover:text-white cursor-pointer"
                  >
                    Open full search
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {results.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="text-sm font-medium text-white">Nothing in the script.</p>
                    <p className="text-xs text-white/70 mt-1">
                      Try clearing a filter or searching by genre, runtime, or director.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {results.slice(0, 6).map(({ movie, explanation }) => (
                      <li key={movie.id}>
                        <button
                          type="button"
                          onClick={() => handleOpenMovie(movie.id)}
                          className="w-full flex items-center gap-3.5 p-2 rounded-[16px] hover:bg-white/14 transition-colors text-left cursor-pointer"
                        >
                          <CinemaArtwork
                            movie={movie}
                            className="w-20 h-12 rounded-[10px] shrink-0 border border-white/25"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium text-white truncate">
                                {movie.title}
                              </span>
                              <span className="text-xs text-white/70 tabular-nums shrink-0">
                                {movie.year} · {formatRuntime(movie.runtimeMinutes)}
                              </span>
                            </div>
                            <p className="text-xs text-white/70 truncate mt-0.5">{explanation}</p>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
