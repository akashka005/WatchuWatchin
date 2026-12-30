import type { ConnectionState, WsEventEnvelope, WsEventType } from '../../types';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';

export const WS_BASE_URL =
  import.meta.env.VITE_WS_BASE_URL || 'ws://localhost:8000/ws/v1';

const AUTH_STORAGE_KEY = 'ww_auth_session';

export interface StoredAuthSession {
  accessToken: string;
  refreshToken?: string | null;
  csrfToken?: string | null;
  principalId: string;
  kind: 'user' | 'guest';
  scopedRoomId?: string | null;
}

export function loadAuthSession(): StoredAuthSession | null {
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredAuthSession;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: StoredAuthSession | null): void {
  try {
    if (!session) {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
    } else {
      window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export class ApiRequestError extends Error {
  status: number;
  code: string;
  requestId?: string;

  constructor(message: string, status: number, code = 'API_ERROR', requestId?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function attemptSilentRefresh(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  const session = loadAuthSession();
  if (!session || session.kind === 'guest' || !session.refreshToken) {
    return null;
  }

  refreshPromise = (async () => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (session.csrfToken) {
        headers['X-CSRF-Token'] = session.csrfToken;
      }
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ refresh_token: session.refreshToken }),
      });
      if (!res.ok) {
        saveAuthSession(null);
        return null;
      }
      const data = (await res.json()) as {
        access_token: string;
        refresh_token?: string | null;
        csrf_token?: string | null;
        principal_id: string;
        kind: 'user' | 'guest';
      };
      saveAuthSession({
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? session.refreshToken,
        csrfToken: data.csrf_token ?? session.csrfToken,
        principalId: data.principal_id,
        kind: data.kind,
      });
      return data.access_token;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & {
    idempotencyKey?: string;
    signal?: AbortSignal;
    skipAuth?: boolean;
    csrfToken?: string | null;
  } = {}
): Promise<T> {
  const { idempotencyKey, skipAuth, csrfToken, ...fetchOpts } = options;

  const makeHeaders = (tokenOverride?: string | null): Headers => {
    const headers = new Headers(fetchOpts.headers);
    if (!headers.has('Content-Type') && fetchOpts.body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }
    if (idempotencyKey) {
      headers.set('Idempotency-Key', idempotencyKey);
    }
    const session = loadAuthSession();
    const token = tokenOverride !== undefined ? tokenOverride : session?.accessToken;
    if (!skipAuth && token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    const csrf = csrfToken ?? session?.csrfToken;
    if (csrf) {
      headers.set('X-CSRF-Token', csrf);
    }
    return headers;
  };

  let response = await fetch(`${API_BASE_URL}${path}`, {
    ...fetchOpts,
    headers: makeHeaders(),
    credentials: 'include',
  });

  if (response.status === 401 && !skipAuth && !path.startsWith('/auth/')) {
    const newToken = await attemptSilentRefresh();
    if (newToken) {
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...fetchOpts,
        headers: makeHeaders(newToken),
        credentials: 'include',
      });
    }
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code = 'API_ERROR';
    let requestId: string | undefined;
    try {
      const payload = (await response.json()) as {
        error?: { code?: string; message?: string; request_id?: string };
        detail?: string;
      };
      if (payload?.error) {
        message = payload.error.message || message;
        code = payload.error.code || code;
        requestId = payload.error.request_id;
      } else if (typeof payload?.detail === 'string') {
        message = payload.detail;
      }
    } catch {
      // Response body not JSON
    }
    throw new ApiRequestError(message, response.status, code, requestId);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

/**
 * Authenticated, sequence-aware, deduplicating WebSocket client for WatchuWatchin rooms.
 * Obtains a single-use short-lived socket ticket via REST before opening `/ws/v1/rooms/{id}`.
 */
export class RoomSocketClient {
  private roomId: string;
  private socket: WebSocket | null = null;
  private lastSeq: number;
  private seenIds = new Set<string>();
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private disposed = false;
  private onState: (state: ConnectionState) => void;
  private onEvent: (event: WsEventEnvelope) => void;

  constructor(
    roomId: string,
    lastSeq: number,
    onState: (state: ConnectionState) => void,
    onEvent: (event: WsEventEnvelope) => void
  ) {
    this.roomId = roomId;
    this.lastSeq = lastSeq;
    this.onState = onState;
    this.onEvent = onEvent;
  }

  async connect(): Promise<void> {
    if (this.disposed) return;

    try {
      const ticketRes = await apiRequest<{
        ticket: string;
        expires_at: string;
        ws_path: string;
      }>(`/rooms/${encodeURIComponent(this.roomId)}/socket-ticket`, {
        method: 'POST',
      });

      if (this.disposed) return;

      const wsUrl = `${WS_BASE_URL}/rooms/${encodeURIComponent(
        this.roomId
      )}?ticket=${encodeURIComponent(ticketRes.ticket)}&last_seq=${this.lastSeq}`;
      this.socket = new WebSocket(wsUrl);

      this.socket.onopen = () => {
        const wasReconnecting = this.reconnectAttempts > 0;
        this.reconnectAttempts = 0;
        this.onState(wasReconnecting ? 'recovered' : 'connected');
        this.startHeartbeat();
      };

      this.socket.onmessage = (msg) => {
        try {
          const raw = JSON.parse(String(msg.data)) as {
            type?: string;
            event_id?: string;
            seq?: number | null;
            room_id?: string;
            payload?: Record<string, unknown>;
            occurred_at?: string;
          };
          if (!raw.type || raw.type === 'pong' || raw.type === 'error') {
            return;
          }
          if (raw.event_id && this.seenIds.has(raw.event_id)) {
            return;
          }
          if (raw.event_id) {
            this.seenIds.add(raw.event_id);
          }
          if (typeof raw.seq === 'number') {
            if (raw.seq <= this.lastSeq) return;
            this.lastSeq = raw.seq;
          }
          this.onEvent({
            seq: typeof raw.seq === 'number' ? raw.seq : this.lastSeq,
            type: raw.type as WsEventType,
            roomId: raw.room_id || this.roomId,
            timestamp: raw.occurred_at || new Date().toISOString(),
            payload: raw.payload || {},
          });
        } catch {
          // Ignore malformed messages
        }
      };

      this.socket.onclose = () => {
        this.stopHeartbeat();
        if (this.disposed) return;
        this.scheduleReconnect();
      };

      this.socket.onerror = () => {
        this.stopHeartbeat();
      };
    } catch {
      if (!this.disposed) {
        this.scheduleReconnect();
      }
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify({ type: 'ping' }));
      }
    }, 20000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= 6) {
      this.onState('offline');
      return;
    }
    this.reconnectAttempts += 1;
    this.onState('reconnecting');
    const delay = Math.min(1000 * 2 ** this.reconnectAttempts, 15000);
    this.reconnectTimer = window.setTimeout(() => {
      void this.connect();
    }, delay);
  }

  disconnect(): void {
    this.disposed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
    }
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }
}
