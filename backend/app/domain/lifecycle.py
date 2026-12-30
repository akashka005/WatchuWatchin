from __future__ import annotations

from app.core.errors import ConflictError, ForbiddenError
from app.domain.enums import RoomRole, RoomStatus, RoundStatus

ALLOWED_ROOM_TRANSITIONS: dict[RoomStatus, frozenset[RoomStatus]] = {
    RoomStatus.LOBBY: frozenset({RoomStatus.ACTIVE, RoomStatus.CLOSED, RoomStatus.EXPIRED}),
    RoomStatus.ACTIVE: frozenset({RoomStatus.LOBBY, RoomStatus.CLOSED, RoomStatus.EXPIRED}),
    RoomStatus.CLOSED: frozenset(),
    RoomStatus.EXPIRED: frozenset(),
}

ALLOWED_ROUND_TRANSITIONS: dict[RoundStatus, frozenset[RoundStatus]] = {
    RoundStatus.CREATED: frozenset({RoundStatus.VOTING, RoundStatus.CANCELLED}),
    RoundStatus.VOTING: frozenset({RoundStatus.MATCHED, RoundStatus.CANCELLED}),
    RoundStatus.MATCHED: frozenset({RoundStatus.VOTING, RoundStatus.FINALIZED, RoundStatus.CANCELLED}),
    RoundStatus.FINALIZED: frozenset(),
    RoundStatus.CANCELLED: frozenset(),
}

VOTABLE_ROUND_STATUSES: frozenset[RoundStatus] = frozenset({RoundStatus.VOTING, RoundStatus.MATCHED})


def assert_room_transition(current: RoomStatus | str, target: RoomStatus | str) -> None:
    cur = RoomStatus(current)
    tgt = RoomStatus(target)
    if tgt not in ALLOWED_ROOM_TRANSITIONS[cur]:
        raise ConflictError(
            message=f"Cannot transition room from {cur.value} to {tgt.value}",
            code="INVALID_ROOM_TRANSITION",
        )


def assert_round_transition(current: RoundStatus | str, target: RoundStatus | str) -> None:
    cur = RoundStatus(current)
    tgt = RoundStatus(target)
    if tgt not in ALLOWED_ROUND_TRANSITIONS[cur]:
        raise ConflictError(
            message=f"Cannot transition round from {cur.value} to {tgt.value}",
            code="INVALID_ROUND_TRANSITION",
        )


def assert_host_role(role: RoomRole | str) -> None:
    if RoomRole(role) != RoomRole.HOST:
        raise ForbiddenError(
            message="Only the room host can perform this action",
            code="HOST_REQUIRED",
        )


def assert_round_votable(status: RoundStatus | str) -> None:
    st = RoundStatus(status)
    if st not in VOTABLE_ROUND_STATUSES:
        raise ConflictError(
            message=f"Round is in {st.value} state and cannot accept votes",
            code="ROUND_NOT_VOTABLE",
        )
