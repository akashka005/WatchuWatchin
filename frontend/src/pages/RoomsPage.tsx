import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  Share2,
  Users,
} from 'lucide-react';
import {
  filterCatalogByRoomPreferences,
  joinRoomSchema,
  roomBasicsSchema,
} from '../lib/engine/matching';
import { useRouter } from '../lib/router/RouterContext';
import { useAppStore } from '../stores/useAppStore';
import type { ConsensusMode, RoomPreferences } from '../types';
import {
  EmptyState,
  GlassButton,
  GlassInput,
  GlassPanel,
  ParticipantAvatar,
} from '../components/glass/GlassPrimitives';

const ALL_GENRES = [
  'Science Fiction',
  'Drama',
  'Romance',
  'Thriller',
  'Adventure',
  'Mystery',
  'Comedy',
];
const ALL_LANGUAGES = ['English', 'French', 'Japanese', 'Swedish', 'Norwegian', 'German', 'Spanish'];
const ALL_PROVIDERS = ['MUBI', 'Netflix', 'Apple TV', 'Criterion Channel', 'Prime Video', 'Hulu'];

/** Deterministic crisp SVG QR matrix generated from invite token */
export const InviteQrGraphic: React.FC<{ value: string }> = ({ value }) => {
  const cells = useMemo(() => {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const grid: boolean[][] = [];
    for (let r = 0; r < 11; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < 11; c++) {
        const isCorner =
          (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
        if (isCorner) {
          row.push(true);
        } else {
          hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
          row.push((hash >>> 0) % 2 === 0);
        }
      }
      grid.push(row);
    }
    return grid;
  }, [value]);

  return (
    <svg
      viewBox="0 0 110 110"
      className="w-28 h-28 rounded-[14px] bg-[#F7F7F5] p-2 shrink-0"
      role="img"
      aria-label={`QR code for invite ${value}`}
    >
      {cells.map((row, r) =>
        row.map((filled, c) =>
          filled ? (
            <rect
              key={`${r}-${c}`}
              x={c * 10 + 1}
              y={r * 10 + 1}
              width={8}
              height={8}
              rx={1.5}
              fill="#343735"
            />
          ) : null
        )
      )}
    </svg>
  );
};

