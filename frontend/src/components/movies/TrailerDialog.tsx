import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bookmark, Check, ExternalLink, Film, Loader2, Users, X } from 'lucide-react';
import { apiRequest } from '../../lib/api/client';
import { formatRuntime } from '../../lib/engine/matching';
import { useRouter } from '../../lib/router/RouterContext';
import { useAppStore } from '../../stores/useAppStore';
import { GlassButton } from '../glass/GlassPrimitives';
import { CinemaArtwork } from './CinemaArtwork';

interface TrailerApiResponse {
  movie_id: string;
  available: boolean;
  video_key: string | null;
  name: string | null;
  site: string | null;
  video_type: string | null;
  official: boolean;
  embed_url: string | null;
  watch_url: string | null;
}

export const TrailerDialog: React.FC = () => {
  const trailerMovieId = useAppStore((s) => s.trailerMovieId);
  const openTrailer = useAppStore((s) => s.openTrailer);
  const movie = useAppStore((s) => s.movies.find((m) => m.id === trailerMovieId));
  const activeRoomId = useAppStore((s) => s.activeRoomId);
  const isSaved = useAppStore((s) => s.watchlist.some((w) => w.movieId === trailerMovieId));
  const toggleWatchlist = useAppStore((s) => s.toggleWatchlist);
  const { navigate } = useRouter();

  const [loading, setLoading] = useState(false);
  const [trailer, setTrailer] = useState<TrailerApiResponse | null>(null);

  useEffect(() => {
    if (!trailerMovieId) {
      setTrailer(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setTrailer(null);

    apiRequest<TrailerApiResponse>(`/movies/${encodeURIComponent(trailerMovieId)}/trailer`)
      .then((res) => {
        if (!cancelled) {
          setTrailer(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTrailer({
            movie_id: trailerMovieId,
            available: false,
            video_key: null,
            name: null,
            site: null,
            video_type: null,
            official: false,
            embed_url: null,
            watch_url: null,
          });
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [trailerMovieId]);

  useEffect(() => {
    if (!trailerMovieId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openTrailer(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trailerMovieId, openTrailer]);

  const ytSearchUrl = movie
    ? `https://www.youtube.com/results?search_query=${encodeURIComponent(
        `${movie.title} ${movie.year} official trailer`
      )}`
    : 'https://www.youtube.com/';

  return (
    <AnimatePresence>
      {movie && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-sm overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-label={`${movie.title} official trailer`}
          onClick={() => openTrailer(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="glass-dense rounded-3xl w-full max-w-4xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10">
              <div className="min-w-0">
                <h2 className="font-display italic text-2xl font-semibold text-[#F5F2EB] truncate">
                  {movie.title}
                </h2>
                <p className="text-xs text-zinc-400 truncate tabular-nums">
                  {trailer?.name || 'Official Trailer'} · {movie.year} ·{' '}
                  {formatRuntime(movie.runtimeMinutes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openTrailer(null)}
                className="size-9 rounded-full glass-clear flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer [-webkit-tap-highlight-color:transparent]"
                aria-label="Close trailer dialog"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="relative aspect-video bg-black overflow-hidden">
              {loading ? (
                <div className="relative w-full h-full flex items-center justify-center">
                  <CinemaArtwork movie={movie} priority className="absolute inset-0 opacity-35" />
                  <div className="relative z-10 flex items-center gap-2.5 px-4 py-2 rounded-full glass-dense text-xs text-[#F5F2EB]">
                    <Loader2 className="size-4 animate-spin text-[#D4A853]" />
                    Loading official trailer from YouTube…
                  </div>
                </div>
              ) : trailer?.available && trailer.embed_url ? (
                <iframe
                  src={trailer.embed_url}
                  title={`${movie.title} — ${trailer.name || 'Official Trailer'}`}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : (
                <div className="relative w-full h-full flex items-center justify-center p-6">
                  <CinemaArtwork movie={movie} priority className="absolute inset-0 opacity-30" />
                  <div className="relative z-10 text-center max-w-md space-y-3">
                    <div className="size-11 rounded-full glass-clear mx-auto flex items-center justify-center text-zinc-200">
                      <Film className="size-5" />
                    </div>
                    <p className="text-sm font-medium text-[#F5F2EB]">
                      No official YouTube trailer indexed on TMDB yet.
                    </p>
                    <p className="text-xs text-zinc-400 text-pretty">
                      {movie.synopsis}
                    </p>
                    <div className="pt-1">
                      <a
                        href={ytSearchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-full btn-starlight text-xs font-medium"
                      >
                        Search trailer on YouTube
                        <ExternalLink className="size-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10">
              <div className="flex items-center gap-3">
                {trailer?.watch_url ? (
                  <a
                    href={trailer.watch_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white transition-colors duration-150"
                  >
                    Open on YouTube
                    <ExternalLink className="size-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-zinc-500">
                    Official previews via TMDB & YouTube
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <GlassButton
                  variant="clear"
                  size="sm"
                  onClick={() => void toggleWatchlist(movie.id)}
                >
                  {isSaved ? <Check className="size-3.5" /> : <Bookmark className="size-3.5" />}
                  {isSaved ? 'Saved' : 'Watchlist'}
                </GlassButton>
                <GlassButton
                  variant="pearl"
                  size="sm"
                  onClick={() => {
                    openTrailer(null);
                    navigate(activeRoomId ? `/rooms/${activeRoomId}/swipe` : '/rooms');
                  }}
                >
                  <Users className="size-3.5" />
                  Swipe together
                </GlassButton>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
