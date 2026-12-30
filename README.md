<div align="center">

<br />

<h1><em>ww.</em> — WatchuWatchin</h1>

<p><strong>Less yapping. More watching.</strong></p>

<p>
  A social movie discovery and real-time multiplayer consensus platform.<br />
  Create a private screening room, swipe independently on a frozen deck, hit mutual consensus, and print tonight's cinema ticket.
</p>

<p>
  <img src="https://img.shields.io/badge/Python-3.12+-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/FastAPI-0.115-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/PostgreSQL_+_pgvector-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL + pgvector" />
  <img src="https://img.shields.io/badge/Redis-7-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
</p>

<p>
  <a href="#quickstart">Quickstart</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#applied-ml--group-ranking">Applied ML</a> ·
  <a href="#api--realtime-protocol">API & WebSockets</a> ·
  <a href="#testing--quality-gates">Testing</a> ·
  <a href="./v1.md">Engineering Blueprint</a>
</p>

</div>

---

## Why WatchuWatchin?

Movie nights die in the group chat. Four friends spend 45 minutes scrolling streaming apps, vetoing each other's picks, and watching nothing.

**WatchuWatchin (`ww.`)** turns film selection into a fast, zero-pressure multiplayer ritual:
- **Host creates a private screening room** with shared hard constraints (genres, languages, max runtime, release era, consensus rule) and drops an expiring invite link or QR code.
- **Friends join as authenticated users or room-scoped guests** — no signup friction required to vote.
- **Everyone swipes independently on the exact same frozen candidate deck** ranked for the group's combined taste. Individual passes stay private.
- **Consensus triggers in real time** over authenticated WebSockets — locking in the winner as a **Digital Cinema Ticket** with official **YouTube trailers** and **JustWatch regional streaming links**.

> WatchuWatchin solves group indecision. It does not host or proxy video streams — all trailers and watch links point strictly to official YouTube and TMDB/JustWatch sources.

---

## Highlights

| Pillar | What's Built |
|---|---|
| **35mm Screening Room UI** | Full-viewport edge-to-edge Cinemascope hero, `Cormorant Garamond` + `Plus Jakarta Sans` editorial typography, warm obsidian/ivory/projection-amber palette, `⌘K` command search, inline official YouTube trailers, Swipe Arena, Taste DNA charts, and Movie Roulette. |
| **Transactional Multiplayer Engine** | Row-locked round mutations, `Idempotency-Key` replay & payload conflict detection (`409`), unanimous / majority / custom `ceil(p * N)` consensus math, pre-finalization vote undo with `match.revoked`, and frozen eligible rosters. |
| **Resilient Realtime Protocol** | Single-use short-lived WebSocket tickets (`/ws/v1/rooms/{id}`), origin validation, transactional outbox table, monotonic `seq` numbers, `last_seq` reconnect replay, 20s heartbeats, slow-consumer eviction, and Redis TTL presence. |
| **Fairness-Aware Applied ML** | 384-dim semantic embeddings (`all-MiniLM-L6-v2` + zero-download CPU encoder), time-decayed user preference centroids, fairness-weighted group ranking (`mean` + `min` + Bayesian quality + novelty), MMR diversification, and deterministic constraint parsing + RRF hybrid search. |
| **Production Security & Privacy** | Argon2id password hashing, rotating SHA-256 hashed refresh tokens with reuse detection, double-submit CSRF protection, room-scoped expiring guest tokens, redacted structured JSON logs, HTTPS-only provider URL validation, and `GET /me/export` + `DELETE /me`. |
| **External Catalog & Background Jobs** | Async TMDB v3 adapter with bounded concurrency, jittered retries, `Retry-After` compliance, 24h cached YouTube trailer resolution, stale-aware JustWatch provider caching, and 4 Celery queues (`catalog`, `embeddings`, `notifications`, `maintenance`). |

---

## Architecture

Modular monolith with clean separation between HTTP transport, domain policies, repositories (never committing independently), transactional services, ML ranking, and background workers.

```mermaid
flowchart TD
  Client["React 19 + Vite + Zustand Client"] -->|REST / OpenAPI| API["FastAPI Gateway (/api/v1)"]
  Client <-->|Single-Use Ticket WS| WS["WebSocket Gateway (/ws/v1/rooms/:id)"]

  API --> Services["Transactional Application Services"]
  WS --> Services

  Services --> PG[("PostgreSQL 16 + pgvector\n(Source of Truth + Outbox)")]
  Services --> Redis[("Redis 7\n(Presence, Cache, Rate Limits, Pub/Sub)")]
  Services --> ML["ML Engine\n(Embeddings, Group Ranking, RRF Search)"]
  Services --> TMDB["TMDB v3 Adapter\n(Catalog, Trailers, JustWatch Providers)"]

  Services --> Celery["Celery Broker"]
  Celery --> Worker["Background Workers & Beat Scheduler\n(catalog, embeddings, notifications, maintenance)"]
  Worker --> PG
  Worker --> TMDB
```

