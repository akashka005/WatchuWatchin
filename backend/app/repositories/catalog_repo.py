from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.integrations.tmdb import NormalizedMovie, NormalizedProviderOffer
from app.models.tables import Genre, Movie, MovieEmbedding, MovieGenre, WatchProvider


class CatalogRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def upsert_genre(self, provider_id: int, name: str) -> Genre:
        res = await self.session.execute(select(Genre).where(Genre.provider_id == provider_id))
        genre = res.scalar_one_or_none()
        if genre is None:
            genre = Genre(provider_id=provider_id, name=name)
            self.session.add(genre)
            await self.session.flush()
        elif genre.name != name:
            genre.name = name
            await self.session.flush()
        return genre

    async def list_genres(self) -> list[Genre]:
        res = await self.session.execute(select(Genre).order_by(Genre.name))
        return list(res.scalars().all())

    async def upsert_movie(self, norm: NormalizedMovie, content_hash: str | None = None) -> Movie:
        res = await self.session.execute(
            select(Movie).options(selectinload(Movie.genres)).where(Movie.tmdb_id == norm.tmdb_id)
        )
        movie = res.scalar_one_or_none()
        now = datetime.now(UTC)
        if movie is None:
            movie = Movie(
                tmdb_id=norm.tmdb_id,
                title=norm.title,
                original_title=norm.original_title,
                overview=norm.overview,
                release_date=norm.release_date,
                runtime=norm.runtime,
                language=norm.language,
                adult=norm.adult,
                vote_average=norm.vote_average,
                vote_count=norm.vote_count,
                popularity=norm.popularity,
                poster_path=norm.poster_path,
                backdrop_path=norm.backdrop_path,
                keywords=norm.keywords,
                cast_crew=norm.cast_crew,
                content_hash=content_hash,
                metadata_updated_at=now,
            )
            self.session.add(movie)
            await self.session.flush()
        else:
            movie.title = norm.title
            movie.original_title = norm.original_title
            movie.overview = norm.overview
            movie.release_date = norm.release_date
            if norm.runtime is not None:
                movie.runtime = norm.runtime
            movie.language = norm.language
            movie.adult = norm.adult
            movie.vote_average = norm.vote_average
            movie.vote_count = norm.vote_count
            movie.popularity = norm.popularity
            movie.poster_path = norm.poster_path
            movie.backdrop_path = norm.backdrop_path
            if norm.keywords:
                movie.keywords = norm.keywords
            if norm.cast_crew:
                movie.cast_crew = norm.cast_crew
            if content_hash:
                movie.content_hash = content_hash
            movie.metadata_updated_at = now
            await self.session.flush()

        if norm.genre_ids:
            genre_res = await self.session.execute(
                select(Genre).where(Genre.provider_id.in_(norm.genre_ids))
            )
            genres = list(genre_res.scalars().all())
            await self.session.execute(delete(MovieGenre).where(MovieGenre.movie_id == movie.id))
            for g in genres:
                self.session.add(MovieGenre(movie_id=movie.id, genre_id=g.id))
            await self.session.flush()

        await self.session.refresh(movie, attribute_names=["genres"])
        return movie

    async def get_movie(self, movie_id: UUID) -> Movie | None:
        res = await self.session.execute(
            select(Movie).options(selectinload(Movie.genres)).where(Movie.id == movie_id)
        )
        return res.scalar_one_or_none()

    async def get_movies_by_ids(self, movie_ids: list[UUID]) -> dict[UUID, Movie]:
        if not movie_ids:
            return {}
        res = await self.session.execute(
            select(Movie).options(selectinload(Movie.genres)).where(Movie.id.in_(movie_ids))
        )
        return {m.id: m for m in res.scalars().all()}

    async def list_movies(
        self,
        *,
        include_adult: bool = False,
        language: str | None = None,
        genre_provider_id: int | None = None,
        max_runtime: int | None = None,
        min_runtime: int | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> list[Movie]:
        stmt = select(Movie).options(selectinload(Movie.genres))
        if not include_adult:
            stmt = stmt.where(Movie.adult.is_(False))
        if language:
            stmt = stmt.where(Movie.language == language.lower())
        if max_runtime is not None:
            stmt = stmt.where(Movie.runtime.is_not(None), Movie.runtime <= max_runtime)
        if min_runtime is not None:
            stmt = stmt.where(Movie.runtime.is_not(None), Movie.runtime >= min_runtime)
        if genre_provider_id is not None:
            stmt = (
                stmt.join(MovieGenre, MovieGenre.movie_id == Movie.id)
                .join(Genre, Genre.id == MovieGenre.genre_id)
                .where(Genre.provider_id == genre_provider_id)
            )
        stmt = stmt.order_by(Movie.popularity.desc(), Movie.id.asc()).offset(offset).limit(limit)
        res = await self.session.execute(stmt)
        return list(res.scalars().unique().all())

    async def list_all_movies(self, include_adult: bool = False, limit: int = 500) -> list[Movie]:
        stmt = select(Movie).options(selectinload(Movie.genres))
        if not include_adult:
            stmt = stmt.where(Movie.adult.is_(False))
        stmt = stmt.order_by(Movie.popularity.desc(), Movie.id.asc()).limit(limit)
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def upsert_embedding(
        self,
        movie_id: UUID,
        model_version: str,
        embedding: list[float],
        content_hash: str | None = None,
    ) -> MovieEmbedding:
        res = await self.session.execute(
            select(MovieEmbedding).where(
                MovieEmbedding.movie_id == movie_id,
                MovieEmbedding.model_version == model_version,
            )
        )
        row = res.scalar_one_or_none()
        now = datetime.now(UTC)
        if row is None:
            row = MovieEmbedding(
                movie_id=movie_id,
                model_version=model_version,
                embedding=embedding,
                content_hash=content_hash,
                updated_at=now,
            )
            self.session.add(row)
        else:
            row.embedding = embedding
            row.content_hash = content_hash
            row.updated_at = now
        await self.session.flush()
        return row

    async def get_embeddings_map(self, movie_ids: list[UUID], model_version: str) -> dict[UUID, list[float]]:
        if not movie_ids:
            return {}
        res = await self.session.execute(
            select(MovieEmbedding).where(
                MovieEmbedding.movie_id.in_(movie_ids),
                MovieEmbedding.model_version == model_version,
            )
        )
        return {row.movie_id: row.embedding for row in res.scalars().all()}

    async def get_watch_providers(self, movie_id: UUID, region: str) -> list[WatchProvider]:
        res = await self.session.execute(
            select(WatchProvider).where(
                WatchProvider.movie_id == movie_id,
                WatchProvider.region == region.upper(),
            )
        )
        return list(res.scalars().all())

    async def get_provider_ids_by_movie(self, movie_ids: list[UUID], region: str) -> dict[UUID, set[int]]:
        if not movie_ids:
            return {}
        res = await self.session.execute(
            select(WatchProvider.movie_id, WatchProvider.provider_id).where(
                WatchProvider.movie_id.in_(movie_ids),
                WatchProvider.region == region.upper(),
            )
        )
        out: dict[UUID, set[int]] = {}
        for mid, pid in res.all():
            out.setdefault(mid, set()).add(int(pid))
        return out

    async def replace_watch_providers(
        self,
        movie_id: UUID,
        region: str,
        offers: list[NormalizedProviderOffer],
    ) -> list[WatchProvider]:
        region_u = region.upper()
        await self.session.execute(
            delete(WatchProvider).where(
                WatchProvider.movie_id == movie_id,
                WatchProvider.region == region_u,
            )
        )
        now = datetime.now(UTC)
        created: list[WatchProvider] = []
        seen_keys: set[tuple[int, str]] = set()
        for off in offers:
            key = (off.provider_id, off.offer_type)
            if key in seen_keys:
                continue
            seen_keys.add(key)
            wp = WatchProvider(
                movie_id=movie_id,
                region=region_u,
                provider_id=off.provider_id,
                provider_name=off.provider_name,
                logo_path=off.logo_path,
                offer_type=off.offer_type,
                source_link=off.source_link,
                attribution=off.attribution,
                fetched_at=now,
            )
            self.session.add(wp)
            created.append(wp)
        await self.session.flush()
        return created
