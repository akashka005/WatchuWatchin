import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  apiRequest,
  ApiRequestError,
  loadAuthSession,
  RoomSocketClient,
  saveAuthSession,
} from '../lib/api/client';
import {
  mapBackendMovie,
  mapBackendProviders,
  mapBackendRoom,
  type BackendGenre,
  type BackendLibraryItem,
  type BackendMatch,
  type BackendMovieDetail,
  type BackendMovieSummary,
  type BackendRoomSnapshot,
  type BackendWatchProvidersResponse,
} from '../lib/api/mappers';
import {
  DEFAULT_SETTINGS,
  getInitials,
  LANGUAGE_CODES,
  pickAvatarTone,
} from '../lib/constants';
import type {
  ConnectionState,
  ConsensusRule,
  DiaryEntry,
  Movie,
  Room,
  RoomMatch,
  RoomPreferences,
  SearchResultItem,
  UserProfile,
  UserSettings,
  VoteDecision,
  WatchlistItem,
  WsEventEnvelope,
} from '../types';

const memoryFallback = new Map<string, string>();
const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      return memoryFallback.get(name) ?? null;
    }
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      memoryFallback.set(name, value);
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      memoryFallback.delete(name);
    }
  },
};

export interface ToastItem {
  id: string;
  message: string;
  tone: 'neutral' | 'match' | 'pass';
}

interface PendingMatchReveal {
  roomId: string;
  movieId: string;
  agreementCount: number;
  eligibleCount: number;
}

const ANONYMOUS_USER: UserProfile = {
  id: '',
  name: 'Guest',
  email: '',
  initials: 'WW',
  avatarTone: '#636866',
  isGuest: true,
  region: 'US',
  preferredLanguages: ['en'],
  preferredProviders: [],
};

let activeSocket: RoomSocketClient | null = null;
let activeSocketRoomId: string | null = null;

interface AppState {
  movies: Movie[];
  genres: BackendGenre[];
  rooms: Room[];
  roomLastSeq: Record<string, number>;
  activeRoomId: string;
  watchlist: WatchlistItem[];
  diary: DiaryEntry[];
  user: UserProfile;
  isAuthenticated: boolean;
  isBootstrapped: boolean;
  isLoadingCatalog: boolean;
  settings: UserSettings;
  recentSearches: string[];
  connectionState: ConnectionState;

  // Ephemeral UI overlays
  isCommandPaletteOpen: boolean;
  trailerMovieId: string | null;
  pendingMatchReveal: PendingMatchReveal | null;
  toasts: ToastItem[];
  inFlightVoteKeys: Record<string, boolean>;

  // Lifecycle & Data Fetching
  bootstrap: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  fetchMovieDetail: (movieId: string) => Promise<Movie | null>;
  searchBackendMovies: (query: string) => Promise<SearchResultItem[]>;
  refreshRooms: () => Promise<void>;
  fetchRoomSnapshot: (roomId: string) => Promise<Room | null>;
  connectRoomSocket: (roomId: string) => void;
  disconnectRoomSocket: () => void;

  // Ephemeral UI Actions
  setCommandPaletteOpen: (open: boolean) => void;
  openTrailer: (movieId: string | null) => void;
  dismissMatchReveal: () => void;
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;

  // Watchlist & Diary (Backend /me/library)
  refreshLibrary: () => Promise<void>;
  toggleWatchlist: (movieId: string) => Promise<void>;
  toggleWatched: (movieId: string) => Promise<void>;
  addDiaryEntry: (entry: Omit<DiaryEntry, 'id'>) => Promise<void>;
  removeDiaryEntry: (movieIdOrEntryId: string) => Promise<void>;

