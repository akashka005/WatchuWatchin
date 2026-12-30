import React from 'react';
import { Bookmark, Check, Star } from 'lucide-react';
import { formatRuntime } from '../../lib/engine/matching';
import { useRouter } from '../../lib/router/RouterContext';
import { useAppStore } from '../../stores/useAppStore';
import type { Movie } from '../../types';
import { CinemaArtwork } from './CinemaArtwork';

interface MovieCardProps {
  movie: Movie;
  variant?: 'landscape' | 'poster' | 'recommendation';
  showExplanation?: boolean;
  priority?: boolean;
}

export const MovieCard: React.FC<MovieCardProps> = ({
  movie,
  variant = 'landscape',
  showExplanation = false,
  priority = false,
}) => {
  const { navigate } = useRouter();
  const isSaved = useAppStore((s) => s.watchlist.some((w) => w.movieId === movie.id));
  const toggleWatchlist = useAppStore((s) => s.toggleWatchlist);

  const aspectClass = variant === 'poster' ? 'aspect-[4/5]' : 'aspect-[16/10]';

  return (
    <article className="group relative flex flex-col">
      <div
        className={`relative w-full ${aspectClass} rounded-2xl overflow-hidden border border-white/10 shadow-md transition-[transform,border-color] duration-150 ease-out group-hover:-translate-y-0.5 group-hover:border-white/25`}
      >
        <button
          type="button"
          onClick={() => navigate(`/movies/${movie.id}`)}
          className="block w-full h-full text-left cursor-pointer focus-visible:outline-none [-webkit-tap-highlight-color:transparent]"
          aria-label={`Open ${movie.title} (${movie.year}) details`}
        >
          <CinemaArtwork
            movie={movie}
            priority={priority}
            className="w-full h-full"
            imgClassName="transition-transform duration-200 ease-out group-hover:scale-[1.03]"
          />

          {/* Localized dark scrim for contrast */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />

          {/* Rating badge */}
          <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-950/80 border border-white/15 text-[11px] font-mono-code tabular-nums text-[#F5F2EB]">
            <Star className="size-3 fill-[#D4A853] text-[#D4A853]" />
            <span>{movie.rating.toFixed(1)}</span>
          </div>

          <div className="absolute inset-x-0 bottom-0 p-4">
            <h3 className="font-display italic text-2xl font-semibold text-[#F5F2EB] leading-tight truncate">
              {movie.title}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-300 tabular-nums truncate">
              {movie.genres[0] || 'Cinema'} · {movie.year} · {formatRuntime(movie.runtimeMinutes)}
            </p>
          </div>
        </button>

        {/* Accessible watchlist toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void toggleWatchlist(movie.id);
          }}
          className={`absolute top-2.5 right-2.5 size-8 rounded-full flex items-center justify-center border transition-colors duration-150 cursor-pointer [-webkit-tap-highlight-color:transparent] ${
            isSaved
              ? 'bg-emerald-400/20 text-emerald-300 border-emerald-400/50'
              : 'bg-zinc-950/70 text-zinc-200 border-white/15 hover:bg-zinc-800 hover:text-white'
          }`}
          aria-label={
            isSaved ? `Remove ${movie.title} from watchlist` : `Save ${movie.title} to watchlist`
          }
          aria-pressed={isSaved}
        >
          {isSaved ? <Check className="size-3.5 stroke-[2]" /> : <Bookmark className="size-3.5 stroke-[1.75]" />}
        </button>
      </div>

      {showExplanation && (
        <p className="mt-2 px-1 text-xs text-zinc-400 line-clamp-2 text-pretty leading-relaxed">
          {movie.recommendationBasis}
        </p>
      )}
    </article>
  );
};
