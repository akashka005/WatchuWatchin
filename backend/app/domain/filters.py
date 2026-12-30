from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Protocol


class FilterableMovie(Protocol):
    adult: bool
    language: str
    runtime: int | None
    release_date: date | None
    genre_provider_ids: set[int]
    provider_ids: set[int]


@dataclass(frozen=True)
class HardFilterConstraints:
    include_adult: bool = False
    languages: frozenset[str] = field(default_factory=frozenset)
    include_genre_ids: frozenset[int] = field(default_factory=frozenset)
    exclude_genre_ids: frozenset[int] = field(default_factory=frozenset)
    min_runtime: int | None = None
    max_runtime: int | None = None
    min_year: int | None = None
    max_year: int | None = None
    required_provider_ids: frozenset[int] = field(default_factory=frozenset)
    exclude_movie_ids: frozenset[str] = field(default_factory=frozenset)


def passes_hard_filters(
    *,
    movie_id: str,
    adult: bool,
    language: str,
    runtime: int | None,
    release_date: date | None,
    genre_ids: set[int],
    provider_ids: set[int],
    constraints: HardFilterConstraints,
) -> bool:
    if adult and not constraints.include_adult:
        return False

    if movie_id in constraints.exclude_movie_ids:
        return False

    if constraints.exclude_genre_ids and (genre_ids & constraints.exclude_genre_ids):
        return False

    if constraints.languages and language.lower() not in {lang.lower() for lang in constraints.languages}:
        return False

    if constraints.include_genre_ids and not (genre_ids & constraints.include_genre_ids):
        return False

    if constraints.min_runtime is not None and (runtime is None or runtime < constraints.min_runtime):
        return False

    if constraints.max_runtime is not None and (runtime is None or runtime > constraints.max_runtime):
        return False

    if constraints.min_year is not None and (release_date is None or release_date.year < constraints.min_year):
        return False

    if constraints.max_year is not None and (release_date is None or release_date.year > constraints.max_year):
        return False

    return not (
        constraints.required_provider_ids
        and not (provider_ids & constraints.required_provider_ids)
    )
