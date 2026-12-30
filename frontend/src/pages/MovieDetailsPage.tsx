import React, { useEffect } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Eye,
  ExternalLink,
  Play,
  Share2,
  Users,
} from 'lucide-react';
import { formatRuntime } from '../lib/engine/matching';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import {
  EmptyState,
  GlassButton,
  GlassPanel,
} from '../components/glass/GlassPrimitives';
import { CinemaArtwork } from '../components/movies/CinemaArtwork';
import { MovieCard } from '../components/movies/MovieCard';

export const MovieDetailsPage: React.FC<{ movieId: string }> = ({ movieId }) => {
  const movies = useAppStore((s) => s.movies);
  const movie = movies.find((m) => m.id === movieId);
  const fetchMovieDetail = useAppStore((s) => s.fetchMovieDetail);
  const watchlistItem = useAppStore((s) => s.watchlist.find((w) => w.movieId === movieId));
  const activeRoomId = useAppStore((s) => s.activeRoomId);
  const userRegion = useAppStore((s) => s.user.region || s.settings.region || 'US');
  const toggleWatchlist = useAppStore((s) => s.toggleWatchlist);
  const toggleWatched = useAppStore((s) => s.toggleWatched);
  const openTrailer = useAppStore((s) => s.openTrailer);
  const pushToast = useAppStore((s) => s.pushToast);
  const { navigate, goBack } = useRouter();

  useEffect(() => {
    void fetchMovieDetail(movieId);
  }, [movieId, fetchMovieDetail]);

  if (!movie) {
    return (
      <div className="py-12">
        <EmptyState
          headline="This ain't in the script."
          description="We couldn't find that movie dossier in the catalog."
          actionLabel="Back to Discover"
          onAction={() => navigate('/discover')}
        />
      </div>
    );
  }

  const related = movie.similarIds
    .map((id) => movies.find((m) => m.id === id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/movies/${movie.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast(`Copied link to ${movie.title}`, 'match');
    } catch {
      pushToast(`Share URL: /movies/${movie.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={goBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back
      </button>

      {/* Full-width cinematic backdrop dossier */}
      <section className="relative rounded-[26px] overflow-hidden border border-white/30 min-h-[340px] sm:min-h-[390px] flex flex-col justify-end">
        <div className="absolute inset-0">
          <CinemaArtwork movie={movie} priority className="w-full h-full" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-tr from-black/82 via-black/42 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/15" />

        <div className="relative z-10 p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs text-white/80">
              {movie.genres.join(' · ')} · {movie.year} · {formatRuntime(movie.runtimeMinutes)} · {movie.language}
            </p>
            <div>
              <h1 className="text-3xl sm:text-4xl font-medium tracking-[-0.02em] text-white">
                {movie.title}
              </h1>
              {movie.originalTitle && movie.originalTitle !== movie.title && (
                <p className="text-xs text-white/70 mt-1">{movie.originalTitle}</p>
              )}
            </div>
            <p className="text-sm text-white/90 leading-relaxed max-w-xl">
              {movie.synopsis}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <GlassButton
                variant="pearl"
                onClick={() => navigate(`/rooms/${activeRoomId}/swipe`)}
              >
                <Users className="w-4 h-4" />
                Swipe together
              </GlassButton>
              <GlassButton variant="clear" onClick={() => openTrailer(movie.id)}>
                <Play className="w-4 h-4" />
                Watch trailer
              </GlassButton>
              <GlassButton variant="clear" onClick={() => toggleWatchlist(movie.id)}>
                {watchlistItem ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                {watchlistItem ? 'In watchlist' : 'Add to watchlist'}
              </GlassButton>
              <GlassButton variant="clear" onClick={() => toggleWatched(movie.id)}>
                <Eye className="w-4 h-4" />
                {watchlistItem?.watched ? 'Watched' : 'Mark as watched'}
              </GlassButton>
              <GlassButton
                variant="clear"
                size="icon"
                onClick={handleShare}
                aria-label={`Share ${movie.title}`}
              >
                <Share2 className="w-4 h-4" />
              </GlassButton>
            </div>
          </div>

          <div className="glass-frosted rounded-[20px] px-5 py-3.5 shrink-0 self-start md:self-end text-right">
            <p className="text-[11px] text-white/70">Catalog score</p>
            <p className="text-2xl font-semibold text-white tabular-nums">
              {movie.rating.toFixed(1)}
              <span className="text-xs font-normal text-white/70"> / 10</span>
            </p>
          </div>
        </div>
      </section>

      {/* Details Grid: Cast & Crew + Why Recommended + Authorized Regional Providers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <GlassPanel level="frosted" className="lg:col-span-2 space-y-5">
          <div>
            <h2 className="text-base font-medium text-white mb-1.5">Why it’s recommended</h2>
            <p className="text-sm text-white/85 leading-relaxed">{movie.recommendationBasis}</p>
          </div>

          <div className="border-t border-white/18 pt-4">
            <h2 className="text-base font-medium text-white mb-3">Cast & crew</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {movie.cast.map((person) => (
                <div
                  key={`${person.name}-${person.role}`}
                  className="flex items-center justify-between gap-3 py-2 px-3 rounded-[14px] bg-white/8 border border-white/16"
                >
                  <div>
                    <p className="text-sm font-medium text-white">{person.name}</p>
                    <p className="text-xs text-white/70">{person.role}</p>
                  </div>
                  <span className="text-[11px] text-white/65">{person.department}</span>
                </div>
              ))}
            </div>
          </div>
        </GlassPanel>

        <GlassPanel level="frosted" className="space-y-4">
          <div>
            <h2 className="text-base font-medium text-white">Where to watch</h2>
            <p className="text-xs text-white/70 mt-0.5">
              Authorized streaming, rental, and purchase providers ({userRegion})
            </p>
          </div>

          {movie.providers.length === 0 ? (
            <p className="text-xs text-white/70 py-3">
              Streaming availability is currently unknown for region {userRegion}.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {movie.providers.map((provider) => (
                <li key={provider.id}>
                  <a
                    href={provider.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 p-3 rounded-[16px] bg-white/10 hover:bg-white/18 border border-white/22 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">{provider.name}</p>
                      <p className="text-xs text-white/70 capitalize">
                        {provider.type} · Updated {provider.updatedAt}
                      </p>
                    </div>
                    <ExternalLink className="w-4 h-4 text-white/75 shrink-0" />
                  </a>
                </li>
              ))}
            </ul>
          )}

          <p className="text-[11px] text-white/60 leading-relaxed">
            WatchuWatchin links to official providers only and never hosts unauthorized streams.
          </p>
        </GlassPanel>
      </div>

      {/* Related films */}
      {related.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-medium text-white">Related films</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {related.map((item) => (
              <MovieCard key={item.id} movie={item} variant="landscape" />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
