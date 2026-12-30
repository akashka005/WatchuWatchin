from __future__ import annotations

import time
from collections import defaultdict
from dataclasses import dataclass, field


@dataclass
class MetricsRegistry:
    counters: dict[str, float] = field(default_factory=lambda: defaultdict(float))
    gauges: dict[str, float] = field(default_factory=lambda: defaultdict(float))
    latencies_ms: dict[str, list[float]] = field(default_factory=lambda: defaultdict(list))

    def inc(self, name: str, amount: float = 1.0) -> None:
        self.counters[name] += amount

    def set_gauge(self, name: str, value: float) -> None:
        self.gauges[name] = value

    def observe_ms(self, name: str, duration_ms: float) -> None:
        bucket = self.latencies_ms[name]
        bucket.append(duration_ms)
        if len(bucket) > 1000:
            del bucket[: len(bucket) - 1000]

    def summary(self) -> dict[str, object]:
        latency_stats: dict[str, dict[str, float]] = {}
        for k, vals in self.latencies_ms.items():
            if not vals:
                continue
            s = sorted(vals)
            p50 = s[int(0.50 * (len(s) - 1))]
            p95 = s[int(0.95 * (len(s) - 1))]
            latency_stats[k] = {
                "count": float(len(s)),
                "p50_ms": round(p50, 2),
                "p95_ms": round(p95, 2),
            }
        return {
            "counters": dict(self.counters),
            "gauges": dict(self.gauges),
            "latencies": latency_stats,
        }

    def render_prometheus(self) -> str:
        lines: list[str] = []
        for k, v in sorted(self.counters.items()):
            lines.append(f"# TYPE ww_{k} counter")
            lines.append(f"ww_{k} {v}")
        for k, v in sorted(self.gauges.items()):
            lines.append(f"# TYPE ww_{k} gauge")
            lines.append(f"ww_{k} {v}")
        for k, vals in sorted(self.latencies_ms.items()):
            if not vals:
                continue
            s = sorted(vals)
            p95 = s[int(0.95 * (len(s) - 1))]
            lines.append(f"# TYPE ww_{k}_p95_ms gauge")
            lines.append(f"ww_{k}_p95_ms {p95:.2f}")
        return "\n".join(lines) + "\n"


metrics = MetricsRegistry()


class Timer:
    def __init__(self, metric_name: str) -> None:
        self.metric_name = metric_name
        self._start = 0.0

    def __enter__(self) -> Timer:
        self._start = time.perf_counter()
        return self

    def __exit__(self, *_: object) -> None:
        elapsed_ms = (time.perf_counter() - self._start) * 1000.0
        metrics.observe_ms(self.metric_name, elapsed_ms)
