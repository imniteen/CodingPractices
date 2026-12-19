"""Best-effort request throttling for the auth endpoints.

There are deliberately two layers, because neither is sufficient alone:

* this IP throttle — cheap, blunts scripted bursts, but keyed on something the
  attacker can rotate;
* the per-account lockout in the sign-in route — lives in the database, so it
  holds across workers and restarts, and is keyed on the thing the attacker is
  actually trying to reach.

The in-memory backend counts per process. With N uvicorn workers the effective
limit is N x `limit`, and it resets on deploy. That is a speed bump, not a
control. Set REDIS_URL to make it shared and real.
"""
import logging
import time
from typing import Dict, Optional, Protocol, Tuple

from fastapi import HTTPException, Request, status

from app.core.config import settings

logger = logging.getLogger(__name__)


class RateLimitBackend(Protocol):
    def incr(self, key: str, window_seconds: int) -> Tuple[int, int]:
        """Increment `key` and return `(count_in_window, seconds_until_reset)`."""
        ...


class InMemoryBackend:
    """Fixed-window counter. Single process only — see module docstring."""

    #: Above this many tracked keys, sweep expired entries. Bounds memory under
    #: a distributed attack that would otherwise mint a key per source address.
    _SWEEP_THRESHOLD = 10_000

    def __init__(self) -> None:
        self._buckets: Dict[str, Tuple[int, float]] = {}

    def incr(self, key: str, window_seconds: int) -> Tuple[int, int]:
        # monotonic, not wall clock: a clock adjustment must not hand an
        # attacker a free window.
        now = time.monotonic()
        count, reset_at = self._buckets.get(key, (0, 0.0))
        if now >= reset_at:
            count, reset_at = 0, now + window_seconds
        count += 1
        self._buckets[key] = (count, reset_at)

        if len(self._buckets) > self._SWEEP_THRESHOLD:
            self._buckets = {
                k: v for k, v in self._buckets.items() if v[1] > now
            }

        return count, max(1, int(reset_at - now) + 1)


class RedisBackend:
    """Shared fixed-window counter. Correct across workers and replicas."""

    def __init__(self, url: str) -> None:
        import redis  # imported lazily so redis stays an optional dependency

        self._client = redis.Redis.from_url(url, decode_responses=True)

    def incr(self, key: str, window_seconds: int) -> Tuple[int, int]:
        pipe = self._client.pipeline()
        pipe.incr(key)
        # Only set the TTL on first increment, otherwise every request slides
        # the window forward and the limit never triggers.
        pipe.ttl(key)
        count, ttl = pipe.execute()
        if ttl is None or ttl < 0:
            self._client.expire(key, window_seconds)
            ttl = window_seconds
        return int(count), max(1, int(ttl))


_backend_instance: Optional[RateLimitBackend] = None


def get_backend() -> RateLimitBackend:
    global _backend_instance
    if _backend_instance is None:
        if settings.REDIS_URL:
            _backend_instance = RedisBackend(settings.REDIS_URL)
        else:
            if settings.is_production:
                logger.warning(
                    "Auth rate limiting is in-memory and per-process. Set "
                    "REDIS_URL to enforce limits across workers."
                )
            _backend_instance = InMemoryBackend()
    return _backend_instance


def client_ip(request: Request) -> str:
    """The caller's address, trusting X-Forwarded-For only when configured to.

    Reading the header unconditionally would let any client forge it and reset
    its own counter, which makes the limiter worse than absent — it looks like
    protection and is not.
    """
    if settings.TRUST_PROXY_HEADERS:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def rate_limit(bucket: str, *, limit: int, window_seconds: int):
    """Build a FastAPI dependency that throttles a route by client address.

        @router.post(
            "/signin",
            dependencies=[Depends(rate_limit("signin", limit=10, window_seconds=60))],
        )
    """

    def dependency(request: Request) -> None:
        key = f"authrl:{bucket}:{client_ip(request)}"
        try:
            count, retry_after = get_backend().incr(key, window_seconds)
        except Exception:  # noqa: BLE001
            # A Redis outage must not take sign-in down with it. Fail open and
            # let the per-account lockout carry the load.
            logger.exception("Rate limit backend unavailable; allowing request")
            return
        if count > limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again shortly.",
                headers={"Retry-After": str(retry_after)},
            )

    return dependency