> **Durability Guarantee:** PostgreSQL is the sole source of truth. Redis loss or restart never erases rooms, frozen decks, votes, or matches — clients reconnect with `last_seq` to replay committed outbox events or fetch an authoritative room snapshot.

---

## Applied ML & Group Ranking

1. **Catalog Embeddings (`app/ml/embeddings.py`)**
   Normalizes title, genres, keywords, directors, cast, and synopsis into 384-dim L2-normalized vectors with content-hash incremental refresh (`all-MiniLM-L6-v2` when `USE_SENTENCE_TRANSFORMERS=true`, or a deterministic CPU encoder by default).
2. **Individual Preference Profiles (`app/ml/profiles.py`)**
   Computes a time-decayed (90-day half-life) weighted positive centroid from ratings, watchlist saves, and likes minus a bounded (`0.25x`) negative centroid from passes. Falls back cleanly to a neutral prior for cold-start users and isolates guest votes.
3. **Fairness-Aware Group Scoring + MMR (`app/ml/ranking.py`)**
   Hard room filters run first, then candidates are scored to prevent one loud preference from dominating the group:

   $$\text{score} = 0.50 \cdot \text{mean}(u_i) + 0.30 \cdot \min(u_i) + 0.10 \cdot \text{quality}_{\text{Bayesian}} + 0.10 \cdot \text{novelty}$$

   Followed by **Maximal Marginal Relevance (MMR)** diversification with deterministic movie-ID tie-breaking and grounded, factual match reasons.
4. **Hybrid Natural-Language Search (`app/ml/search.py`)**
   Deterministically extracts runtime (`"under 100 min"`), era/decade (`"90s"`, `"after 2015"`), genre, and language constraints, then fuses lexical and vector rankings via **Reciprocal Rank Fusion (RRF)** — working completely without an LLM or GPU.
5. **Offline Evaluation (`app/ml/evaluation.py`)**
   Benchmarks `Recall@K`, `NDCG@K`, catalog coverage, intra-list diversity, and worst-member satisfaction across 4 baselines (popularity, individual content-based, mean-only group, and fairness-aware group + MMR).

---

## API & Realtime Protocol

Base path: `/api/v1` · Interactive OpenAPI docs: `http://localhost:8000/docs`

| Domain | Endpoints |
|---|---|
| **Identity & Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET/PATCH/DELETE /me`, `GET /me/export` |
| **Catalog & Search** | `GET /genres`, `GET /movies`, `GET /movies/{id}`, `GET /movies/{id}/providers?region=IN`, `GET /movies/{id}/trailer`, `GET /search?q=...`, `GET /recommendations` |
| **Rooms & Invites** | `GET /rooms`, `POST /rooms`, `POST /rooms/{id}/invites`, `POST /rooms/join`, `GET/PATCH /rooms/{id}`, `POST /rooms/{id}/leave`, `POST /rooms/{id}/close`, `POST /rooms/{id}/socket-ticket` |
| **Rounds & Voting** | `POST /rooms/{id}/rounds`, `GET /rounds/{id}/candidates`, `PUT /rounds/{id}/votes/{movie_id}`, `GET /rounds/{id}/matches`, `POST /rounds/{id}/selection`, `POST /rounds/{id}/cancel` |
| **Library & Taste** | `GET /me/library`, `PUT/DELETE /me/library/{movie_id}`, `GET /me/taste` |
| **Observability** | `GET /health/live`, `GET /health/ready`, `GET /metrics` (Prometheus text format) |

**WebSocket Gateway:** `ws://localhost:8000/ws/v1/rooms/{room_id}?ticket=<single-use>&last_seq=<n>`
- **Durable events** (`seq` monotonic): `room.member_joined`, `room.member_left`, `room.settings_changed`, `round.started`, `vote.progress`, `match.created`, `match.revoked`, `round.finalized`, `round.cancelled`, `room.closed`
- **Ephemeral events** (`seq: null`): `presence.changed`

---

## Quickstart

