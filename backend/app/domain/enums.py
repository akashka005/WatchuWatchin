from __future__ import annotations

from enum import StrEnum


class PrincipalKind(StrEnum):
    USER = "user"
    GUEST = "guest"


class RoomStatus(StrEnum):
    LOBBY = "LOBBY"
    ACTIVE = "ACTIVE"
    CLOSED = "CLOSED"
    EXPIRED = "EXPIRED"


class RoomRole(StrEnum):
    HOST = "host"
    MEMBER = "member"
    GUEST = "guest"


class RoundStatus(StrEnum):
    CREATED = "CREATED"
    VOTING = "VOTING"
    MATCHED = "MATCHED"
    FINALIZED = "FINALIZED"
    CANCELLED = "CANCELLED"


class ConsensusRule(StrEnum):
    UNANIMOUS = "unanimous"
    MAJORITY = "majority"
    CUSTOM = "custom"


class VoteDecision(StrEnum):
    LIKE = "like"
    PASS = "pass"
    SUPER_LIKE = "super_like"


class LibraryStatus(StrEnum):
    WATCHLIST = "watchlist"
    WATCHED = "watched"
    DROPPED = "dropped"


class OfferType(StrEnum):
    FLATRATE = "flatrate"
    RENT = "rent"
    BUY = "buy"
    FREE = "free"
    ADS = "ads"


class EventType(StrEnum):
    ROOM_MEMBER_JOINED = "room.member_joined"
    ROOM_MEMBER_LEFT = "room.member_left"
    ROOM_SETTINGS_CHANGED = "room.settings_changed"
    ROUND_STARTED = "round.started"
    VOTE_PROGRESS = "vote.progress"
    MATCH_CREATED = "match.created"
    MATCH_REVOKED = "match.revoked"
    ROUND_FINALIZED = "round.finalized"
    ROUND_CANCELLED = "round.cancelled"
    ROOM_CLOSED = "room.closed"
    PRESENCE_CHANGED = "presence.changed"