export const RoomsListPage: React.FC = () => {
  const rooms = useAppStore((s) => s.rooms);
  const setActiveRoom = useAppStore((s) => s.setActiveRoom);
  const { navigate } = useRouter();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium text-white tracking-[-0.02em]">
            Movie rooms
          </h1>
          <p className="text-sm text-white/75 mt-1">
            Assemble the gang, swipe independently, and lock in tonight’s film.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <GlassButton variant="clear" onClick={() => navigate('/rooms/join')}>
            <KeyRound className="w-4 h-4" />
            Join by code
          </GlassButton>
          <GlassButton variant="pearl" onClick={() => navigate('/rooms/create')}>
            <Plus className="w-4 h-4" />
            Start a movie night
          </GlassButton>
        </div>
      </div>

      {rooms.length === 0 ? (
        <EmptyState
          headline="Summon the homies."
          description="You don't have any active rooms yet. Create a private cinema room and invite friends."
          actionLabel="Start a movie night"
          onAction={() => navigate('/rooms/create')}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rooms.map((room) => {
            const eligibleMatches = room.matches.filter((m) => m.status !== 'revoked').length;
            return (
              <GlassPanel key={room.id} level="frosted" className="flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-medium text-white">{room.name}</h2>
                      <p className="text-xs text-white/75 mt-0.5">
                        {room.status === 'finalized'
                          ? 'Movie selected'
                          : room.status === 'voting'
                          ? 'Voting in progress'
                          : 'Waiting in lobby'}{' '}
                        · {room.consensus.mode} consensus · {eligibleMatches}{' '}
                        {eligibleMatches === 1 ? 'match' : 'matches'}
                      </p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-white/12 border border-white/30 text-xs font-mono-code text-white">
                      {room.code}
                    </span>
                  </div>

                  {room.description && (
                    <p className="text-xs text-white/78 leading-relaxed">{room.description}</p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    {room.participants.map((p) => (
                      <ParticipantAvatar
                        key={p.id}
                        initials={p.initials}
                        name={p.name}
                        tone={p.avatarTone}
                        isOnline={p.isOnline}
                        isHost={p.isHost}
                        size="sm"
                      />
                    ))}
                    <span className="text-xs text-white/70 ml-1 tabular-nums">
                      {room.participants.length} {room.participants.length === 1 ? 'member' : 'members'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/16">
                  <GlassButton
                    variant="pearl"
                    size="sm"
                    onClick={() => {
                      setActiveRoom(room.id);
                      navigate(
                        room.status === 'finalized'
                          ? `/rooms/${room.id}/selection`
                          : room.status === 'voting'
                          ? `/rooms/${room.id}/swipe`
                          : `/rooms/${room.id}`
                      );
                    }}
                  >
                    {room.status === 'finalized'
                      ? 'View cinema ticket'
                      : room.status === 'voting'
                      ? 'Resume voting'
                      : 'Open lobby'}
                  </GlassButton>
                  <GlassButton
                    variant="clear"
                    size="sm"
                    onClick={() => {
                      setActiveRoom(room.id);
                      navigate(`/rooms/${room.id}`);
                    }}
                  >
                    Lobby
                  </GlassButton>
                  <GlassButton
                    variant="clear"
                    size="sm"
                    onClick={() => {
                      setActiveRoom(room.id);
                      navigate(`/rooms/${room.id}/matches`);
                    }}
                  >
                    Matches ({eligibleMatches})
                  </GlassButton>
                </div>
              </GlassPanel>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const CreateRoomPage: React.FC = () => {
  const movies = useAppStore((s) => s.movies);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const user = useAppStore((s) => s.user);
  const createRoom = useAppStore((s) => s.createRoom);
  const regenerateInvite = useAppStore((s) => s.regenerateInvite);
  const pushToast = useAppStore((s) => s.pushToast);
  const { navigate } = useRouter();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);
  const [allowGuests, setAllowGuests] = useState(true);
  const [nameError, setNameError] = useState<string | undefined>(undefined);

  const [prefs, setPrefs] = useState<RoomPreferences>({
    genres: [],
    languages: [],
    maxRuntimeMinutes: 150,
    yearMin: 2015,
    yearMax: 2026,
    region: 'US',
    providers: [],
    excludedMovieIds: [],
  });

  const [consensusMode, setConsensusMode] = useState<ConsensusMode>('majority');
  const [customThreshold, setCustomThreshold] = useState(2);
  const [createdRoomId, setCreatedRoomId] = useState<string | null>(null);

  const createdRoom = useAppStore((s) => s.rooms.find((r) => r.id === createdRoomId));

  const estimatedDeckSize = useMemo(
    () => filterCatalogByRoomPreferences(movies, prefs).length,
    [movies, prefs]
  );

  const toggleItem = (list: string[], value: string) =>
    list.includes(value) ? list.filter((i) => i !== value) : [...list, value];

  const handleStep1Next = () => {
    const parsed = roomBasicsSchema.safeParse({ name, description });
    if (!parsed.success) {
      setNameError(parsed.error.issues[0]?.message ?? 'Please enter a valid room name.');
      return;
    }
    setNameError(undefined);
    setStep(2);
  };

  const handleCreate = async () => {
    if (creating) return;
    if (!isAuthenticated || user.isGuest) {
      pushToast('Please sign in with an account to create a room', 'pass');
      navigate('/auth/login');
      return;
    }
    setCreating(true);
    const room = await createRoom({
      name,
      description,
      isPrivate,
      allowGuests,
      preferences: prefs,
      consensus: {
        mode: consensusMode,
        customThreshold: consensusMode === 'custom' ? customThreshold : undefined,
      },
    });
    setCreating(false);
    if (!room) return;
    setCreatedRoomId(room.id);
    setStep(4);
  };

  const copyInvite = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      pushToast('Invite link copied to clipboard', 'match');
    } catch {
      pushToast(`Invite code: ${createdRoom?.code ?? ''}`);
    }
  };

  const stepLabels = [
    '1. Assemble the gang',
    '2. Set the vibe',
    '3. Matching rules',
    '4. Invite friends',
  ];

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <button
        type="button"
        onClick={() => navigate('/rooms')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        All rooms
      </button>

      <div>
        <h1 className="text-2xl font-medium text-white tracking-[-0.02em]">
          Create a private cinema room
        </h1>
        <p className="text-xs text-white/75 mt-1">{stepLabels[step - 1]}</p>
      </div>

      {/* Step progress indicator */}
      <div className="grid grid-cols-4 gap-2" aria-label="Room creation progress">
        {[1, 2, 3, 4].map((num) => (
          <div
            key={num}
            className={`h-1.5 rounded-full transition-colors ${
              num <= step ? 'bg-[#F7F7F5]' : 'bg-white/20'
            }`}
          />
        ))}
      </div>

      <GlassPanel level="dense" className="space-y-5 p-6">
        {step === 1 && (
          <>
            <GlassInput
              label="Room name"
              placeholder="The gang's terrible movie choices"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(undefined);
              }}
              error={nameError}
            />

            <GlassInput
              label="Optional note for the group"
              placeholder="No three-hour director cuts unless everyone agrees"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-[16px] bg-white/10 border border-white/20 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-white">Private room</p>
                  <p className="text-[11px] text-white/65">Invite code or link required</p>
                </div>
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="accent-[#F7F7F5] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between gap-3 p-3.5 rounded-[16px] bg-white/10 border border-white/20 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-white">Allow guests</p>
                  <p className="text-[11px] text-white/65">Friends join without signup</p>
                </div>
                <input
                  type="checkbox"
                  checked={allowGuests}
                  onChange={(e) => setAllowGuests(e.target.checked)}
                  className="accent-[#F7F7F5] w-4 h-4"
                />
              </label>
            </div>

            <div className="flex justify-end pt-2">
              <GlassButton variant="pearl" onClick={handleStep1Next}>
                Next: Set the vibe
                <ArrowRight className="w-4 h-4" />
              </GlassButton>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-white mb-2">
                  Genres {prefs.genres.length === 0 ? '(All genres)' : `(${prefs.genres.length} selected)`}
                </p>
                <div className="flex flex-wrap gap-2">
                  {ALL_GENRES.map((genre) => {
                    const active = prefs.genres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() =>
                          setPrefs((p) => ({ ...p, genres: toggleItem(p.genres, genre) }))
                        }
                        className={`px-3.5 py-1.5 rounded-full text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#F7F7F5] text-[#282B29] font-medium'
                            : 'bg-white/12 text-white/85 hover:bg-white/20'
                        }`}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-white mb-2">Languages</p>
                <div className="flex flex-wrap gap-2">
                  {ALL_LANGUAGES.map((lang) => {
                    const active = prefs.languages.includes(lang);
                    return (
                      <button
                        key={lang}
                        type="button"
                        onClick={() =>
                          setPrefs((p) => ({ ...p, languages: toggleItem(p.languages, lang) }))
                        }
                        className={`px-3 py-1 rounded-full text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#F7F7F5] text-[#282B29] font-medium'
                            : 'bg-white/12 text-white/85 hover:bg-white/20'
                        }`}
                      >
                        {lang}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="ww-max-runtime" className="text-xs font-medium text-white">
                    Maximum runtime
                  </label>
                  <span className="text-xs text-white/85 tabular-nums">
                    Up to {prefs.maxRuntimeMinutes} min
                  </span>
                </div>
                <input
                  id="ww-max-runtime"
                  type="range"
                  min={90}
                  max={180}
                  step={10}
                  value={prefs.maxRuntimeMinutes}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, maxRuntimeMinutes: Number(e.target.value) }))
                  }
                  className="w-full accent-[#F7F7F5]"
                />
              </div>

              <div>
                <p className="text-xs font-medium text-white mb-2">Streaming providers</p>
                <div className="flex flex-wrap gap-2">
                  {ALL_PROVIDERS.map((prov) => {
                    const active = prefs.providers.includes(prov);
                    return (
                      <button
                        key={prov}
                        type="button"
                        onClick={() =>
                          setPrefs((p) => ({ ...p, providers: toggleItem(p.providers, prov) }))
                        }
                        className={`px-3 py-1 rounded-full text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#F7F7F5] text-[#282B29] font-medium'
                            : 'bg-white/12 text-white/85 hover:bg-white/20'
                        }`}
                      >
                        {prov}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-xs text-white/75 pt-1 tabular-nums">
                Estimated deck size: {estimatedDeckSize} eligible{' '}
                {estimatedDeckSize === 1 ? 'film' : 'films'}
              </p>
            </div>

            <div className="flex items-center justify-between pt-2">
              <GlassButton variant="clear" onClick={() => setStep(1)}>
                Back
              </GlassButton>
              <GlassButton variant="pearl" onClick={() => setStep(3)}>
                Next: Matching rules
                <ArrowRight className="w-4 h-4" />
              </GlassButton>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="space-y-3" role="radiogroup" aria-label="Consensus rule">
              {[
                {
                  id: 'unanimous' as const,
                  title: 'Everyone agrees',
                  desc: 'All eligible participants must like the movie.',
                },
                {
                  id: 'majority' as const,
                  title: 'Majority wins',
                  desc: 'More than half of the room must like the movie.',
                },
                {
                  id: 'custom' as const,
                  title: 'Custom threshold',
                  desc: 'Choose the exact number of likes required to trigger a match.',
                },
              ].map((option) => {
                const selected = consensusMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setConsensusMode(option.id)}
                    className={`w-full text-left p-4 rounded-[18px] border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      selected
                        ? 'bg-white/20 border-white/60'
                        : 'bg-white/8 border-white/20 hover:bg-white/14'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium text-white">{option.title}</p>
                      <p className="text-xs text-white/75 mt-0.5">{option.desc}</p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                        selected ? 'bg-[#F7F7F5] border-white text-[#282B29]' : 'border-white/45'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}

              {consensusMode === 'custom' && (
                <div className="p-4 rounded-[16px] bg-white/10 border border-white/20 flex items-center justify-between gap-4">
                  <label htmlFor="ww-threshold" className="text-xs font-medium text-white">
                    Minimum likes needed
                  </label>
                  <input
                    id="ww-threshold"
                    type="number"
                    min={1}
                    max={12}
                    value={customThreshold}
                    onChange={(e) => setCustomThreshold(Math.max(1, Number(e.target.value)))}
                    className="w-20 rounded-[10px] bg-white/16 border border-white/30 px-3 py-1.5 text-sm text-white text-center tabular-nums"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2">
              <GlassButton variant="clear" onClick={() => setStep(2)}>
                Back
              </GlassButton>
              <GlassButton variant="pearl" onClick={() => void handleCreate()} disabled={creating}>
                {creating ? 'Creating room…' : 'Create room & get invite'}
                <ArrowRight className="w-4 h-4" />
              </GlassButton>
            </div>
          </>
        )}

        {step === 4 && createdRoom && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-[20px] bg-white/10 border border-white/22">
              <InviteQrGraphic value={createdRoom.inviteToken} />
              <div className="flex-1 space-y-2 text-center sm:text-left">
                <p className="text-xs text-white/75">Room code</p>
                <p className="text-3xl font-mono-code font-semibold text-white tracking-widest">
                  {createdRoom.code}
                </p>
                <p className="text-xs text-white/70">
                  Invite expires {new Date(createdRoom.inviteExpiresAt).toLocaleDateString()} · Guests{' '}
                  {createdRoom.allowGuests ? 'allowed' : 'sign-in required'}
                </p>
                <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                  <GlassButton
                    variant="clear"
                    size="sm"
                    onClick={() =>
                      copyInvite(`${window.location.origin}/invite/${createdRoom.inviteToken}`)
                    }
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy invite link
                  </GlassButton>
                  <GlassButton
                    variant="clear"
                    size="sm"
                    onClick={() => regenerateInvite(createdRoom.id)}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Regenerate
                  </GlassButton>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <GlassButton
                variant="clear"
                onClick={() =>
                  copyInvite(`${window.location.origin}/invite/${createdRoom.inviteToken}`)
                }
              >
                <Share2 className="w-4 h-4" />
                Share invite
              </GlassButton>
              <GlassButton
                variant="pearl"
                onClick={() => navigate(`/rooms/${createdRoom.id}`)}
              >
                <Users className="w-4 h-4" />
                Enter cinema lobby
              </GlassButton>
            </div>
          </div>
        )}
      </GlassPanel>
    </div>
  );
};

export const JoinRoomPage: React.FC<{ prefilledToken?: string }> = ({ prefilledToken }) => {
  const user = useAppStore((s) => s.user);
  const joinRoomByCode = useAppStore((s) => s.joinRoomByCode);
  const { navigate } = useRouter();

  const [code, setCode] = useState(prefilledToken ?? '');
  const [guestName, setGuestName] = useState(user.isGuest ? '' : user.name);
  const [joining, setJoining] = useState(false);
  const [errors, setErrors] = useState<{ code?: string; guestName?: string; form?: string }>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joining) return;
    const parsed = joinRoomSchema.safeParse({ code, guestName });
    if (!parsed.success) {
      const next: { code?: string; guestName?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'code') next.code = issue.message;
        if (issue.path[0] === 'guestName') next.guestName = issue.message;
      }
      setErrors(next);
      return;
    }

    const rawInput = parsed.data.code.trim();
    const inviteMatch = rawInput.match(/\/invite\/([^/?#]+)/);
    const cleanToken = inviteMatch ? decodeURIComponent(inviteMatch[1]) : rawInput;

    setJoining(true);
    const res = await joinRoomByCode(cleanToken, parsed.data.guestName);
    setJoining(false);
    if (res.error || !res.room) {
      setErrors({ form: res.error ?? 'Could not join room.' });
      return;
    }
    navigate(`/rooms/${res.room.id}`);
  };

  return (
    <div className="max-w-md mx-auto py-6 space-y-5">
      <button
        type="button"
        onClick={() => navigate('/rooms')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to rooms
      </button>

      <GlassPanel level="dense" className="p-6 space-y-5">
        <div>
          <h1 className="text-xl font-medium text-white">Join a movie night</h1>
          <p className="text-xs text-white/75 mt-1">
            Paste the room invite token or open an invite link shared by the host. Guests welcome.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <GlassInput
            label="Invite token"
            placeholder="Paste invite token"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setErrors({});
            }}
            error={errors.code}
          />
          <GlassInput
            label="Display name"
            placeholder="What should the gang call you?"
            value={guestName}
            onChange={(e) => {
              setGuestName(e.target.value);
              setErrors({});
            }}
            error={errors.guestName}
          />

          {errors.form && (
            <p role="alert" className="text-xs text-[#F4D5D3] font-medium">
              {errors.form}
            </p>
          )}

          <GlassButton variant="pearl" type="submit" disabled={joining} className="w-full">
            {joining ? 'Joining room…' : 'Enter room'}
          </GlassButton>
        </form>
      </GlassPanel>
    </div>
  );
};
