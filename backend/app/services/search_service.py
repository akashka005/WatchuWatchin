from __future__ import annotations

import numpy as np
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.metrics import Timer
from app.integrations.llm import OptionalLLMAdapter
from app.ml.embeddings import embedding_service
from app.ml.ranking import cosine_to_unit_score
from app.ml.search import parse_query_constraints, reciprocal_rank_fusion
from app.repositories.catalog_repo import CatalogRepository
from app.schemas.movies import SearchResponse, SearchResultItem
from app.services.catalog_service import movie_to_summary


class SearchService:

    def __init__(
        self,
        session: AsyncSession,
        *,
        llm: OptionalLLMAdapter | None = None,
        settings: Settings | None = None,
    ) -> None:
        self.session = session
        self.settings = settings or get_settings()
        self.catalog_repo = CatalogRepository(session)
        self.llm = llm or OptionalLLMAdapter(settings=self.settings)

    async def search(
        self,
        query: str,
        *,
        limit: int = 20,
        include_adult: bool = False,
    ) -> SearchResponse:
        with Timer("search_latency"):
            parsed = parse_query_constraints(query)

            if self.llm.enabled:
                llm_intent = await self.llm.parse_search_query(query)
                if llm_intent is not None:
                    if not parsed.genres and llm_intent.genres:
                        parsed.genres = llm_intent.genres
                    if not parsed.languages and llm_intent.languages:
                        parsed.languages = llm_intent.languages
                    if parsed.max_runtime is None and llm_intent.max_runtime is not None:
                        parsed.max_runtime = llm_intent.max_runtime
                    if parsed.min_runtime is None and llm_intent.min_runtime is not None:
                        parsed.min_runtime = llm_intent.min_runtime
                    if parsed.min_year is None and llm_intent.min_year is not None:
                        parsed.min_year = llm_intent.min_year
                    if parsed.max_year is None and llm_intent.max_year is not None:
                        parsed.max_year = llm_intent.max_year

            movies = await self.catalog_repo.list_all_movies(include_adult=include_adult, limit=500)
            filtered = []
            for m in movies:
                m_genres = {g.name.lower() for g in (m.genres or [])}
                if parsed.genres and not any(g.lower() in m_genres for g in parsed.genres):
                    continue
                if parsed.languages and m.language.lower() not in {x.lower() for x in parsed.languages}:
                    continue
                if parsed.max_runtime is not None and (m.runtime is None or m.runtime > parsed.max_runtime):
                    continue
                if parsed.min_runtime is not None and (m.runtime is None or m.runtime < parsed.min_runtime):
                    continue
                if parsed.min_year is not None and (m.release_date is None or m.release_date.year < parsed.min_year):
                    continue
                if parsed.max_year is not None and (m.release_date is None or m.release_date.year > parsed.max_year):
                    continue
                filtered.append(m)

            if not filtered:
                return SearchResponse(
                    query=query,
                    parsed_constraints={
                        "genres": parsed.genres,
                        "languages": parsed.languages,
                        "min_runtime": parsed.min_runtime,
                        "max_runtime": parsed.max_runtime,
                        "min_year": parsed.min_year,
                        "max_year": parsed.max_year,
                    },
                    items=[],
                )

            q_tokens = [t for t in parsed.cleaned_query.lower().split() if len(t) > 1]
            lexical_scored: list[tuple[str, float]] = []
            for m in filtered:
                haystack = f"{m.title} {m.overview} {' '.join(g.name for g in (m.genres or []))} {' '.join(m.keywords or [])}".lower()
                title_lower = m.title.lower()
                hits = sum(2.0 if tok in title_lower else (1.0 if tok in haystack else 0.0) for tok in q_tokens)
                lexical_scored.append((str(m.id), hits))
            lexical_scored.sort(key=lambda kv: (-kv[1], kv[0]))
            lexical_ids = [mid for mid, sc in lexical_scored if sc > 0]

            q_vec = np.asarray(embedding_service.encode_one(parsed.cleaned_query), dtype=np.float32)
            emb_map = await self.catalog_repo.get_embeddings_map(
                [m.id for m in filtered], self.settings.embedding_version
            )
            vector_scored: list[tuple[str, float]] = []
            for m in filtered:
                m_emb = emb_map.get(m.id)
                sim = cosine_to_unit_score(q_vec, np.asarray(m_emb, dtype=np.float32)) if m_emb else 0.5
                vector_scored.append((str(m.id), sim))
            vector_scored.sort(key=lambda kv: (-kv[1], kv[0]))
            vector_ids = [mid for mid, _ in vector_scored]

            fused = reciprocal_rank_fusion([lexical_ids, vector_ids])
            movie_by_id = {str(m.id): m for m in filtered}
            lex_set = set(lexical_ids[:20])

            results: list[SearchResultItem] = []
            for mid, score in fused[: max(1, min(limit, 50))]:
                m = movie_by_id[mid]
                reasons: list[str] = []
                if mid in lex_set:
                    reasons.append("Matches search keywords")
                reasons.append("Semantically similar to query")
                if parsed.genres:
                    reasons.append(f"Matches genre constraint: {', '.join(parsed.genres)}")
                if parsed.max_runtime:
                    reasons.append(f"Within {parsed.max_runtime} min runtime limit")
                results.append(
                    SearchResultItem(
                        movie=movie_to_summary(m),
                        score=round(score, 6),
                        reasons=reasons[:3],
                    )
                )

            return SearchResponse(
                query=query,
                parsed_constraints={
                    "genres": parsed.genres,
                    "languages": parsed.languages,
                    "min_runtime": parsed.min_runtime,
                    "max_runtime": parsed.max_runtime,
                    "min_year": parsed.min_year,
                    "max_year": parsed.max_year,
                },
                items=results,
            )