  // Rooms & Multiplayer (Backend /rooms & /rounds)
  setActiveRoom: (roomId: string) => void;
  createRoom: (input: {
    name: string;
    description?: string;
    isPrivate: boolean;
    allowGuests: boolean;
    preferences: RoomPreferences;
    consensus: ConsensusRule;
  }) => Promise<Room | null>;
  joinRoomByCode: (
    inviteToken: string,
    guestName?: string
  ) => Promise<{ room?: Room; error?: string }>;
  regenerateInvite: (roomId: string) => Promise<void>;
  startVotingRound: (roomId: string) => Promise<boolean>;
  leaveRoom: (roomId: string) => Promise<void>;
  closeRoom: (roomId: string) => Promise<void>;
  submitVote: (
    roomId: string,
    movieId: string,
    decision: VoteDecision,
    idempotencyKey?: string
  ) => Promise<{ accepted: boolean; matchCreated?: RoomMatch }>;
  undoLastVote: (roomId: string) => Promise<boolean>;
  finalizeSelection: (roomId: string, movieId: string) => Promise<boolean>;

  // Auth & Settings (Backend /auth & /me)
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  register: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  updateProfile: (
    patch: Partial<
      Pick<UserProfile, 'name' | 'region' | 'preferredLanguages' | 'preferredProviders'>
    >
  ) => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      movies: [],
      genres: [],
      rooms: [],
      roomLastSeq: {},
      activeRoomId: '',
      watchlist: [],
      diary: [],
      user: ANONYMOUS_USER,
      isAuthenticated: false,
      isBootstrapped: false,
      isLoadingCatalog: false,
      settings: DEFAULT_SETTINGS,
      recentSearches: [],
      connectionState: 'offline',

      isCommandPaletteOpen: false,
      trailerMovieId: null,
      pendingMatchReveal: null,
      toasts: [],
      inFlightVoteKeys: {},

      setCommandPaletteOpen: (open) => set({ isCommandPaletteOpen: open }),
      openTrailer: (movieId) => set({ trailerMovieId: movieId }),
      dismissMatchReveal: () => set({ pendingMatchReveal: null }),

      pushToast: (message, tone = 'neutral') => {
        const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        set((state) => ({
          toasts: [...state.toasts.slice(-2), { id, message, tone }],
        }));
        window.setTimeout(() => {
          get().dismissToast(id);
        }, 3600);
      },

      dismissToast: (id) =>
        set((state) => ({
          toasts: state.toasts.filter((t) => t.id !== id),
        })),

      addRecentSearch: (query) => {
        const clean = query.trim();
        if (!clean) return;
        set((state) => ({
          recentSearches: [
            clean,
            ...state.recentSearches.filter((q) => q.toLowerCase() !== clean.toLowerCase()),
          ].slice(0, 6),
        }));
      },

      clearRecentSearches: () => set({ recentSearches: [] }),

      bootstrap: async () => {
        await get().refreshCatalog();
        const session = loadAuthSession();
        if (session?.accessToken) {
          if (session.kind === 'user') {
            try {
              const me = await apiRequest<{
                principal_id: string;
                kind: string;
                email: string | null;
                display_name: string | null;
                preferred_region: string;
                seed_languages: string[];
              }>('/me');
              const displayName = me.display_name || me.email || 'Member';
              set({
                isAuthenticated: true,
                user: {
                  id: me.principal_id,
                  name: displayName,
                  email: me.email || '',
                  initials: getInitials(displayName),
                  avatarTone: pickAvatarTone(me.principal_id),
                  isGuest: false,
                  region: me.preferred_region || 'US',
                  preferredLanguages: me.seed_languages || ['en'],
                  preferredProviders: [],
                },
              });
              await Promise.all([get().refreshRooms(), get().refreshLibrary()]);
            } catch {
              saveAuthSession(null);
              set({ isAuthenticated: false, user: ANONYMOUS_USER });
            }
          } else {
            // Room-scoped guest session
            set((s) => ({
              isAuthenticated: true,
              user: {
                ...s.user,
                id: session.principalId,
                isGuest: true,
              },
            }));
            if (session.scopedRoomId) {
              await get().fetchRoomSnapshot(session.scopedRoomId);
            }
          }
        }
        set({ isBootstrapped: true });
      },

