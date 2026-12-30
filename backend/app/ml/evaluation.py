from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from app.ml.embeddings import DeterministicHashEncoder, build_movie_embedding_text
from app.ml.ranking import (
    CandidateItem,
    cosine_to_unit_score,
    rank_and_diversify_deck,
    score_candidates_for_group,
)


@dataclass
class EvaluationMetrics:
    strategy: str
    recall_at_k: float
    ndcg_at_k: float
    catalog_coverage: float
    intra_list_diversity: float
    worst_member_satisfaction: float


def recall_at_k(recommended: list[str], relevant: set[str], k: int) -> float:
    if not relevant:
        return 0.0
    hits = sum(1 for item in recommended[:k] if item in relevant)
    return hits / len(relevant)


def ndcg_at_k(recommended: list[str], relevant: set[str], k: int) -> float:
    if not relevant:
        return 0.0
    dcg = 0.0
    for idx, item in enumerate(recommended[:k], start=1):
        if item in relevant:
            dcg += 1.0 / math.log2(idx + 1)
    ideal_hits = min(len(relevant), k)
    idcg = sum(1.0 / math.log2(idx + 1) for idx in range(1, ideal_hits + 1))
    return dcg / idcg if idcg > 0 else 0.0


def intra_list_diversity(recommended: list[str], emb_map: dict[str, list[float]]) -> float:
    vecs = [np.asarray(emb_map[mid], dtype=np.float32) for mid in recommended if mid in emb_map]
    if len(vecs) < 2:
        return 0.0
    dists: list[float] = []
    for i in range(len(vecs)):
        for j in range(i + 1, len(vecs)):
            ni = float(np.linalg.norm(vecs[i]))
            nj = float(np.linalg.norm(vecs[j]))
            if ni > 1e-9 and nj > 1e-9:
                cos = float(np.dot(vecs[i], vecs[j]) / (ni * nj))
                dists.append(max(0.0, 1.0 - cos))
    return float(sum(dists) / len(dists)) if dists else 0.0


def build_synthetic_fixture() -> tuple[list[CandidateItem], list[list[float]], set[str]]:
    encoder = DeterministicHashEncoder(dim=384)
    raw_movies = [
        ("m01", "Quantum Heist", "Sci-fi thriller heist across time loops", ["Science Fiction", "Thriller"], 8.4, 2400, 95.0),
        ("m02", "Space Comedy Express", "Hilarious sci-fi comedy aboard a broken starship", ["Science Fiction", "Comedy"], 7.9, 1500, 82.0),
        ("m03", "Laughing Detective", "Lighthearted mystery comedy in Paris", ["Comedy", "Mystery"], 7.5, 900, 68.0),
        ("m04", "Dark Slasher Night", "Brutal midnight horror in a cabin", ["Horror"], 6.1, 3200, 120.0),
        ("m05", "Galactic Odyssey", "Deep space exploration drama", ["Science Fiction", "Drama"], 8.2, 1800, 90.0),
        ("m06", "Romantic Rain", "Slow-burn romance in autumn", ["Romance", "Drama"], 7.6, 1100, 74.0),
        ("m07", "Cyberpunk Laughs", "Futuristic comedy adventure with robots", ["Science Fiction", "Comedy", "Adventure"], 8.0, 1400, 79.0),
        ("m08", "Blockbuster Explosion", "Pure summer action spectacle", ["Action"], 6.8, 5000, 150.0),
        ("m09", "Cozy Mystery Kitchen", "Warm comedy whodunit in a bakery", ["Comedy", "Mystery"], 7.4, 600, 50.0),
        ("m10", "Starlight Standup", "Sci-fi satire comedy on Mars colony", ["Science Fiction", "Comedy"], 7.8, 800, 60.0),
    ]

    candidates: list[CandidateItem] = []
    for mid, title, overview, genres, va, vc, pop in raw_movies:
        text = build_movie_embedding_text(title=title, overview=overview, genres=genres)
        emb = encoder.encode([text])[0]
        candidates.append(
            CandidateItem(
                movie_id=mid,
                title=title,
                embedding=emb,
                vote_average=va,
                vote_count=vc,
                popularity=pop,
                genres=genres,
            )
        )

    u_a = encoder.encode(["Genres: Science Fiction | Synopsis: futuristic space time sci-fi"])[0]
    u_b = encoder.encode(["Genres: Comedy | Synopsis: hilarious lighthearted laughs comedy"])[0]
    relevant_group = {"m02", "m07", "m10"}
    return candidates, [u_a, u_b], relevant_group


def run_offline_baseline_comparison(k: int = 5) -> list[EvaluationMetrics]:
    candidates, user_vecs, relevant = build_synthetic_fixture()
    emb_map = {c.movie_id: c.embedding for c in candidates if c.embedding is not None}
    u_arrays = [np.asarray(u, dtype=np.float32) for u in user_vecs]

    def evaluate(name: str, ordered_ids: list[str]) -> EvaluationMetrics:
        top_k = ordered_ids[:k]
        member_avgs: list[float] = []
        for u in u_arrays:
            scores = [
                cosine_to_unit_score(u, np.asarray(emb_map[mid], dtype=np.float32))
                for mid in top_k
                if mid in emb_map
            ]
            member_avgs.append(sum(scores) / len(scores) if scores else 0.0)

        return EvaluationMetrics(
            strategy=name,
            recall_at_k=round(recall_at_k(top_k, relevant, k), 4),
            ndcg_at_k=round(ndcg_at_k(top_k, relevant, k), 4),
            catalog_coverage=round(len(set(top_k)) / len(candidates), 4),
            intra_list_diversity=round(intra_list_diversity(top_k, emb_map), 4),
            worst_member_satisfaction=round(min(member_avgs), 4),
        )

    pop_ids = [c.movie_id for c in sorted(candidates, key=lambda c: (-c.popularity, c.movie_id))]
    indiv_ids = [r.movie_id for r in score_candidates_for_group(candidates, [user_vecs[0]])]
    mean_only_ids = [
        r.movie_id
        for r in score_candidates_for_group(
            candidates, user_vecs, w_mean=0.80, w_min=0.0, w_quality=0.10, w_novelty=0.10
        )
    ]
    fair_ids = [r.movie_id for r in rank_and_diversify_deck(candidates, user_vecs, limit=k)]

    return [
        evaluate("popularity", pop_ids),
        evaluate("individual_content_based", indiv_ids),
        evaluate("mean_only_group", mean_only_ids),
        evaluate("fairness_aware_group_mmr", fair_ids),
    ]
