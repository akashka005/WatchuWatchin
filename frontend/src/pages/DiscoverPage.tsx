import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Play,
  Plus,
  RefreshCw,
  Star,
  Users,
} from 'lucide-react';
import { formatRuntime } from '../lib/engine/matching';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import { GlassButton, ParticipantAvatar } from '../components/glass/GlassPrimitives';
import { CinemaArtwork } from '../components/movies/CinemaArtwork';
import { MovieCard } from '../components/movies/MovieCard';

export const DiscoverPage: React.FC = () => {
  const movies = useAppStore((s) => s.movies);
  const isLoadingCatalog = useAppStore((s) => s.isLoadingCatalog);
  const refreshCatalog = useAppStore((s) => s.refreshCatalog);
  const rooms = useAppStore((s) => s.rooms);
  const activeRoomId = useAppStore((s) => s.activeRoomId);
  const watchlist = useAppStore((s) => s.watchlist);
  const toggleWatchlist = useAppStore((s) => s.toggleWatchlist);
  const openTrailer = useAppStore((s) => s.openTrailer);
  const { navigate } = useRouter();

  const [heroIdx, setHeroIdx] = useState(0);

  const featuredMovies = useMemo(() => movies.slice(0, 5), [movies]);
  const heroMovie = featuredMovies[heroIdx % Math.max(1, featuredMovies.length)] ?? movies[0];
  const isHeroSaved = heroMovie ? watchlist.some((w) => w.movieId === heroMovie.id) : false;

  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? rooms[0];

  const votedCount = useMemo(() => {
    if (!activeRoom) return 0;
    const votedUsers = new Set(activeRoom.votes.map((v) => v.userId));
    return Math.min(activeRoom.participants.length, Math.max(votedUsers.size, 0));
  }, [activeRoom]);

  const totalParticipants = activeRoom?.participants.length ?? 0;
  const progressPct =
    totalParticipants > 0 ? Math.round((votedCount / totalParticipants) * 100) : 0;

  const roomPreviewMovies = useMemo(() => {
    if (!activeRoom) return [];
    const fromDeck = activeRoom.candidateMovieIds
      .slice(0, 2)
      .map((id) => movies.find((m) => m.id === id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));
    return fromDeck.length > 0 ? fromDeck : movies.slice(0, 2);
  }, [activeRoom, movies]);

  const spotlightRow = useMemo(() => movies.slice(1, 5), [movies]);

  const collections = useMemo(
    () =>
      [
        {
          id: 'for_the_gang',
          title: 'Built for the group',
          items: movies.filter((m) => m.collections.includes('for_the_gang')),
        },
        {
          id: 'for_you',
          title: 'Picked for your taste',
          items: movies.filter((m) => m.collections.includes('for_you')),
        },
        {
          id: 'hidden_gems',
          title: 'Late-night discoveries',
          items: movies.filter((m) => m.collections.includes('hidden_gems')),
        },
        {
          id: 'quick',
          title: 'Under two hours',
          items: movies.filter((m) => m.collections.includes('quick')),
        },
      ].filter((c) => c.items.length > 0),
    [movies]
  );

  const cycleHero = (delta: number) => {
    if (featuredMovies.length === 0) return;
    setHeroIdx((prev) => (prev + delta + featuredMovies.length) % featuredMovies.length);
  };

  if (!heroMovie) {
    return (
      <div className="w-full min-h-[78dvh] pt-24 px-5 sm:px-8 lg:px-12 space-y-10" aria-busy={isLoadingCatalog}>
        <div className="rounded-3xl bg-zinc-900/70 border border-white/10 min-h-[54dvh] p-8 sm:p-12 flex flex-col justify-end gap-4">
          {isLoadingCatalog ? (
            <>
              <div className="h-4 w-36 rounded-full bg-white/10" />
              <div className="h-14 w-96 max-w-full rounded-xl bg-white/10" />
              <div className="h-4 w-[460px] max-w-full rounded-lg bg-white/8" />
              <div className="flex gap-3 pt-2">
                <div className="h-11 w-40 rounded-full bg-white/12" />
                <div className="h-11 w-32 rounded-full bg-white/8" />
              </div>
            </>
          ) : (
            <div className="max-w-md space-y-4">
              <h1 className="font-display italic text-4xl font-semibold text-[#F5F2EB] text-balance">
                The screening room is offline.
              </h1>
              <p className="text-sm text-zinc-400 text-pretty">
                Could not load films from the WatchuWatchin backend at localhost:8000. Start the API server and retry.
              </p>
              <GlassButton variant="pearl" onClick={() => void refreshCatalog()}>
                <RefreshCw className="size-4" />
                Retry connection
              </GlassButton>
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="aspect-[16/10] rounded-2xl bg-zinc-900/70 border border-white/10"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-12">
      {/* FULL-BLEED EDGE-TO-EDGE CINEMASCOPE HERO */}
      <section
        aria-label="Featured screening"
        className="relative w-full min-h-[76dvh] lg:min-h-[82dvh] flex flex-col justify-end overflow-hidden"
      >
        {/* Full-bleed film still */}
        <AnimatePresence mode="wait">
          <motion.div
            key={heroMovie.id}
            initial={{ opacity: 0.4, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0.4 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="absolute inset-0"
          >
            <CinemaArtwork movie={heroMovie} priority className="w-full h-full" />
          </motion.div>
        </AnimatePresence>

        {/* Seamless theatrical edge vignettes melting into #08080A */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, rgba(8,8,10,0.94) 0%, rgba(8,8,10,0.62) 42%, rgba(8,8,10,0.18) 100%)',
          }}
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(8,8,10,0.58) 0%, rgba(8,8,10,0.05) 36%, rgba(8,8,10,0.65) 78%, #08080A 100%)',
          }}
        />

        {/* Foreground Content Grid */}
        <div className="relative z-10 w-full max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-12 pt-28 pb-10 lg:pb-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          {/* Left: Editorial Film Billing */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300 tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-mono-code font-medium text-[#D4A853]">
                <Star className="size-3.5 fill-[#D4A853] text-[#D4A853]" />
                {heroMovie.rating.toFixed(1)}
              </span>
              <span className="text-zinc-500">/</span>
              <span>{heroMovie.year}</span>
              <span className="text-zinc-500">/</span>
              <span>{formatRuntime(heroMovie.runtimeMinutes)}</span>
              {heroMovie.genres.slice(0, 3).map((genre) => (
                <span
                  key={genre}
                  className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/15 text-[11px] text-[#F5F2EB]"
                >
                  {genre}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={() => navigate(`/movies/${heroMovie.id}`)}
              className="text-left block group cursor-pointer"
            >
              <h1 className="font-display italic text-5xl sm:text-6xl lg:text-[78px] font-semibold text-[#F5F2EB] text-balance leading-[0.96] group-hover:text-white transition-colors duration-150">
                {heroMovie.title}
              </h1>
            </button>

            <p className="text-sm sm:text-base text-zinc-300 text-pretty leading-relaxed max-w-xl line-clamp-3">
              {heroMovie.synopsis}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <GlassButton
                variant="pearl"
                size="lg"
                onClick={() =>
                  navigate(activeRoom ? `/rooms/${activeRoom.id}/swipe` : '/rooms/create')
                }
              >
                <Users className="size-4" />
                Swipe with friends
              </GlassButton>
              <GlassButton
                variant="clear"
                size="lg"
                onClick={() => openTrailer(heroMovie.id)}
              >
                <Play className="size-4 translate-x-[1px]" />
                Watch preview
              </GlassButton>
              <GlassButton
                variant="clear"
                size="icon"
                onClick={() => void toggleWatchlist(heroMovie.id)}
                aria-label={
                  isHeroSaved
                    ? `Remove ${heroMovie.title} from watchlist`
                    : `Save ${heroMovie.title} to watchlist`
                }
                aria-pressed={isHeroSaved}
                className={isHeroSaved ? 'border-emerald-400/50 text-emerald-300' : ''}
              >
                {isHeroSaved ? <Check className="size-4" /> : <Bookmark className="size-4" />}
              </GlassButton>
            </div>

            {/* Film Reel Switcher */}
            {featuredMovies.length > 1 && (
              <div className="pt-4 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => cycleHero(-1)}
                  className="size-8 rounded-full glass-clear flex items-center justify-center text-zinc-300 hover:text-white transition-colors duration-150 cursor-pointer"
                  aria-label="Previous featured film"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <div className="flex items-center gap-1.5">
                  {featuredMovies.map((m, idx) => {
                    const active = idx === heroIdx % featuredMovies.length;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setHeroIdx(idx)}
                        aria-label={`Show ${m.title}`}
                        className={`h-1 rounded-full transition-all duration-150 cursor-pointer ${
                          active ? 'w-8 bg-[#D4A853]' : 'w-3 bg-white/25 hover:bg-white/45'
                        }`}
                      />
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => cycleHero(1)}
                  className="size-8 rounded-full glass-clear flex items-center justify-center text-zinc-300 hover:text-white transition-colors duration-150 cursor-pointer"
                  aria-label="Next featured film"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            )}
          </div>

          {/* Right: Floating Screening Room Card */}
          <div className="lg:col-span-5 xl:col-span-4 w-full">
            {activeRoom ? (
              <aside
                aria-label="Active movie night room"
                className="glass-frosted rounded-3xl p-5 sm:p-6 space-y-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#D4A853]">Active screening room</p>
                    <button
                      type="button"
                      onClick={() => navigate(`/rooms/${activeRoom.id}`)}
                      className="font-display italic text-3xl font-semibold text-[#F5F2EB] leading-tight hover:text-white truncate block cursor-pointer mt-0.5"
                    >
                      {activeRoom.name}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/rooms/${activeRoom.id}`)}
                    className="px-3 py-1 rounded-full glass-pill-active text-xs font-mono-code text-[#F5F2EB] shrink-0 cursor-pointer"
                  >
                    {activeRoom.code}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center -space-x-2">
                    {activeRoom.participants.slice(0, 4).map((member) => (
                      <ParticipantAvatar
                        key={member.id}
                        initials={member.initials}
                        name={member.name}
                        tone={member.avatarTone}
                        isOnline={member.isOnline}
                        isHost={member.isHost}
                        size="sm"
                      />
                    ))}
                  </div>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    {votedCount} of {totalParticipants} voted
                  </span>
                </div>

                <div
                  className="h-1.5 rounded-full bg-white/10 overflow-hidden"
                  role="progressbar"
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full w-full rounded-full bg-[#D4A853] origin-left transition-transform duration-200 ease-out"
                    style={{ transform: `scaleX(${Math.max(progressPct, 10) / 100})` }}
                  />
                </div>

                <div className="border-t border-white/10 pt-3 divide-y divide-white/10">
                  {roomPreviewMovies.map((candidate) => {
                    const isMatched = activeRoom.matches.some(
                      (m) => m.movieId === candidate.id && m.status !== 'revoked'
                    );
                    return (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => navigate(`/movies/${candidate.id}`)}
                        className="w-full py-2.5 first:pt-0 last:pb-0 flex items-center gap-3 text-left group cursor-pointer"
                      >
                        <CinemaArtwork
                          movie={candidate}
                          className="w-20 h-12 rounded-xl shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-display text-lg font-semibold text-[#F5F2EB] truncate group-hover:text-white">
                            {candidate.title}
                          </p>
                          <p className="text-xs text-zinc-400 truncate">
                            {candidate.genres.slice(0, 2).join(', ')}
                          </p>
                        </div>
                        {isMatched && (
                          <span className="size-5 rounded-full bg-emerald-400/20 border border-emerald-400/50 text-emerald-300 flex items-center justify-center shrink-0">
                            <Check className="size-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <GlassButton
                  variant="pearl"
                  size="md"
                  className="w-full"
                  onClick={() => navigate(`/rooms/${activeRoom.id}/swipe`)}
                >
                  <Play className="size-4 translate-x-[1px]" />
                  Resume voting
                </GlassButton>
              </aside>
            ) : (
              <aside className="glass-frosted rounded-3xl p-6 space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[#D4A853]">Multiplayer movie night</p>
                  <h2 className="font-display italic text-3xl font-semibold text-[#F5F2EB] text-balance leading-tight">
                    Stop debating. Start screening.
                  </h2>
                  <p className="text-sm text-zinc-400 text-pretty leading-relaxed">
                    Open a private room, drop an invite link in the group chat, and swipe until
                    everyone agrees on tonight&apos;s film.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5">
                  <GlassButton
                    variant="pearl"
                    size="md"
                    className="w-full"
                    onClick={() => navigate('/rooms/create')}
                  >
                    <Plus className="size-4" />
                    Create a movie room
                  </GlassButton>
                  <GlassButton
                    variant="clear"
                    size="md"
                    className="w-full"
                    onClick={() => navigate('/rooms/join')}
                  >
                    Join with invite token
                  </GlassButton>
                </div>
              </aside>
            )}
          </div>
        </div>
      </section>

      {/* FULL-WIDTH EDITORIAL CINEMA RAILS */}
      <div className="w-full max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-12 space-y-12">
        {/* Primary 4-Column Widescreen Spotlight Row */}
        <section aria-label="Now showing" className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display italic text-3xl sm:text-4xl font-semibold text-[#F5F2EB] text-balance">
              Now showing
            </h2>
            <button
              type="button"
              onClick={() => navigate('/search')}
              className="text-xs font-medium text-zinc-400 hover:text-[#F5F2EB] transition-colors duration-150 cursor-pointer"
            >
              Browse full catalog
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {spotlightRow.map((movie) => (
              <MovieCard key={movie.id} movie={movie} variant="landscape" priority />
            ))}
          </div>
        </section>

        {/* Curated Collections */}
        {collections.map((collection) => (
          <section key={collection.id} aria-label={collection.title} className="space-y-4">
            <div className="flex items-end justify-between gap-4">
              <h2 className="font-display italic text-3xl sm:text-4xl font-semibold text-[#F5F2EB] text-balance">
                {collection.title}
              </h2>
              <button
                type="button"
                onClick={() => navigate('/search')}
                className="text-xs font-medium text-zinc-400 hover:text-[#F5F2EB] transition-colors duration-150 cursor-pointer"
              >
                Explore all
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {collection.items.slice(0, 4).map((movie) => (
                <MovieCard
                  key={`${collection.id}-${movie.id}`}
                  movie={movie}
                  variant="landscape"
                  showExplanation={collection.id === 'for_you'}
                />
              ))}
            </div>
          </section>
        ))}

        {/* Clean Cinema Footer */}
        <footer className="pt-8 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-400">
          <div className="flex items-center gap-3">
            <span className="font-display italic text-xl font-semibold text-[#F5F2EB]">ww.</span>
            <span>Less yapping. More watching.</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => navigate('/landing')}
              className="hover:text-[#F5F2EB] transition-colors duration-150 cursor-pointer"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => navigate('/roulette')}
              className="hover:text-[#F5F2EB] transition-colors duration-150 cursor-pointer"
            >
              Roulette
            </button>
            <button
              type="button"
              onClick={() => navigate('/taste')}
              className="hover:text-[#F5F2EB] transition-colors duration-150 cursor-pointer"
            >
              Taste DNA
            </button>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="hover:text-[#F5F2EB] transition-colors duration-150 cursor-pointer"
            >
              Settings
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
