from __future__ import annotations

from celery import Celery
from celery.schedules import crontab

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "watchuwatchin",
    broker=settings.effective_celery_broker,
    backend=settings.effective_celery_backend,
    include=["app.workers.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_routes={
        "app.workers.tasks.refresh_popular_catalog": {"queue": "catalog"},
        "app.workers.tasks.refresh_movie_providers": {"queue": "catalog"},
        "app.workers.tasks.generate_missing_embeddings": {"queue": "embeddings"},
        "app.workers.tasks.dispatch_notification": {"queue": "notifications"},
        "app.workers.tasks.run_maintenance_cleanup": {"queue": "maintenance"},
    },
    beat_schedule={
        "refresh-popular-catalog-every-6h": {
            "task": "app.workers.tasks.refresh_popular_catalog",
            "schedule": crontab(minute=0, hour="*/6"),
        },
        "generate-missing-embeddings-hourly": {
            "task": "app.workers.tasks.generate_missing_embeddings",
            "schedule": crontab(minute=15),
        },
        "maintenance-cleanup-every-30m": {
            "task": "app.workers.tasks.run_maintenance_cleanup",
            "schedule": crontab(minute="*/30"),
        },
    },
)
