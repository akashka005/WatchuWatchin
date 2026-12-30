import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'framer-motion';
import {
  ArrowLeft,
  Check,
  Heart,
  Info,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { formatRuntime } from '../lib/engine/matching';
import { spatialSpring } from '../lib/motion/tokens';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import type { Movie, VoteDecision } from '../types';
import {
  EmptyState,
  GlassButton,
  GlassPanel,
  ParticipantAvatar,
} from '../components/glass/GlassPrimitives';
import { CinemaArtwork } from '../components/movies/CinemaArtwork';

export const SwipeArenaPage: React.FC<{ roomId: string }> = ({ roomId }) => {
  const rooms = useAppStore((s) => s.rooms);
  const movies = useAppStore((s) => s.movies);
  const user = useAppStore((s) => s.user);
  const fetchRoomSnapshot = useAppStore((s) => s.fetchRoomSnapshot);
  const connectRoomSocket = useAppStore((s) => s.connectRoomSocket);
  const submitVote = useAppStore((s) => s.submitVote);
  const undoLastVote = useAppStore((s) => s.undoLastVote);
  const pendingMatchReveal = useAppStore((s) => s.pendingMatchReveal);
  const dismissMatchReveal = useAppStore((s) => s.dismissMatchReveal);
  const finalizeSelection = useAppStore((s) => s.finalizeSelection);
  const { navigate } = useRouter();

  useEffect(() => {
    void fetchRoomSnapshot(roomId);
    connectRoomSocket(roomId);
  }, [roomId, fetchRoomSnapshot, connectRoomSocket]);

  const room = rooms.find((r) => r.id === roomId) ?? rooms[0];
  const [submittingMovieId, setSubmittingMovieId] = useState<string | null>(null);
  const [exitDirection, setExitDirection] = useState<'left' | 'right' | null>(null);

  const myVotedIds = useMemo(() => {
    if (!room) return new Set<string>();
    return new Set(
      room.votes
        .filter((v) => v.userId === user.id && v.roundId === room.roundId)
        .map((v) => v.movieId)
    );
  }, [room, user.id]);

  const remainingMovies = useMemo(() => {
    if (!room) return [];
    return room.candidateMovieIds
      .filter((id) => !myVotedIds.has(id))
      .map((id) => movies.find((m) => m.id === id))
      .filter((m): m is Movie => Boolean(m));
  }, [room, myVotedIds, movies]);

  const activeMovie = remainingMovies[0];
  const totalDeck = room?.candidateMovieIds.length ?? 0;
  const completedCount = Math.min(totalDeck, myVotedIds.size);
  const progressPct = totalDeck > 0 ? Math.round((completedCount / totalDeck) * 100) : 0;

  const eligibleMatches = useMemo(
    () => (room ? room.matches.filter((m) => m.status !== 'revoked') : []),
    [room]
  );

  const isHost = Boolean(
    room?.participants.find((p) => p.id === user.id)?.isHost
  );

  const handleVote = useCallback(
    (decision: VoteDecision) => {
      if (!room || !activeMovie || submittingMovieId === activeMovie.id) return;
      setSubmittingMovieId(activeMovie.id);
      setExitDirection(decision === 'like' ? 'right' : 'left');

      const idemKey = `${room.roundId}:${activeMovie.id}:${user.id}:${decision}`;
      window.setTimeout(() => {
        void submitVote(room.id, activeMovie.id, decision, idemKey).finally(() => {
          setSubmittingMovieId(null);
          setExitDirection(null);
        });
      }, 150);
    },
    [room, activeMovie, submittingMovieId, user.id, submitVote]
  );

  // Keyboard shortcuts (Left: pass, Right: like, Enter: details, Backspace: undo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (pendingMatchReveal) {
        if (e.key === 'Escape') dismissMatchReveal();
        return;
      }
      if (!activeMovie) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleVote('pass');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleVote('like');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        navigate(`/movies/${activeMovie.id}`);
      } else if (e.key === 'Backspace' && room) {
        e.preventDefault();
        undoLastVote(room.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMovie, handleVote, navigate, pendingMatchReveal, dismissMatchReveal, room, undoLastVote]);

  if (!room) {
    return (
      <EmptyState
        headline="This ain't in the script."
        description="Room not found."
        actionLabel="Back to rooms"
        onAction={() => navigate('/rooms')}
      />
    );
  }

  const revealedMovie = pendingMatchReveal
    ? movies.find((m) => m.id === pendingMatchReveal.movieId)
    : null;

  return (
    <div className="relative flex flex-col items-center space-y-5">
      {/* Top Arena Header Bar */}
      <div className="w-full flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(`/rooms/${room.id}`)}
            className="w-9 h-9 rounded-full glass-clear flex items-center justify-center text-white hover:bg-white/20 cursor-pointer"
            aria-label="Back to room lobby"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-medium text-white leading-tight">
              {room.name}
            </h1>
            <p className="text-xs text-white/75 tabular-nums">
              {completedCount} of {totalDeck} swiped · {room.consensus.mode} rule
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center -space-x-2">
            {room.participants.slice(0, 4).map((p) => (
              <ParticipantAvatar
                key={p.id}
                initials={p.initials}
                name={p.name}
                tone={p.avatarTone}
                isOnline={p.isOnline}
                size="sm"
              />
            ))}
          </div>

          <GlassButton
            variant="clear"
            size="sm"
            onClick={() => navigate(`/rooms/${room.id}/matches`)}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Matches ({eligibleMatches.length})
          </GlassButton>
        </div>
      </div>

      {/* Slim Voting Progress Bar (compositor scaleX) */}
      <div className="w-full max-w-md flex items-center gap-3">
        <div className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full w-full rounded-full bg-zinc-100 origin-left transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
        <span className="text-xs text-zinc-300 tabular-nums font-mono-code">
          {progressPct}%
        </span>
      </div>

      {/* Stacked Swipe Deck */}
      <div
        className={`relative w-full max-w-[440px] h-[430px] sm:h-[465px] transition-all duration-500 ${
          pendingMatchReveal ? 'scale-95 opacity-25 pointer-events-none' : ''
        }`}
      >
        {remainingMovies.length === 0 ? (
          <GlassPanel
            level="frosted"
            className="w-full h-full flex flex-col items-center justify-center text-center p-8"
          >
            <h2 className="text-xl font-medium text-white">
              {eligibleMatches.length > 0 ? 'Deck complete.' : 'Well, that was awkward.'}
            </h2>
            <p className="text-sm text-white/75 mt-2 max-w-xs">
              {eligibleMatches.length > 0
                ? `You finished voting and found ${eligibleMatches.length} mutual ${
                    eligibleMatches.length === 1 ? 'match' : 'matches'
                  }.`
                : 'No mutual matches yet in this round. Try Roulette or review your votes.'}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2.5">
              {eligibleMatches.length > 0 ? (
                <GlassButton
                  variant="pearl"
                  onClick={() => navigate(`/rooms/${room.id}/matches`)}
                >
                  View matches ({eligibleMatches.length})
                </GlassButton>
              ) : (
                <GlassButton variant="pearl" onClick={() => navigate('/roulette')}>
                  Screw it, surprise us.
                </GlassButton>
              )}
              <GlassButton variant="clear" onClick={() => undoLastVote(room.id)}>
                <RotateCcw className="w-4 h-4" />
                Undo last
              </GlassButton>
            </div>
          </GlassPanel>
        ) : (
          <AnimatePresence>
            {remainingMovies
              .slice(0, 3)
              .reverse()
              .map((movie, reversedIdx, arr) => {
                const depth = arr.length - 1 - reversedIdx;
                const isTop = depth === 0;
                return (
                  <SwipeMovieCard
                    key={movie.id}
                    movie={movie}
                    depth={depth}
                    isTop={isTop}
                    exitDirection={isTop ? exitDirection : null}
                    onVote={handleVote}
                    onOpenDetails={() => navigate(`/movies/${movie.id}`)}
                  />
                );
              })}
          </AnimatePresence>
        )}
      </div>

      {/* Accessible Vote Controls */}
      {remainingMovies.length > 0 && (
        <div className="flex flex-col items-center gap-2.5">
          <div className="flex items-center gap-3 sm:gap-4">
            <GlassButton
              variant="clear"
              size="icon"
              onClick={() => undoLastVote(room.id)}
              disabled={completedCount === 0}
              aria-label="Undo last vote"
              title="Undo (Backspace)"
            >
              <RotateCcw className="w-4 h-4" />
            </GlassButton>

            <GlassButton
              variant="pass"
              size="lg"
              onClick={() => handleVote('pass')}
              disabled={Boolean(submittingMovieId)}
              aria-label={`Pass on ${activeMovie.title}`}
            >
              <X className="w-4 h-4" />
              Hell nah.
            </GlassButton>

            <GlassButton
              variant="match"
              size="lg"
              onClick={() => handleVote('like')}
              disabled={Boolean(submittingMovieId)}
              aria-label={`Like ${activeMovie.title}`}
            >
              <Heart className="w-4 h-4" />
              I&apos;m down.
            </GlassButton>

            <GlassButton
              variant="clear"
              size="icon"
              onClick={() => navigate(`/movies/${activeMovie.id}`)}
              aria-label={`View details for ${activeMovie.title}`}
              title="Details (Enter)"
            >
              <Info className="w-4 h-4" />
            </GlassButton>
          </div>
          <p className="text-[11px] text-white/65 hidden sm:block">
            Drag card or press ← Pass · → Like · Enter Details · Backspace Undo
          </p>
        </div>
      )}

      {/* CINEMATIC MATCH REVEAL OVERLAY */}
      <AnimatePresence>
        {pendingMatchReveal && revealedMovie && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/52 backdrop-blur-xl"
            role="dialog"
            aria-modal="true"
            aria-label="Mutual match confirmed"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={spatialSpring}
              className="glass-dense rounded-[32px] max-w-lg w-full overflow-hidden text-center"
            >
              <div className="relative h-60 sm:h-64 overflow-hidden">
                <CinemaArtwork movie={revealedMovie} priority className="w-full h-full" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/25 to-transparent" />

                {/* Converging participant avatars */}
                <motion.div
                  initial={{ scale: 1.25, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.16, duration: 0.45 }}
                  className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center -space-x-2"
                >
                  {room.participants.slice(0, 4).map((p) => (
                    <ParticipantAvatar
                      key={p.id}
                      initials={p.initials}
                      name={p.name}
                      tone={p.avatarTone}
                      size="sm"
                    />
                  ))}
                </motion.div>

                <div className="absolute inset-x-0 bottom-0 p-5 text-left">
                  <p className="text-xs font-medium text-[#C8E4CD] flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    {pendingMatchReveal.agreementCount} of {pendingMatchReveal.eligibleCount} agreed
                  </p>
                  <h3 className="text-2xl font-semibold text-white mt-0.5">
                    {revealedMovie.title}
                  </h3>
                  <p className="text-xs text-white/80">
                    {revealedMovie.genres.slice(0, 2).join(' · ')} ·{' '}
                    {formatRuntime(revealedMovie.runtimeMinutes)}
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-white">
                    THE GANG FINALLY AGREES?!
                  </h2>
                  <p className="text-sm text-white/75 mt-1">Took y&apos;all long enough.</p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {isHost && (
                    <GlassButton
                      variant="pearl"
                      onClick={() => {
                        void finalizeSelection(room.id, revealedMovie.id).then((ok) => {
                          if (ok) navigate(`/rooms/${room.id}/selection`);
                        });
                      }}
                    >
                      Select this movie
                    </GlassButton>
                  )}
                  <GlassButton
                    variant="clear"
                    onClick={() => {
                      dismissMatchReveal();
                      navigate(`/rooms/${room.id}/matches`);
                    }}
                  >
                    View matches
                  </GlassButton>
                  <GlassButton
                    variant="clear"
                    onClick={() => {
                      dismissMatchReveal();
                      navigate(`/movies/${revealedMovie.id}`);
                    }}
                  >
                    View movie
                  </GlassButton>
                  <GlassButton variant="ghost" onClick={dismissMatchReveal}>
                    Keep swiping
                  </GlassButton>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface SwipeMovieCardProps {
  movie: Movie;
  depth: number;
  isTop: boolean;
  exitDirection: 'left' | 'right' | null;
  onVote: (decision: VoteDecision) => void;
  onOpenDetails: () => void;
}

const SwipeMovieCard: React.FC<SwipeMovieCardProps> = ({
  movie,
  depth,
  isTop,
  exitDirection,
  onVote,
  onOpenDetails,
}) => {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 0, 220], [-11, 0, 11]);
  const likeOpacity = useTransform(x, [35, 115], [0, 1]);
  const passOpacity = useTransform(x, [-115, -35], [1, 0]);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const threshold = 105;
    if (info.offset.x > threshold || info.velocity.x > 550) {
      onVote('like');
    } else if (info.offset.x < -threshold || info.velocity.x < -550) {
      onVote('pass');
    }
  };

  return (
    <motion.div
      style={{
        x: isTop ? x : 0,
        rotate: isTop ? rotate : 0,
        zIndex: 10 - depth,
      }}
      initial={{ scale: 0.94 - depth * 0.04, y: depth * 14, opacity: 1 - depth * 0.2 }}
      animate={{
        scale: 1 - depth * 0.045,
        y: depth * 14,
        opacity: 1 - depth * 0.24,
        x:
          exitDirection === 'right'
            ? 380
            : exitDirection === 'left'
            ? -380
            : 0,
      }}
      exit={{
        x: exitDirection === 'right' ? 420 : -420,
        opacity: 0,
        transition: { duration: 0.22 },
      }}
      transition={spatialSpring}
      drag={isTop ? 'x' : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      onDragEnd={isTop ? handleDragEnd : undefined}
      className={`absolute inset-0 rounded-[28px] overflow-hidden border border-white/38 shadow-[0_18px_46px_rgba(20,24,22,0.22)] select-none ${
        isTop ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
      }`}
    >
      <CinemaArtwork movie={movie} priority={isTop} className="w-full h-full" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/28 to-black/10" />

      {/* LIKE stamp */}
      {isTop && (
        <motion.div
          style={{ opacity: likeOpacity }}
          className="absolute top-5 left-5 px-4 py-1.5 rounded-full bg-emerald-400 text-zinc-950 text-xs font-semibold border border-emerald-200/60 pointer-events-none"
        >
          I&apos;m down.
        </motion.div>
      )}

      {/* PASS stamp */}
      {isTop && (
        <motion.div
          style={{ opacity: passOpacity }}
          className="absolute top-5 right-5 px-4 py-1.5 rounded-full bg-rose-400 text-zinc-950 text-xs font-semibold border border-rose-200/60 pointer-events-none"
        >
          Hell nah.
        </motion.div>
      )}

      {/* Translucent metadata overlay */}
      <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-300">
          <span>{movie.genres.slice(0, 2).join(' · ')}</span>
          <span className="tabular-nums font-mono-code text-amber-300">
            {movie.year} · {formatRuntime(movie.runtimeMinutes)} · ★ {movie.rating.toFixed(1)}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenDetails}
          className="text-left block cursor-pointer"
        >
          <h2 className="font-display italic text-3xl sm:text-4xl font-semibold text-white text-balance leading-tight">
            {movie.title}
          </h2>
        </button>

        <p className="text-xs sm:text-sm text-white/85 line-clamp-2 leading-relaxed">
          {movie.synopsis}
        </p>

        <p className="text-[11px] text-white/65 pt-0.5">
          Directed by {movie.director} · {movie.language}
        </p>
      </div>
    </motion.div>
  );
};