      refreshCatalog: async () => {
        set({ isLoadingCatalog: true });
        try {
          const [moviesRes, genresRes] = await Promise.all([
            apiRequest<{ items: BackendMovieSummary[]; next_cursor: string | null }>(
              '/movies?limit=100'
            ),
            apiRequest<BackendGenre[]>('/genres'),
          ]);
          const existingById = new Map(get().movies.map((m) => [m.id, m]));
          const mapped = moviesRes.items.map((raw) =>
            mapBackendMovie(raw, existingById.get(raw.id))
          );
          set({ movies: mapped, genres: genresRes, isLoadingCatalog: false });
        } catch (err) {
          set({ isLoadingCatalog: false });
          if (err instanceof ApiRequestError) {
            get().pushToast(err.message, 'pass');
          }
        }
      },

      fetchMovieDetail: async (movieId) => {
        try {
          const region = get().user.region || get().settings.region || 'US';
          const [detail, providersRes] = await Promise.all([
            apiRequest<BackendMovieDetail>(`/movies/${encodeURIComponent(movieId)}`),
            apiRequest<BackendWatchProvidersResponse>(
              `/movies/${encodeURIComponent(movieId)}/providers?region=${encodeURIComponent(region)}`
            ).catch(() => null),
          ]);
          const existing = get().movies.find((m) => m.id === movieId);
          const mapped = mapBackendMovie(detail, existing);
          if (providersRes) {
            mapped.providers = mapBackendProviders(providersRes);
          }
          set((state) => {
            const exists = state.movies.some((m) => m.id === mapped.id);
            return {
              movies: exists
                ? state.movies.map((m) => (m.id === mapped.id ? mapped : m))
                : [mapped, ...state.movies],
            };
          });
          return mapped;
        } catch {
          return null;
        }
      },

      searchBackendMovies: async (query) => {
        const clean = query.trim();
        if (!clean) {
          return get().movies.map((movie) => ({
            movie,
            score: movie.rating,
            explanation: movie.recommendationBasis,
          }));
        }
        try {
          const res = await apiRequest<{
            query: string;
            items: Array<{
              movie: BackendMovieSummary;
              score: number;
              reasons: string[];
            }>;
          }>(`/search?q=${encodeURIComponent(clean)}&limit=30`);
          const existingById = new Map(get().movies.map((m) => [m.id, m]));
          return res.items.map((item) => ({
            movie: mapBackendMovie(item.movie, existingById.get(item.movie.id), item.reasons),
            score: item.score,
            explanation: item.reasons.join(' · ') || 'Matches search query',
          }));
        } catch {
          return [];
        }
      },

      refreshLibrary: async () => {
        if (!get().isAuthenticated || get().user.isGuest) return;
        try {
          const items = await apiRequest<BackendLibraryItem[]>('/me/library');
          const watchlist: WatchlistItem[] = items
            .filter((i) => i.status === 'watchlist' || i.status === 'watched')
            .map((i) => ({
              movieId: i.movie_id,
              addedAt: i.updated_at,
              watched: i.status === 'watched',
            }));
          const diary: DiaryEntry[] = items
            .filter((i) => i.status === 'watched')
            .map((i) => ({
              id: i.movie_id,
              movieId: i.movie_id,
              watchedAt: (i.watched_at || i.updated_at).slice(0, 10),
              rating: i.rating ? Math.max(1, Math.min(5, Math.round(i.rating / 2))) : 4,
              note: i.notes || undefined,
            }));
          set({ watchlist, diary });
        } catch {
          // Ignore if guest or unauthenticated
        }
      },

