import React, { useEffect } from 'react';
import {
  ArrowLeft,
  Check,
  Clapperboard,
  ExternalLink,
  Eye,
  Share2,
  Ticket,
} from 'lucide-react';
import { formatRuntime } from '../lib/engine/matching';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import {
  EmptyState,
  GlassButton,
  GlassPanel,
  ParticipantAvatar,
} from '../components/glass/GlassPrimitives';
import { CinemaArtwork } from '../components/movies/CinemaArtwork';

export const MatchesGalleryPage: React.FC<{ roomId?: string }> = ({ roomId }) => {
  const rooms = useAppStore((s) => s.rooms);
  const activeRoomId = useAppStore((s) => s.activeRoomId);
  const movies = useAppStore((s) => s.movies);
  const user = useAppStore((s) => s.user);
  const fetchRoomSnapshot = useAppStore((s) => s.fetchRoomSnapshot);
  const finalizeSelection = useAppStore((s) => s.finalizeSelection);
  const { navigate } = useRouter();

  const targetId = roomId ?? activeRoomId;
  useEffect(() => {
    if (targetId) void fetchRoomSnapshot(targetId);
  }, [targetId, fetchRoomSnapshot]);

  const room = rooms.find((r) => r.id === targetId) ?? rooms[0];
  if (!room) {
    return (
      <EmptyState
        headline="Summon the homies."
        description="Join or create a room to start matching movies together."
        actionLabel="Create a room"
        onAction={() => navigate('/rooms/create')}
      />
    );
  }

  const eligible = room.matches.filter((m) => m.status !== 'revoked');
  const isHost = Boolean(room.participants.find((p) => p.id === user.id)?.isHost);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-white/75">{room.name} · {room.code}</p>
          <h1 className="text-2xl sm:text-[28px] font-medium text-white tracking-[-0.02em] mt-0.5">
            Group matches
          </h1>
          <p className="text-sm text-white/75 mt-1">
            Only mutual matches are shown — individual private votes stay hidden.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {room.selectedMovieId && (
            <GlassButton
              variant="pearl"
              onClick={() => navigate(`/rooms/${room.id}/selection`)}
            >
              <Ticket className="w-4 h-4" />
              View cinema ticket
            </GlassButton>
          )}
          <GlassButton
            variant="clear"
            onClick={() => navigate(`/rooms/${room.id}/swipe`)}
          >
            <Clapperboard className="w-4 h-4" />
            Keep swiping
          </GlassButton>
        </div>
      </div>

      {eligible.length === 0 ? (
        <EmptyState
          headline="Well, that was awkward."
          description="Nobody has matched on a film yet. Jump back into the swipe deck or spin Movie Roulette."
          actionLabel="Open swipe arena"
          onAction={() => navigate(`/rooms/${room.id}/swipe`)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {eligible.map((match) => {
            const movie = movies.find((m) => m.id === match.movieId);
            if (!movie) return null;
            const isSelected = room.selectedMovieId === movie.id;

            return (
              <GlassPanel
                key={movie.id}
                level="frosted"
                className="p-0 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => navigate(`/movies/${movie.id}`)}
                    className="relative aspect-[16/10] w-full block overflow-hidden cursor-pointer group"
                  >
                    <CinemaArtwork
                      movie={movie}
                      className="w-full h-full"
                      imgClassName="group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 text-left">
                      <p className="text-xs font-medium text-[#C8E4CD]">
                        {match.agreementCount} of {match.eligibleCount} agreed
                        {isSelected ? ' · Selected' : ''}
                      </p>
                      <h2 className="text-lg font-medium text-white truncate">
                        {movie.title}
                      </h2>
                    </div>
                  </button>

                  <div className="p-4 space-y-2.5">
                    <p className="text-xs text-white/75">
                      {movie.genres.slice(0, 2).join(' · ')} ·{' '}
                      {formatRuntime(movie.runtimeMinutes)} · {movie.year}
                    </p>
                    <p className="text-xs text-white/80 line-clamp-2 leading-relaxed">
                      {movie.recommendationBasis}
                    </p>
                    <p className="text-[11px] text-white/65">
                      Available on {movie.providers.map((p) => p.name).join(', ')}
                    </p>
                  </div>
                </div>

                <div className="px-4 pb-4 flex items-center justify-between gap-2">
                  {isHost ? (
                    <GlassButton
                      variant={isSelected ? 'match' : 'pearl'}
                      size="sm"
                      className="flex-1"
                      onClick={() => {
                        if (isSelected) {
                          navigate(`/rooms/${room.id}/selection`);
                          return;
                        }
                        void finalizeSelection(room.id, movie.id).then((ok) => {
                          if (ok) navigate(`/rooms/${room.id}/selection`);
                        });
                      }}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {isSelected ? 'View ticket' : 'Select for movie night'}
                    </GlassButton>
                  ) : (
                    <GlassButton
                      variant="clear"
                      size="sm"
                      className="flex-1"
                      onClick={() => navigate(`/movies/${movie.id}`)}
                    >
                      Open dossier
                    </GlassButton>
                  )}
                </div>
              </GlassPanel>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const MovieNightTicketPage: React.FC<{ roomId: string }> = ({ roomId }) => {
  const room = useAppStore((s) => s.rooms.find((r) => r.id === roomId));
  const movies = useAppStore((s) => s.movies);
  const toggleWatched = useAppStore((s) => s.toggleWatched);
  const pushToast = useAppStore((s) => s.pushToast);
  const { navigate } = useRouter();

  const movie = room?.selectedMovieId
    ? movies.find((m) => m.id === room.selectedMovieId)
    : undefined;

  if (!room || !movie) {
    return (
      <div className="py-12">
        <EmptyState
          headline="No film locked in yet."
          description="Select a mutual match from the matches gallery to print your digital cinema ticket."
          actionLabel="View matches"
          onAction={() => navigate(room ? `/rooms/${room.id}/matches` : '/matches')}
        />
      </div>
    );
  }

  const handleShare = async () => {
    const text = `It's movie night with ${room.name}: ${movie.title} (${movie.year}) via ww.`;
    try {
      await navigator.clipboard.writeText(text);
      pushToast('Copied movie night ticket summary', 'match');
    } catch {
      pushToast(text);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 py-2">
      <button
        type="button"
        onClick={() => navigate(`/rooms/${room.id}/matches`)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to matches
      </button>

      {/* Digital Cinema Ticket */}
      <article
        aria-label="Digital cinema ticket"
        className="glass-dense rounded-[32px] overflow-hidden border border-white/45 shadow-[0_24px_60px_rgba(24,28,26,0.25)]"
      >
        {/* Upper film still */}
        <div className="relative h-64 sm:h-72">
          <CinemaArtwork movie={movie} priority className="w-full h-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
          <div className="absolute top-5 left-6 right-6 flex items-center justify-between">
            <span className="text-[11px] font-mono-code tracking-[0.16em] uppercase text-white/85">
              {room.name}
            </span>
            <span className="px-3 py-1 rounded-full bg-[#A8C5AE] text-[#1f2921] text-[11px] font-semibold">
              Movie selected
            </span>
          </div>
          <div className="absolute inset-x-0 bottom-0 p-6">
            <p className="text-xs text-white/80">
              {movie.genres.slice(0, 2).join(' · ')} · {formatRuntime(movie.runtimeMinutes)} ·{' '}
              {movie.year}
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-[-0.02em] mt-1">
              {movie.title}
            </h1>
          </div>
        </div>

        {/* Ticket tear perforation line */}
        <div className="relative flex items-center px-6">
          <div className="w-full border-t border-dashed border-white/30" />
        </div>

        {/* Lower stub */}
        <div className="p-6 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs text-white/70">
                {room.participants.length} participants · It&apos;s movie night
              </p>
              <div className="flex items-center gap-2">
                {room.participants.map((p) => (
                  <ParticipantAvatar
                    key={p.id}
                    initials={p.initials}
                    name={p.name}
                    tone={p.avatarTone}
                    size="sm"
                  />
                ))}
              </div>
            </div>

            <div className="text-left sm:text-right">
              <p className="text-2xl font-semibold tracking-[-0.04em] text-white leading-none">
                ww.
              </p>
              <p className="text-xs text-white/75 mt-1">Admit the gang.</p>
            </div>
          </div>

          {/* Official Streaming Providers */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-white/80">Official watch providers</p>
            <div className="flex flex-wrap gap-2">
              {movie.providers.map((provider) => (
                <a
                  key={provider.id}
                  href={provider.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/12 hover:bg-white/22 border border-white/28 text-xs font-medium text-white transition-colors"
                >
                  {provider.name}
                  <span className="text-white/65 capitalize">({provider.type})</span>
                  <ExternalLink className="w-3.5 h-3.5 text-white/75" />
                </a>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-white/18 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <GlassButton variant="pearl" onClick={handleShare}>
                <Share2 className="w-4 h-4" />
                Share ticket
              </GlassButton>
              <GlassButton variant="clear" onClick={() => toggleWatched(movie.id)}>
                <Eye className="w-4 h-4" />
                Mark as watched
              </GlassButton>
            </div>
            <span className="text-xs font-mono-code text-white/65">
              CODE {room.code}
            </span>
          </div>
        </div>
      </article>
    </div>
  );
};
