from __future__ import annotations

import hashlib
import re
from typing import Any

import numpy as np

from app.core.config import Settings, get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)

TOKEN_RE = re.compile(r"[a-z0-9]+")


def build_movie_embedding_text(
    *,
    title: str,
    overview: str,
    genres: list[str],
    keywords: list[str] | None = None,
    cast_crew: dict[str, Any] | None = None,
) -> str:
    parts = [f"Title: {title.strip()}"]
    if genres:
        parts.append(f"Genres: {', '.join(sorted(set(g.strip() for g in genres if g.strip())))}")
    if keywords:
        parts.append(f"Keywords: {', '.join(sorted(set(k.strip() for k in keywords if k.strip())))}")
    if cast_crew:
        directors = cast_crew.get("directors") or []
        cast = cast_crew.get("cast") or []
        if directors:
            parts.append(f"Directors: {', '.join(directors[:3])}")
        if cast:
            parts.append(f"Cast: {', '.join(cast[:6])}")
    if overview:
        parts.append(f"Synopsis: {overview.strip()}")
    return " | ".join(parts)


def compute_content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def l2_normalize(vec: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(vec))
    if norm <= 1e-12:
        return np.zeros_like(vec, dtype=np.float32)
    return (vec / norm).astype(np.float32)


class DeterministicHashEncoder:

    def __init__(self, dim: int = 384) -> None:
        self.dim = dim

    def _encode_one(self, text: str) -> np.ndarray:
        vec = np.zeros(self.dim, dtype=np.float32)
        tokens = TOKEN_RE.findall(text.lower())
        if not tokens:
            return vec

        features: list[tuple[str, float]] = []
        for tok in tokens:
            features.append((f"w:{tok}", 1.5))
            if len(tok) >= 4:
                for i in range(len(tok) - 2):
                    features.append((f"c:{tok[i : i + 3]}", 0.35))
        for i in range(len(tokens) - 1):
            features.append((f"b:{tokens[i]}_{tokens[i + 1]}", 1.0))

        for feat, weight in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(digest[:4], "little") % self.dim
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[idx] += sign * weight

        return l2_normalize(vec)

    def encode(self, texts: list[str]) -> list[list[float]]:
        return [self._encode_one(t).tolist() for t in texts]


class EmbeddingService:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.dim = self.settings.embedding_dim
        self.model_version = self.settings.embedding_version
        self._st_model: Any = None
        self._fallback = DeterministicHashEncoder(dim=self.dim)

    def _load_st_model(self) -> Any:
        if self._st_model is not None:
            return self._st_model
        if not self.settings.use_sentence_transformers:
            return None
        try:
            from sentence_transformers import SentenceTransformer

            self._st_model = SentenceTransformer(self.settings.embedding_model)
            return self._st_model
        except Exception as exc:
            logger.warning("SentenceTransformer unavailable, using deterministic encoder: %s", exc)
            return None

    def encode_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        model = self._load_st_model()
        if model is not None:
            arr = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
            return [[float(x) for x in row] for row in arr]
        return self._fallback.encode(texts)

    def encode_one(self, text: str) -> list[float]:
        return self.encode_texts([text])[0]


embedding_service = EmbeddingService()