### Option A: Full Production-Like Stack (Docker Compose)
Runs **PostgreSQL 16 + pgvector**, **Redis 7**, **FastAPI API**, **Celery Worker**, and **Celery Beat Scheduler**:

```bash
# 1. Configure environment (set JWT_SIGNING_KEY and TMDB_API_TOKEN)
cp .env.example .env

# 2. Boot the stack
docker compose up --build -d

# 3. Run database migrations & seed starter catalog
docker compose run --rm api alembic upgrade head
docker compose run --rm api python -m app.scripts.seed_catalog

# 4. Start the frontend
cd frontend
npm install
npm run dev
```

### Option B: Zero-Docker Local Development (`uv` + SQLite + Vite)

```bash
# Backend (port 8000)
cd backend
uv venv --python 3.12 .venv
uv pip install --python .venv/Scripts/python.exe -e ".[dev]"
.venv/Scripts/alembic.exe upgrade head
.venv/Scripts/python.exe -m app.scripts.seed_catalog
.venv/Scripts/uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload

# Frontend (port 3000)
cd frontend
npm install
npm run dev
```

Open **`http://localhost:3000`** for the app and **`http://localhost:8000/docs`** for Swagger UI.

---

## Environment Configuration

| Key | Description | Default |
|---|---|---|
| `DATABASE_URL` | Async SQLAlchemy URL (`postgresql+asyncpg://...` or `sqlite+aiosqlite://...`) | Local Postgres |
| `REDIS_URL` | Redis connection URL (falls back gracefully in-memory for local dev) | `redis://localhost:6379/0` |
| `JWT_SIGNING_KEY` | Secret key for signing short-lived JWT access tokens (**change in prod**) | Dev placeholder |
| `TMDB_API_TOKEN` | TMDB v4 Read Access Token (Bearer) for live movies, trailers & watch providers | `""` |
| `CORS_ORIGINS` | Comma-separated allowed browser origins | `http://localhost:3000,http://localhost:5173` |
| `USE_SENTENCE_TRANSFORMERS` | Load `all-MiniLM-L6-v2` via Sentence Transformers (`true`) or CPU hash encoder (`false`) | `false` |
| `LLM_ENABLED` | Optional Groq/OpenRouter adapter for query parsing (core app never requires an LLM) | `false` |

---

## Testing & Quality Gates

CI ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml)) runs linting, strict typing, full automated tests, and container builds on every push.

```bash
# Backend — Ruff lint, Mypy typecheck, and Pytest (unit, ML, integration, E2E + WebSockets)
cd backend
ruff check app tests
mypy app
pytest -v

# Frontend — TypeScript typecheck & Vite production bundle
cd frontend
npm run lint
npm run build
```

---

## Repository Layout

```text
WatchuWatchin/
├── backend/
│   ├── app/
│   │   ├── api/v1/          # REST routers, WebSocket gateway, health & metrics
│   │   ├── core/            # Config, Argon2/JWT security, async DB, Redis, rate limits
│   │   ├── domain/          # Pure consensus math, lifecycle state machines, hard filters
│   │   ├── integrations/    # TMDB v3 adapter (catalog, trailers, providers), optional LLM
│   │   ├── ml/              # Embeddings, preference profiles, group ranking, RRF search, eval
│   │   ├── models/          # 21 SQLAlchemy 2.0 ORM tables (pgvector + JSONB)
│   │   ├── realtime/        # Connection manager, event envelopes, Redis presence
│   │   ├── repositories/    # Query-only repositories (no independent commits)
│   │   ├── schemas/         # Pydantic v2 request/response contracts
│   │   ├── scripts/         # Idempotent catalog & embedding seeder
│   │   ├── services/        # Transaction-owning use-case services
│   │   └── workers/         # Celery queues & Beat maintenance schedules
│   ├── migrations/          # Async Alembic migrations (pgvector, GIN FTS, HNSW index)
│   ├── tests/               # unit/, ml/, integration/, e2e/
│   ├── Dockerfile
│   └── pyproject.toml
├── frontend/                # React 19 + TypeScript + Tailwind v4 + Zustand + Framer Motion
├── docs/
│   ├── runbook.md
│   ├── security_privacy_checklist.md
│   └── evaluation_report.md
├── compose.yaml
├── v1.md                    # Full V1 product & backend engineering blueprint
└── .github/workflows/ci.yml
```

---

<div align="center">
  <p><strong>WatchuWatchin (ww.)</strong> — <em>Less yapping. More watching.</em></p>
  <p><sub>Streaming availability and film metadata powered by TMDB & JustWatch attribution.</sub></p>
</div>
