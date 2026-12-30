from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

import numpy as np

NEUTRAL_USER_SCORE = 0.50


@dataclass
class CandidateItem:
    movie_id: str
    title: str
    embedding: list[float] | None
    vote_average: float
    vote_count: int
    popularity: float
    genres: list[str] = field(default_factory=list)
    language: str = "en"
    runtime: int | None = None
    release_year: int | None = None
    seen_by_ratio: float = 0.0


@dataclass
class RankedCandidate:
    movie_id: str
    score: float
    mean_user_score: float
    min_user_score: float
    quality_prior: float
    novelty: float
    reasons: list[str]


def cosine_to_unit_score(a: np.ndarray, b: np.ndarray) -> float:
    na = float(np.linalg.norm(a))
    nb = float(np.linalg.norm(b))
    if na <= 1e-9 or nb <= 1e-9:
        return NEUTRAL_USER_SCORE
    cos = float(np.dot(a, b) / (na * nb))
    cos = max(-1.0, min(1.0, cos))
    return 0.5 * (cos + 1.0)


def bayesian_quality_prior(
    vote_average: float,
    vote_count: int,
    prior_mean: float = 6.5,
    prior_weight: float = 150.0,
) -> float:
    v = max(0.0, float(vote_count))
    r = max(0.0, min(10.0, float(vote_average)))
    weighted = (v / (v + prior_weight)) * r + (prior_weight / (v + prior_weight)) * prior_mean
    return max(0.0, min(1.0, weighted / 10.0))


def compute_novelty_score(popularity: float, seen_by_ratio: float = 0.0) -> float:
    unseen_bonus = max(0.0, min(1.0, 1.0 - seen_by_ratio))
    pop_factor = 1.0 / (1.0 + max(0.0, popularity) / 200.0)
    return max(0.0, min(1.0, 0.7 * unseen_bonus + 0.3 * pop_factor))


def _build_grounded_reasons(
    cand: CandidateItem,
    mean_u: float,
    min_u: float,
    quality: float,
    user_count: int,
) -> list[str]:
    reasons: list[str] = []
    if user_count > 1 and min_u >= 0.62:
        reasons.append("Strong consensus fit across all group members")
    elif mean_u >= 0.60:
        reasons.append("Matches your taste profile")
    if quality >= 0.72 and cand.vote_count >= 50:
        reasons.append(f"Highly rated ({cand.vote_average:.1f}/10 across {cand.vote_count:,} votes)")
    if cand.genres:
        reasons.append(f"Genres: {', '.join(cand.genres[:3])}")
    if cand.runtime:
        reasons.append(f"Runtime: {cand.runtime} min")
    if not reasons:
        reasons.append("Matches active room filters")
    return reasons[:3]


def score_candidates_for_group(
    candidates: list[CandidateItem],
    user_vectors: Sequence[list[float] | None],
    *,
    w_mean: float = 0.50,
    w_min: float = 0.30,
    w_quality: float = 0.10,
    w_novelty: float = 0.10,
) -> list[RankedCandidate]:
    parsed_users: list[np.ndarray | None] = []
    for vec in user_vectors:
        if vec is not None and any(abs(x) > 1e-9 for x in vec):
            parsed_users.append(np.asarray(vec, dtype=np.float32))
        else:
            parsed_users.append(None)

    ranked: list[RankedCandidate] = []
    for cand in candidates:
        cand_vec = (
            np.asarray(cand.embedding, dtype=np.float32)
            if cand.embedding is not None and any(abs(x) > 1e-9 for x in cand.embedding)
            else None
        )

        if not parsed_users:
            user_scores = [NEUTRAL_USER_SCORE]
        else:
            user_scores = []
            for uvec in parsed_users:
                if uvec is None or cand_vec is None or uvec.shape != cand_vec.shape:
                    user_scores.append(NEUTRAL_USER_SCORE)
                else:
                    user_scores.append(cosine_to_unit_score(uvec, cand_vec))

        mean_u = float(sum(user_scores) / len(user_scores))
        min_u = float(min(user_scores))
        quality = bayesian_quality_prior(cand.vote_average, cand.vote_count)
        novelty = compute_novelty_score(cand.popularity, cand.seen_by_ratio)

        score = (w_mean * mean_u) + (w_min * min_u) + (w_quality * quality) + (w_novelty * novelty)
        reasons = _build_grounded_reasons(cand, mean_u, min_u, quality, len(parsed_users))
        ranked.append(
            RankedCandidate(
                movie_id=cand.movie_id,
                score=round(score, 6),
                mean_user_score=round(mean_u, 4),
                min_user_score=round(min_u, 4),
                quality_prior=round(quality, 4),
                novelty=round(novelty, 4),
                reasons=reasons,
            )
        )

    ranked.sort(key=lambda r: (-r.score, r.movie_id))
    return ranked


def diversify_with_mmr(
    ranked: list[RankedCandidate],
    embeddings_by_id: dict[str, list[float] | None],
    limit: int,
    lambda_mult: float = 0.75,
) -> list[RankedCandidate]:
    if limit <= 0 or not ranked:
        return []
    if len(ranked) <= 1:
        return ranked[:limit]

    vecs: dict[str, np.ndarray | None] = {}
    for item in ranked:
        raw = embeddings_by_id.get(item.movie_id)
        if raw is not None and any(abs(x) > 1e-9 for x in raw):
            arr = np.asarray(raw, dtype=np.float32)
            norm = float(np.linalg.norm(arr))
            vecs[item.movie_id] = arr / norm if norm > 1e-9 else None
        else:
            vecs[item.movie_id] = None

    selected: list[RankedCandidate] = [ranked[0]]
    remaining: list[RankedCandidate] = list(ranked[1:])

    while remaining and len(selected) < limit:
        best_idx = 0
        best_mmr = -1e9
        best_movie_id = remaining[0].movie_id

        for idx, cand in enumerate(remaining):
            c_vec = vecs.get(cand.movie_id)
            max_sim = 0.0
            if c_vec is not None:
                for sel in selected:
                    s_vec = vecs.get(sel.movie_id)
                    if s_vec is not None and s_vec.shape == c_vec.shape:
                        sim = float(np.dot(c_vec, s_vec))
                        if sim > max_sim:
                            max_sim = sim
            mmr = (lambda_mult * cand.score) - ((1.0 - lambda_mult) * max_sim)
            if mmr > best_mmr + 1e-12 or (abs(mmr - best_mmr) <= 1e-12 and cand.movie_id < best_movie_id):
                best_mmr = mmr
                best_idx = idx
                best_movie_id = cand.movie_id

        selected.append(remaining.pop(best_idx))

    return selected


def rank_and_diversify_deck(
    candidates: list[CandidateItem],
    user_vectors: Sequence[list[float] | None],
    limit: int = 40,
    lambda_mult: float = 0.75,
    weights: dict[str, Any] | None = None,
) -> list[RankedCandidate]:
    w = weights or {}
    scored = score_candidates_for_group(
        candidates,
        user_vectors,
        w_mean=float(w.get("w_mean", 0.50)),
        w_min=float(w.get("w_min", 0.30)),
        w_quality=float(w.get("w_quality", 0.10)),
        w_novelty=float(w.get("w_novelty", 0.10)),
    )
    emb_map = {c.movie_id: c.embedding for c in candidates}
    return diversify_with_mmr(scored, emb_map, limit=limit, lambda_mult=lambda_mult)
