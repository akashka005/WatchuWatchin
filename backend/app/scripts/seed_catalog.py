from __future__ import annotations

import asyncio
from datetime import date

from app.core.config import get_settings
from app.core.db import db_manager
from app.integrations.tmdb import (
    JUSTWATCH_ATTRIBUTION,
    NormalizedMovie,
    NormalizedProviderOffer,
)
from app.repositories.catalog_repo import CatalogRepository
from app.services.catalog_service import CatalogService

GENRES: list[tuple[int, str]] = [
    (28, "Action"),
    (12, "Adventure"),
    (16, "Animation"),
    (35, "Comedy"),
    (80, "Crime"),
    (18, "Drama"),
    (14, "Fantasy"),
    (27, "Horror"),
    (9648, "Mystery"),
    (10749, "Romance"),
    (878, "Science Fiction"),
    (53, "Thriller"),
]

CATALOG_MOVIES: list[tuple[NormalizedMovie, list[NormalizedProviderOffer]]] = [
    (
        NormalizedMovie(
            tmdb_id=157336,
            title="Interstellar",
            original_title="Interstellar",
            overview="A team of explorers travels through a wormhole in space in an attempt to ensure humanity's survival.",
            release_date=date(2014, 11, 5),
            runtime=169,
            language="en",
            adult=False,
            vote_average=8.4,
            vote_count=35400,
            popularity=182.5,
            poster_path="/src/assets/images/movie_after_horizon_1798537777634.jpg",
            backdrop_path="/src/assets/images/movie_after_horizon_1798537777634.jpg",
            genre_ids=[12, 18, 878],
            keywords=["space", "wormhole", "relativity", "cosmos", "family"],
            cast_crew={"directors": ["Christopher Nolan"], "cast": ["Matthew McConaughey", "Anne Hathaway", "Jessica Chastain"]},
        ),
        [
            NormalizedProviderOffer(8, "Netflix", None, "flatrate", "https://www.themoviedb.org/movie/157336/watch", JUSTWATCH_ATTRIBUTION),
            NormalizedProviderOffer(2, "Apple TV", None, "rent", "https://www.themoviedb.org/movie/157336/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=329865,
            title="Arrival",
            original_title="Arrival",
            overview="Taking place after alien crafts land around the world, an expert linguist is recruited by the military to determine whether they come in peace or are a threat.",
            release_date=date(2016, 11, 10),
            runtime=116,
            language="en",
            adult=False,
            vote_average=7.9,
            vote_count=17800,
            popularity=115.2,
            poster_path="/src/assets/images/movie_static_1798537779473.jpg",
            backdrop_path="/src/assets/images/movie_static_1798537779473.jpg",
            genre_ids=[18, 878, 9648],
            keywords=["linguistics", "aliens", "time", "first contact", "cerebral"],
            cast_crew={"directors": ["Denis Villeneuve"], "cast": ["Amy Adams", "Jeremy Renner", "Forest Whitaker"]},
        ),
        [
            NormalizedProviderOffer(9, "Prime Video", None, "flatrate", "https://www.themoviedb.org/movie/329865/watch", JUSTWATCH_ATTRIBUTION),
            NormalizedProviderOffer(2, "Apple TV", None, "rent", "https://www.themoviedb.org/movie/329865/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=666277,
            title="Past Lives",
            original_title="Past Lives",
            overview="Nora and Hae Sung, two deeply connected childhood friends, are wrest apart after Nora's family emigrates from South Korea. Two decades later, they are reunited in New York for one fateful week.",
            release_date=date(2023, 6, 2),
            runtime=106,
            language="en",
            adult=False,
            vote_average=7.8,
            vote_count=2600,
            popularity=92.4,
            poster_path="/src/assets/images/movie_blue_hour_1798537779846.jpg",
            backdrop_path="/src/assets/images/movie_blue_hour_1798537779846.jpg",
            genre_ids=[18, 10749],
            keywords=["romance", "fate", "new york", "seoul", "intimate"],
            cast_crew={"directors": ["Celine Song"], "cast": ["Greta Lee", "Teo Yoo", "John Magaro"]},
        ),
        [
            NormalizedProviderOffer(11, "MUBI", None, "flatrate", "https://www.themoviedb.org/movie/666277/watch", JUSTWATCH_ATTRIBUTION),
            NormalizedProviderOffer(2, "Apple TV", None, "rent", "https://www.themoviedb.org/movie/666277/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=496243,
            title="Parasite",
            original_title="기생충",
            overview="All unemployed, Ki-taek's family takes peculiar interest in the wealthy and glamorous Parks for their livelihood until they get entangled in an unexpected incident.",
            release_date=date(2019, 5, 30),
            runtime=132,
            language="ko",
            adult=False,
            vote_average=8.5,
            vote_count=18200,
            popularity=145.0,
            poster_path="/src/assets/images/movie_second_chances_1798537780182.jpg",
            backdrop_path="/src/assets/images/movie_second_chances_1798537780182.jpg",
            genre_ids=[35, 53, 18],
            keywords=["satire", "class", "thriller", "unpredictable", "twist"],
            cast_crew={"directors": ["Bong Joon-ho"], "cast": ["Song Kang-ho", "Lee Sun-kyun", "Cho Yeo-jeong"]},
        ),
        [
            NormalizedProviderOffer(15, "Hulu", None, "flatrate", "https://www.themoviedb.org/movie/496243/watch", JUSTWATCH_ATTRIBUTION),
            NormalizedProviderOffer(8, "Netflix", None, "flatrate", "https://www.themoviedb.org/movie/496243/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=120467,
            title="The Grand Budapest Hotel",
            original_title="The Grand Budapest Hotel",
            overview="The adventures of Gustave H, a legendary concierge at a famous hotel in the fictional Republic of Zubrowka, and Zero Moustafa, the lobby boy who becomes his most trusted friend.",
            release_date=date(2014, 2, 26),
            runtime=100,
            language="en",
            adult=False,
            vote_average=8.1,
            vote_count=14800,
            popularity=110.3,
            poster_path="/src/assets/images/movie_the_long_way_1798537781258.jpg",
            backdrop_path="/src/assets/images/movie_the_long_way_1798537781258.jpg",
            genre_ids=[35, 18, 12],
            keywords=["hotel", "heist", "whimsical", "comedy", "europe"],
            cast_crew={"directors": ["Wes Anderson"], "cast": ["Ralph Fiennes", "Tony Revolori", "Saoirse Ronan"]},
        ),
        [
            NormalizedProviderOffer(15, "Hulu", None, "flatrate", "https://www.themoviedb.org/movie/120467/watch", JUSTWATCH_ATTRIBUTION),
            NormalizedProviderOffer(2, "Apple TV", None, "buy", "https://www.themoviedb.org/movie/120467/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=546554,
            title="Knives Out",
            original_title="Knives Out",
            overview="When renowned crime novelist Harlan Thrombey is found dead at his estate just after his 85th birthday, the inquisitive and debonair Detective Benoit Blanc is mysteriously enlisted to investigate.",
            release_date=date(2019, 11, 27),
            runtime=130,
            language="en",
            adult=False,
            vote_average=7.9,
            vote_count=12400,
            popularity=105.6,
            poster_path=None,
            backdrop_path=None,
            genre_ids=[35, 80, 9648],
            keywords=["whodunit", "detective", "family", "mystery", "ensemble"],
            cast_crew={"directors": ["Rian Johnson"], "cast": ["Daniel Craig", "Ana de Armas", "Chris Evans"]},
        ),
        [
            NormalizedProviderOffer(9, "Prime Video", None, "flatrate", "https://www.themoviedb.org/movie/546554/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=129,
            title="Spirited Away",
            original_title="千と千尋の神隠し",
            overview="A young girl, Chihiro, becomes trapped in a strange new world of spirits. When her parents undergo a mysterious transformation, she must call upon the courage she never knew she had to free her family.",
            release_date=date(2001, 7, 20),
            runtime=125,
            language="ja",
            adult=False,
            vote_average=8.5,
            vote_count=16500,
            popularity=138.0,
            poster_path=None,
            backdrop_path=None,
            genre_ids=[16, 14, 12],
            keywords=["anime", "spirits", "magic", "bathhouse", "coming of age"],
            cast_crew={"directors": ["Hayao Miyazaki"], "cast": ["Rumi Hiiragi", "Miyu Irino", "Mari Natsuki"]},
        ),
        [
            NormalizedProviderOffer(8, "Netflix", None, "flatrate", "https://www.themoviedb.org/movie/129/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=76,
            title="Before Sunrise",
            original_title="Before Sunrise",
            overview="A young man and woman meet on a train in Europe, and wind up spending one evening together in Vienna. Unfortunately, both know that this will probably be their only night together.",
            release_date=date(1995, 1, 27),
            runtime=101,
            language="en",
            adult=False,
            vote_average=8.0,
            vote_count=4100,
            popularity=76.5,
            poster_path=None,
            backdrop_path=None,
            genre_ids=[18, 10749],
            keywords=["romance", "vienna", "conversation", "90s", "walking"],
            cast_crew={"directors": ["Richard Linklater"], "cast": ["Ethan Hawke", "Julie Delpy"]},
        ),
        [
            NormalizedProviderOffer(258, "Criterion Channel", None, "flatrate", "https://www.themoviedb.org/movie/76/watch", JUSTWATCH_ATTRIBUTION),
            NormalizedProviderOffer(2, "Apple TV", None, "rent", "https://www.themoviedb.org/movie/76/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=11324,
            title="Shutter Island",
            original_title="Shutter Island",
            overview="World War II soldier-turned-U.S. Marshal Teddy Daniels investigates the disappearance of a patient from a hospital for the criminally insane, but his efforts are compromised by troubling visions.",
            release_date=date(2010, 2, 14),
            runtime=138,
            language="en",
            adult=False,
            vote_average=8.2,
            vote_count=23900,
            popularity=126.4,
            poster_path=None,
            backdrop_path=None,
            genre_ids=[18, 53, 9648],
            keywords=["psychological thriller", "twist", "unpredictable", "island", "mystery"],
            cast_crew={"directors": ["Martin Scorsese"], "cast": ["Leonardo DiCaprio", "Mark Ruffalo", "Ben Kingsley"]},
        ),
        [
            NormalizedProviderOffer(9, "Prime Video", None, "flatrate", "https://www.themoviedb.org/movie/11324/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=545611,
            title="Everything Everywhere All at Once",
            original_title="Everything Everywhere All at Once",
            overview="An aging Chinese immigrant is swept up in an insane adventure, where she alone can save what's important to her by connecting with the lives she could have led in other universes.",
            release_date=date(2022, 3, 24),
            runtime=139,
            language="en",
            adult=False,
            vote_average=7.8,
            vote_count=6500,
            popularity=132.1,
            poster_path=None,
            backdrop_path=None,
            genre_ids=[28, 12, 878, 35],
            keywords=["multiverse", "family", "action", "comedy", "sci-fi"],
            cast_crew={"directors": ["Daniel Kwan", "Daniel Scheinert"], "cast": ["Michelle Yeoh", "Ke Huy Quan", "Stephanie Hsu"]},
        ),
        [
            NormalizedProviderOffer(8, "Netflix", None, "flatrate", "https://www.themoviedb.org/movie/545611/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=264660,
            title="Ex Machina",
            original_title="Ex Machina",
            overview="Caleb, a coder at the world's largest internet company, wins a competition to spend a week at a private mountain retreat belonging to Nathan, the reclusive CEO, to evaluate an AI.",
            release_date=date(2015, 1, 21),
            runtime=108,
            language="en",
            adult=False,
            vote_average=7.6,
            vote_count=13200,
            popularity=88.9,
            poster_path=None,
            backdrop_path=None,
            genre_ids=[18, 878, 53],
            keywords=["ai", "turing test", "sci-fi", "psychological", "minimalist"],
            cast_crew={"directors": ["Alex Garland"], "cast": ["Domhnall Gleeson", "Alicia Vikander", "Oscar Isaac"]},
        ),
        [
            NormalizedProviderOffer(8, "Netflix", None, "flatrate", "https://www.themoviedb.org/movie/264660/watch", JUSTWATCH_ATTRIBUTION),
            NormalizedProviderOffer(2, "Apple TV", None, "rent", "https://www.themoviedb.org/movie/264660/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
    (
        NormalizedMovie(
            tmdb_id=194,
            title="Amélie",
            original_title="Le Fabuleux Destin d'Amélie Poulain",
            overview="At a tiny Parisian café, the adorable yet painfully shy Amélie accidentally discovers a gift for helping others and sets out to orchestrate quiet miracles for the people around her.",
            release_date=date(2001, 4, 25),
            runtime=122,
            language="fr",
            adult=False,
            vote_average=7.9,
            vote_count=11400,
            popularity=81.0,
            poster_path=None,
            backdrop_path=None,
            genre_ids=[35, 10749],
            keywords=["paris", "whimsical", "romance", "feel-good", "french"],
            cast_crew={"directors": ["Jean-Pierre Jeunet"], "cast": ["Audrey Tautou", "Mathieu Kassovitz"]},
        ),
        [
            NormalizedProviderOffer(11, "MUBI", None, "flatrate", "https://www.themoviedb.org/movie/194/watch", JUSTWATCH_ATTRIBUTION),
        ],
    ),
]


async def seed() -> None:
    settings = get_settings()
    async with db_manager.session_factory() as session:
        repo = CatalogRepository(session)
        for gid, gname in GENRES:
            await repo.upsert_genre(gid, gname)
        await session.commit()

        svc = CatalogService(session, settings=settings)
        saved = await svc.ingest_movies_with_embeddings([m for m, _ in CATALOG_MOVIES])

        by_tmdb = {m.tmdb_id: m for m in saved}
        for norm, offers in CATALOG_MOVIES:
            movie = by_tmdb.get(norm.tmdb_id)
            if movie is not None and offers:
                for region in ("US", "IN", "UK"):
                    await repo.replace_watch_providers(movie.id, region, offers)
        await session.commit()
        print(f"Seeded {len(GENRES)} genres, {len(saved)} movies with embeddings & watch providers.")
    await db_manager.dispose()


if __name__ == "__main__":
    asyncio.run(seed())
