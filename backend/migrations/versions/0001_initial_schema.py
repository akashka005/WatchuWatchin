from __future__ import annotations

from alembic import op

from app.core.db import Base
import app.models  # noqa: F401

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    is_postgres = bind.dialect.name == "postgresql"

    if is_postgres:
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    Base.metadata.create_all(bind=bind)

    if is_postgres:
        op.execute(
            """
            CREATE INDEX IF NOT EXISTS ix_movies_fts_gin
            ON movies
            USING GIN (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(overview, '')))
            """
        )
        op.execute(
            """
            CREATE INDEX IF NOT EXISTS ix_movie_embeddings_hnsw_cosine
            ON movie_embeddings
            USING hnsw (embedding vector_cosine_ops)
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_movie_embeddings_hnsw_cosine")
        op.execute("DROP INDEX IF EXISTS ix_movies_fts_gin")
    Base.metadata.drop_all(bind=bind)
