from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from app.models.tables import OutboxEvent


def build_event_envelope(
    *,
    event_type: str,
    room_id: uuid.UUID | str,
    payload: dict[str, Any],
    seq: int | None = None,
    event_id: uuid.UUID | str | None = None,
    occurred_at: datetime | None = None,
) -> dict[str, Any]:
    ts = occurred_at or datetime.now(UTC)
    return {
        "type": event_type,
        "event_id": str(event_id or uuid.uuid4()),
        "seq": seq,
        "room_id": str(room_id),
        "payload": payload,
        "occurred_at": ts.isoformat(),
    }


def outbox_to_envelope(ev: OutboxEvent) -> dict[str, Any]:
    return build_event_envelope(
        event_type=ev.type,
        room_id=ev.room_id,
        payload=ev.payload,
        seq=ev.sequence,
        event_id=ev.id,
        occurred_at=ev.occurred_at,
    )
