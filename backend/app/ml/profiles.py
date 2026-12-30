from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import UTC, datetime

import numpy as np

from app.ml.embeddings import l2_normalize


@dataclass(frozen=True)
class PreferenceSignal:
    embedding: list[float]
    weight: float
    occurred_at: datetime


def compute_time_decay(occurred_at: datetime, now: datetime | None = None, half_life_days: float = 90.0) -> float:
    ref = now or datetime.now(UTC)
    occ = occurred_at if occurred_at.tzinfo is not None else occurred_at.replace(tzinfo=UTC)
    age_days = max(0.0, (ref - occ).total_seconds() / 86400.0)
    return math.exp(-math.log(2.0) * (age_days / half_life_days))


def build_preference_vector(
    signals: list[PreferenceSignal],
    dim: int = 384,
    negative_scale: float = 0.25,
    now: datetime | None = None,
) -> list[float]:
    pos_acc = np.zeros(dim, dtype=np.float32)
    pos_weight_sum = 0.0
    neg_acc = np.zeros(dim, dtype=np.float32)
    neg_weight_sum = 0.0

    for sig in signals:
        if len(sig.embedding) != dim:
            continue
        decay = compute_time_decay(sig.occurred_at, now=now)
        vec = np.asarray(sig.embedding, dtype=np.float32)
        if sig.weight > 0:
            w = sig.weight * decay
            pos_acc += vec * w
            pos_weight_sum += w
        elif sig.weight < 0:
            w = abs(sig.weight) * decay
            neg_acc += vec * w
            neg_weight_sum += w

    if pos_weight_sum <= 1e-9 and neg_weight_sum <= 1e-9:
        return [0.0] * dim

    pos_centroid = l2_normalize(pos_acc / pos_weight_sum) if pos_weight_sum > 1e-9 else np.zeros(dim, dtype=np.float32)
    neg_centroid = l2_normalize(neg_acc / neg_weight_sum) if neg_weight_sum > 1e-9 else np.zeros(dim, dtype=np.float32)

    if pos_weight_sum > 1e-9:
        combined = pos_centroid - (negative_scale * neg_centroid)
    else:
        combined = -negative_scale * neg_centroid

    return l2_normalize(combined).tolist()


def signal_weight_for_library(status: str, rating: float | None) -> float:
    if rating is not None:
        if rating >= 7.0:
            return 1.0 + ((rating - 7.0) / 3.0) * 0.6
        if rating <= 4.0:
            return -0.5
        return 0.25
    if status == "watchlist":
        return 0.85
    if status == "watched":
        return 0.5
    if status == "dropped":
        return -0.4
    return 0.0


def signal_weight_for_vote(decision: str) -> float:
    if decision == "super_like":
        return 1.4
    if decision == "like":
        return 1.0
    if decision == "pass":
        return -0.3
    return 0.0