      toggleWatchlist: async (movieId) => {
        if (!get().isAuthenticated || get().user.isGuest) {
          get().pushToast('Sign in to save films to your watchlist', 'pass');
          return;
        }
        const movie = get().movies.find((m) => m.id === movieId);
        const exists = get().watchlist.some((w) => w.movieId === movieId);
        try {
          if (exists) {
            await apiRequest<void>(`/me/library/${encodeURIComponent(movieId)}`, {
              method: 'DELETE',
            });
            await get().refreshLibrary();
            if (movie) get().pushToast(`Removed ${movie.title} from watchlist`);
          } else {
            await apiRequest(`/me/library/${encodeURIComponent(movieId)}`, {
              method: 'PUT',
              body: JSON.stringify({ status: 'watchlist' }),
            });
            await get().refreshLibrary();
            if (movie) get().pushToast(`Saved ${movie.title} to watchlist`, 'match');
          }
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Could not update watchlist',
            'pass'
          );
        }
      },

      toggleWatched: async (movieId) => {
        if (!get().isAuthenticated || get().user.isGuest) {
          get().pushToast('Sign in to track watched films', 'pass');
          return;
        }
        const movie = get().movies.find((m) => m.id === movieId);
        const existingItem = get().watchlist.find((w) => w.movieId === movieId);
        const nextWatched = existingItem ? !existingItem.watched : true;
        try {
          await apiRequest(`/me/library/${encodeURIComponent(movieId)}`, {
            method: 'PUT',
            body: JSON.stringify({
              status: nextWatched ? 'watched' : 'watchlist',
              watched_at: nextWatched ? new Date().toISOString() : null,
            }),
          });
          await get().refreshLibrary();
          if (movie) {
            get().pushToast(
              nextWatched
                ? `Marked ${movie.title} as watched`
                : `Marked ${movie.title} as unwatched`
            );
          }
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Could not update watched status',
            'pass'
          );
        }
      },

      addDiaryEntry: async (entry) => {
        if (!get().isAuthenticated || get().user.isGuest) {
          get().pushToast('Sign in to log films in your diary', 'pass');
          return;
        }
        try {
          await apiRequest(`/me/library/${encodeURIComponent(entry.movieId)}`, {
            method: 'PUT',
            body: JSON.stringify({
              status: 'watched',
              rating: Math.min(10, Math.max(1, entry.rating * 2)),
              notes: entry.note || null,
              watched_at: new Date(`${entry.watchedAt}T12:00:00Z`).toISOString(),
            }),
          });
          await get().refreshLibrary();
          get().pushToast('Logged to your movie diary', 'match');
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Could not save diary entry',
            'pass'
          );
        }
      },

      removeDiaryEntry: async (movieIdOrEntryId) => {
        if (!get().isAuthenticated || get().user.isGuest) return;
        const entry = get().diary.find(
          (d) => d.id === movieIdOrEntryId || d.movieId === movieIdOrEntryId
        );
        const movieId = entry?.movieId || movieIdOrEntryId;
        try {
          await apiRequest<void>(`/me/library/${encodeURIComponent(movieId)}`, {
            method: 'DELETE',
          });
          await get().refreshLibrary();
          get().pushToast('Removed diary entry');
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Could not remove entry',
            'pass'
          );
        }
      },

      setActiveRoom: (roomId) => set({ activeRoomId: roomId }),

      refreshRooms: async () => {
        if (!get().isAuthenticated) return;
        try {
          const snapshots = await apiRequest<BackendRoomSnapshot[]>('/rooms');
          const genres = get().genres;
          const existingMap = new Map(get().rooms.map((r) => [r.id, r]));
          const mapped = snapshots.map((snap) =>
            mapBackendRoom(snap, genres, existingMap.get(snap.id))
          );
          const seqMap = { ...get().roomLastSeq };
          for (const snap of snapshots) {
            seqMap[snap.id] = Math.max(seqMap[snap.id] ?? 0, snap.last_sequence);
          }
          set((state) => ({
            rooms: mapped,
            roomLastSeq: seqMap,
            activeRoomId:
              state.activeRoomId && mapped.some((r) => r.id === state.activeRoomId)
                ? state.activeRoomId
                : mapped[0]?.id || '',
          }));
        } catch {
          // Ignore if guest without /rooms list permission
        }
      },

      fetchRoomSnapshot: async (roomId) => {
        if (!roomId) return null;
        try {
          const snap = await apiRequest<BackendRoomSnapshot>(
            `/rooms/${encodeURIComponent(roomId)}`
          );
          let candidateMovieIds: string[] = [];
          let myVotes: Record<string, string> = {};
          let matches: BackendMatch[] = [];

          if (snap.active_round) {
            const [candsRes, matchesRes] = await Promise.all([
              apiRequest<{
                items: Array<{ movie_id: string }>;
                my_votes?: Record<string, string>;
              }>(`/rounds/${encodeURIComponent(snap.active_round.id)}/candidates?limit=100`),
              apiRequest<{ matches: BackendMatch[] }>(
                `/rounds/${encodeURIComponent(snap.active_round.id)}/matches`
              ),
            ]);
            candidateMovieIds = candsRes.items.map((c) => c.movie_id);
            myVotes = candsRes.my_votes || {};
            matches = matchesRes.matches || [];
          }

          const existing = get().rooms.find((r) => r.id === roomId);
          const mapped = mapBackendRoom(snap, get().genres, existing, matches);
          if (candidateMovieIds.length > 0) {
            mapped.candidateMovieIds = candidateMovieIds;
          }
          const myId = get().user.id;
          if (snap.active_round && myId) {
            mapped.votes = Object.entries(myVotes).map(([movieId, dec]) => ({
              idempotencyKey: `${snap.active_round!.id}:${movieId}:${myId}`,
              roundId: snap.active_round!.id,
              movieId,
              userId: myId,
              decision: dec === 'pass' ? 'pass' : 'like',
              createdAt: new Date().toISOString(),
            }));
          }

          set((state) => {
            const exists = state.rooms.some((r) => r.id === mapped.id);
            return {
              rooms: exists
                ? state.rooms.map((r) => (r.id === mapped.id ? mapped : r))
                : [mapped, ...state.rooms],
              roomLastSeq: {
                ...state.roomLastSeq,
                [mapped.id]: Math.max(state.roomLastSeq[mapped.id] ?? 0, snap.last_sequence),
              },
              activeRoomId: state.activeRoomId || mapped.id,
            };
          });
          return mapped;
        } catch {
          return null;
        }
      },

      connectRoomSocket: (roomId) => {
        if (!roomId || !get().isAuthenticated) return;
        if (activeSocket && activeSocketRoomId === roomId) return;
        if (activeSocket) {
          activeSocket.disconnect();
          activeSocket = null;
          activeSocketRoomId = null;
        }

        const lastSeq = get().roomLastSeq[roomId] ?? 0;
        activeSocketRoomId = roomId;
        activeSocket = new RoomSocketClient(
          roomId,
          lastSeq,
          (connState) => set({ connectionState: connState }),
          (event: WsEventEnvelope) => {
            set((s) => ({
              roomLastSeq: {
                ...s.roomLastSeq,
                [roomId]: Math.max(s.roomLastSeq[roomId] ?? 0, event.seq),
              },
            }));

            if (event.type === 'match.created') {
              const movieId = String(event.payload.movie_id || '');
              const voteCount = Number(event.payload.vote_count || 2);
              const room = get().rooms.find((r) => r.id === roomId);
              if (movieId) {
                set({
                  pendingMatchReveal: {
                    roomId,
                    movieId,
                    agreementCount: voteCount,
                    eligibleCount: room?.participants.length || voteCount,
                  },
                });
              }
            }
            if (event.type === 'presence.changed') {
              const pid = String(event.payload.principal_id || '');
              const online = Boolean(event.payload.online);
              set((state) => ({
                rooms: state.rooms.map((r) =>
                  r.id === roomId
                    ? {
                        ...r,
                        participants: r.participants.map((p) =>
                          p.id === pid ? { ...p, isOnline: online } : p
                        ),
                      }
                    : r
                ),
              }));
              return;
            }
            // Refresh authoritative room snapshot on durable room/round/match events
            void get().fetchRoomSnapshot(roomId);
          }
        );
        void activeSocket.connect();
      },

      disconnectRoomSocket: () => {
        if (activeSocket) {
          activeSocket.disconnect();
          activeSocket = null;
          activeSocketRoomId = null;
        }
        set({ connectionState: 'offline' });
      },

      createRoom: async (input) => {
        if (!get().isAuthenticated || get().user.isGuest) {
          get().pushToast('Sign in to create a movie room', 'pass');
          return null;
        }
        try {
          const genreIdByName = new Map(
            get().genres.map((g) => [g.name.toLowerCase(), g.provider_id])
          );
          const includeGenreIds = input.preferences.genres
            .map((name) => genreIdByName.get(name.toLowerCase()))
            .filter((x): x is number => typeof x === 'number');
          const languageCodes = input.preferences.languages
            .map((l) => LANGUAGE_CODES[l.toLowerCase()] || l.toLowerCase())
            .filter(Boolean);

          const snap = await apiRequest<BackendRoomSnapshot>('/rooms', {
            method: 'POST',
            body: JSON.stringify({
              name: input.name.trim(),
              region: input.preferences.region || 'US',
              settings: {
                languages: languageCodes,
                include_genre_ids: includeGenreIds,
                max_runtime: input.preferences.maxRuntimeMinutes,
                min_year: input.preferences.yearMin,
                max_year: input.preferences.yearMax,
                consensus_rule: input.consensus.mode,
                custom_proportion:
                  input.consensus.mode === 'custom'
                    ? Math.min(1, Math.max(0.1, (input.consensus.customThreshold || 2) / 4))
                    : null,
                deck_size: 40,
              },
            }),
          });

          const invite = await apiRequest<{
            invite_id: string;
            room_id: string;
            invite_token: string;
            expires_at: string;
          }>(`/rooms/${encodeURIComponent(snap.id)}/invites`, { method: 'POST' });

          const mapped = mapBackendRoom(snap, get().genres);
          mapped.inviteToken = invite.invite_token;
          mapped.inviteExpiresAt = invite.expires_at;
          mapped.description = input.description?.trim() || undefined;

          set((state) => ({
            rooms: [mapped, ...state.rooms.filter((r) => r.id !== mapped.id)],
            roomLastSeq: { ...state.roomLastSeq, [mapped.id]: snap.last_sequence },
            activeRoomId: mapped.id,
          }));
          get().pushToast(`Room "${mapped.name}" created`, 'match');
          return mapped;
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Failed to create room',
            'pass'
          );
          return null;
        }
      },

      regenerateInvite: async (roomId) => {
        try {
          const invite = await apiRequest<{
            invite_token: string;
            expires_at: string;
          }>(`/rooms/${encodeURIComponent(roomId)}/invites`, { method: 'POST' });
          set((state) => ({
            rooms: state.rooms.map((r) =>
              r.id === roomId
                ? {
                    ...r,
                    inviteToken: invite.invite_token,
                    inviteExpiresAt: invite.expires_at,
                  }
                : r
            ),
          }));
          get().pushToast('Fresh invite link generated', 'match');
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Only the host can create invites',
            'pass'
          );
        }
      },

      joinRoomByCode: async (inviteToken, guestName) => {
        try {
          const res = await apiRequest<{
            room_id: string;
            principal_id: string;
            role: string;
            access_token: string | null;
            expires_at: string | null;
          }>('/rooms/join', {
            method: 'POST',
            body: JSON.stringify({
              invite_token: inviteToken.trim(),
              display_name: guestName?.trim() || undefined,
            }),
          });

          if (res.access_token) {
            const name = guestName?.trim() || 'Guest';
            saveAuthSession({
              accessToken: res.access_token,
              principalId: res.principal_id,
              kind: 'guest',
              scopedRoomId: res.room_id,
            });
            set({
              isAuthenticated: true,
              user: {
                id: res.principal_id,
                name,
                email: '',
                initials: getInitials(name),
                avatarTone: pickAvatarTone(res.principal_id),
                isGuest: true,
                region: 'US',
                preferredLanguages: ['en'],
                preferredProviders: [],
              },
            });
          }

          const room = await get().fetchRoomSnapshot(res.room_id);
          if (room) {
            set({ activeRoomId: room.id });
            get().pushToast(`Joined ${room.name}`, 'match');
            return { room };
          }
          return { error: 'Joined room, but failed to load room state.' };
        } catch (err) {
          const msg =
            err instanceof ApiRequestError
              ? err.message
              : 'Invalid or expired invite token.';
          return { error: msg };
        }
      },

      startVotingRound: async (roomId) => {
        try {
          await apiRequest(`/rooms/${encodeURIComponent(roomId)}/rounds`, {
            method: 'POST',
            body: JSON.stringify({}),
          });
          await get().fetchRoomSnapshot(roomId);
          get().pushToast('Preferences locked · Let the chaos begin.', 'match');
          return true;
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Could not start voting round',
            'pass'
          );
          return false;
        }
      },

      leaveRoom: async (roomId) => {
        try {
          await apiRequest(`/rooms/${encodeURIComponent(roomId)}/leave`, { method: 'POST' });
          get().disconnectRoomSocket();
          set((state) => {
            const remaining = state.rooms.filter((r) => r.id !== roomId);
            return {
              rooms: remaining,
              activeRoomId: remaining[0]?.id || '',
            };
          });
          get().pushToast('Left the room');
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Could not leave room',
            'pass'
          );
        }
      },

      closeRoom: async (roomId) => {
        try {
          await apiRequest(`/rooms/${encodeURIComponent(roomId)}/close`, { method: 'POST' });
          await get().fetchRoomSnapshot(roomId);
          get().pushToast('Room closed');
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Could not close room',
            'pass'
          );
        }
      },

      submitVote: async (roomId, movieId, decision, providedKey) => {
        const room = get().rooms.find((r) => r.id === roomId);
        if (!room || !room.roundId) return { accepted: false };

        const key =
          providedKey || `${room.roundId}:${movieId}:${get().user.id}:${decision}:${Date.now()}`;
        if (get().inFlightVoteKeys[key]) return { accepted: false };

        set((s) => ({ inFlightVoteKeys: { ...s.inFlightVoteKeys, [key]: true } }));
        try {
          const res = await apiRequest<{
            decision: VoteDecision;
            revision: number;
            matched: boolean;
            match_revoked: boolean;
            positive_votes: number;
            threshold: number;
            room_version: number;
          }>(
            `/rounds/${encodeURIComponent(room.roundId)}/votes/${encodeURIComponent(movieId)}`,
            {
              method: 'PUT',
              idempotencyKey: key,
              body: JSON.stringify({ decision }),
            }
          );

          await get().fetchRoomSnapshot(roomId);

          let createdMatch: RoomMatch | undefined;
          if (res.matched) {
            createdMatch = {
              movieId,
              roundId: room.roundId,
              agreementCount: res.positive_votes,
              eligibleCount: room.participants.length,
              matchedAt: new Date().toISOString(),
              status: 'eligible',
            };
            set({
              pendingMatchReveal: {
                roomId,
                movieId,
                agreementCount: res.positive_votes,
                eligibleCount: room.participants.length,
              },
            });
          }
          return { accepted: true, matchCreated: createdMatch };
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Vote failed',
            'pass'
          );
          return { accepted: false };
        } finally {
          set((s) => {
            const next = { ...s.inFlightVoteKeys };
            delete next[key];
            return { inFlightVoteKeys: next };
          });
        }
      },

      undoLastVote: async (roomId) => {
        const room = get().rooms.find((r) => r.id === roomId);
        if (!room || !room.roundId) return false;
        const myVotes = room.votes.filter(
          (v) => v.userId === get().user.id && v.roundId === room.roundId
        );
        if (myVotes.length === 0) return false;
        const lastVote = myVotes[myVotes.length - 1];
        const flipped: VoteDecision = lastVote.decision === 'like' ? 'pass' : 'like';
        const res = await get().submitVote(roomId, lastVote.movieId, flipped);
        if (res.accepted) {
          get().pushToast(`Updated last vote to ${flipped}`);
        }
        return res.accepted;
      },

      finalizeSelection: async (roomId, movieId) => {
        const room = get().rooms.find((r) => r.id === roomId);
        if (!room || !room.roundId) return false;
        try {
          await apiRequest(`/rounds/${encodeURIComponent(room.roundId)}/selection`, {
            method: 'POST',
            body: JSON.stringify({ movie_id: movieId }),
          });
          await get().fetchRoomSnapshot(roomId);
          set({ pendingMatchReveal: null });
          const movie = get().movies.find((m) => m.id === movieId);
          if (movie) {
            get().pushToast(`It's movie night · ${movie.title} locked in!`, 'match');
          }
          return true;
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError
              ? err.message
              : 'Final selection must reference an active match',
            'pass'
          );
          return false;
        }
      },

      login: async (email, password) => {
        try {
          const res = await apiRequest<{
            access_token: string;
            refresh_token: string | null;
            csrf_token: string | null;
            principal_id: string;
            kind: 'user' | 'guest';
          }>('/auth/login', {
            method: 'POST',
            skipAuth: true,
            body: JSON.stringify({ email, password }),
          });
          saveAuthSession({
            accessToken: res.access_token,
            refreshToken: res.refresh_token,
            csrfToken: res.csrf_token,
            principalId: res.principal_id,
            kind: res.kind,
          });
          await get().bootstrap();
          get().pushToast(`Welcome back, ${get().user.name}`, 'match');
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof ApiRequestError ? err.message : 'Sign in failed',
          };
        }
      },

      register: async (name, email, password) => {
        try {
          const res = await apiRequest<{
            access_token: string;
            refresh_token: string | null;
            csrf_token: string | null;
            principal_id: string;
            kind: 'user' | 'guest';
          }>('/auth/register', {
            method: 'POST',
            skipAuth: true,
            body: JSON.stringify({
              email,
              password,
              display_name: name.trim(),
              preferred_region: get().settings.region || 'US',
            }),
          });
          saveAuthSession({
            accessToken: res.access_token,
            refreshToken: res.refresh_token,
            csrfToken: res.csrf_token,
            principalId: res.principal_id,
            kind: res.kind,
          });
          await get().bootstrap();
          get().pushToast(`Account ready · Welcome to ww., ${name.trim()}`, 'match');
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof ApiRequestError ? err.message : 'Registration failed',
          };
        }
      },

      logout: async () => {
        const session = loadAuthSession();
        try {
          if (session?.kind === 'user') {
            await apiRequest('/auth/logout', {
              method: 'POST',
              body: JSON.stringify({ refresh_token: session.refreshToken || null }),
            });
          }
        } catch {
          // Clear client state regardless
        }
        get().disconnectRoomSocket();
        saveAuthSession(null);
        set({
          isAuthenticated: false,
          user: ANONYMOUS_USER,
          rooms: [],
          activeRoomId: '',
          watchlist: [],
          diary: [],
        });
        get().pushToast('Signed out cleanly');
      },

      updateProfile: async (patch) => {
        if (!get().isAuthenticated || get().user.isGuest) return;
        try {
          const me = await apiRequest<{
            principal_id: string;
            email: string | null;
            display_name: string | null;
            preferred_region: string;
            seed_languages: string[];
          }>('/me', {
            method: 'PATCH',
            body: JSON.stringify({
              display_name: patch.name,
              preferred_region: patch.region,
              seed_languages: patch.preferredLanguages,
            }),
          });
          const displayName = me.display_name || get().user.name;
          set((state) => ({
            user: {
              ...state.user,
              name: displayName,
              initials: getInitials(displayName),
              region: me.preferred_region,
              preferredLanguages: me.seed_languages || state.user.preferredLanguages,
            },
          }));
          get().pushToast('Profile updated', 'match');
        } catch (err) {
          get().pushToast(
            err instanceof ApiRequestError ? err.message : 'Could not update profile',
            'pass'
          );
        }
      },

      updateSettings: (patch) => {
        set((state) => ({
          settings: { ...state.settings, ...patch },
        }));
      },
    }),
    {
      name: 'watchuwatchin-ui-prefs-v2',
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        settings: state.settings,
        recentSearches: state.recentSearches,
      }),
    }
  )
);
