from __future__ import annotations

import re
from dataclasses import dataclass, field

KNOWN_GENRES: dict[str, str] = {
    "action": "Action",
    "adventure": "Adventure",
    "animation": "Animation",
    "anime": "Animation",
    "comedy": "Comedy",
    "crime": "Crime",
    "documentary": "Documentary",
    "drama": "Drama",
    "family": "Family",
    "fantasy": "Fantasy",
    "history": "History",
    "horror": "Horror",
    "music": "Music",
    "mystery": "Mystery",
    "romance": "Romance",
    "romantic": "Romance",
    "sci-fi": "Science Fiction",
    "scifi": "Science Fiction",
    "science fiction": "Science Fiction",
    "thriller": "Thriller",
    "war": "War",
    "western": "Western",
}

KNOWN_LANGUAGES: dict[str, str] = {
    "english": "en",
    "hindi": "hi",
    "japanese": "ja",
    "korean": "ko",
    "french": "fr",
    "spanish": "es",
    "german": "de",
    "italian": "it",
    "tamil": "ta",
    "telugu": "te",
    "malayalam": "ml",
}


@dataclass
class DeterministicQueryConstraints:
    raw_query: str
    cleaned_query: str
    genres: list[str] = field(default_factory=list)
    languages: list[str] = field(default_factory=list)
    min_runtime: int | None = None
    max_runtime: int | None = None
    min_year: int | None = None
    max_year: int | None = None


def parse_query_constraints(query: str) -> DeterministicQueryConstraints:
    q_lower = query.lower().strip()
    genres: list[str] = []
    languages: list[str] = []
    min_runtime: int | None = None
    max_runtime: int | None = None
    min_year: int | None = None
    max_year: int | None = None

    m_under_min = re.search(r"\b(?:under|below|less than|<)\s+(\d{2,3})\s*(?:min|mins|minutes|m)\b", q_lower)
    if m_under_min:
        max_runtime = int(m_under_min.group(1))
    m_under_hr = re.search(r"\b(?:under|below|less than|<)\s+(\d(?:\.\d)?)\s*(?:hr|hrs|hour|hours|h)\b", q_lower)
    if m_under_hr and max_runtime is None:
        max_runtime = int(float(m_under_hr.group(1)) * 60)

    m_over_min = re.search(r"\b(?:over|above|at least|>)\s+(\d{2,3})\s*(?:min|mins|minutes|m)\b", q_lower)
    if m_over_min:
        min_runtime = int(m_over_min.group(1))

    m_after = re.search(r"\b(?:after|since|from)\s+(19\d{2}|20\d{2})\b", q_lower)
    if m_after:
        min_year = int(m_after.group(1))
    m_before = re.search(r"\b(?:before|until)\s+(19\d{2}|20\d{2})\b", q_lower)
    if m_before:
        max_year = int(m_before.group(1))
    m_decade = re.search(r"\b(19\d0|20\d0)s\b", q_lower)
    if m_decade:
        dec = int(m_decade.group(1))
        min_year = min_year or dec
        max_year = max_year or (dec + 9)
    else:
        m_short_dec = re.search(r"\b([789]0)s\b", q_lower)
        if m_short_dec:
            dec = 1900 + int(m_short_dec.group(1))
            min_year = min_year or dec
            max_year = max_year or (dec + 9)

    for key, canonical in KNOWN_GENRES.items():
        if re.search(rf"\b{re.escape(key)}\b", q_lower) and canonical not in genres:
            genres.append(canonical)

    for key, code in KNOWN_LANGUAGES.items():
        if re.search(rf"\b{re.escape(key)}\b", q_lower) and code not in languages:
            languages.append(code)

    return DeterministicQueryConstraints(
        raw_query=query,
        cleaned_query=query.strip(),
        genres=genres,
        languages=languages,
        min_runtime=min_runtime,
        max_runtime=max_runtime,
        min_year=min_year,
        max_year=max_year,
    )


def reciprocal_rank_fusion(
    ranked_lists: list[list[str]],
    k: int = 60,
) -> list[tuple[str, float]]:
    scores: dict[str, float] = {}
    for rlist in ranked_lists:
        for rank_idx, doc_id in enumerate(rlist, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + (1.0 / (k + rank_idx))
    return sorted(scores.items(), key=lambda kv: (-kv[1], kv[0]))
