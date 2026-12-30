from __future__ import annotations

import math
from collections.abc import Iterable

from app.domain.enums import ConsensusRule, VoteDecision


def compute_threshold(
    eligible_count: int,
    rule: ConsensusRule | str,
    custom_proportion: float | None = None,
) -> int:
    if eligible_count < 1:
        raise ValueError("eligible_count must be at least 1")

    rule_enum = ConsensusRule(rule)
    if rule_enum == ConsensusRule.UNANIMOUS:
        return eligible_count
    if rule_enum == ConsensusRule.MAJORITY:
        return (eligible_count // 2) + 1
    if rule_enum == ConsensusRule.CUSTOM:
        if custom_proportion is None or not (0.0 < custom_proportion <= 1.0):
            raise ValueError("custom_proportion must be in (0.0, 1.0]")
        return max(1, math.ceil(custom_proportion * eligible_count))
    raise ValueError(f"Unsupported consensus rule: {rule}")


def is_positive_vote(decision: VoteDecision | str) -> bool:
    dec = VoteDecision(decision)
    return dec in {VoteDecision.LIKE, VoteDecision.SUPER_LIKE}


def count_positive_votes(decisions: Iterable[VoteDecision | str]) -> int:
    return sum(1 for d in decisions if is_positive_vote(d))


def is_candidate_matched(positive_votes: int, threshold: int) -> bool:
    return positive_votes >= threshold
