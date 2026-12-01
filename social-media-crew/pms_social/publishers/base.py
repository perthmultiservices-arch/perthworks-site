"""
Publisher interface: the one thing to implement to support a new posting API.

A publisher receives post entries straight from content_calendar.json (see the
`posts` list) and returns a PublishResult per post. Dry runs build the exact
request without sending it, so you can inspect payloads safely.

To add a new service (Buffer, Metricool, Meta Graph API, ...):
    1. subclass Publisher and implement `publish_one`
    2. register it in publishers/__init__.py
    3. run: python publish.py --to <name>
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class PublishResult:
    post_id: str
    platform: str
    ok: bool
    dry_run: bool
    message: str = ""
    external_id: str | None = None
    payload: dict[str, Any] | None = field(default=None, repr=False)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class Publisher(ABC):
    """Base class for all publishers."""

    name: str = "base"

    @abstractmethod
    def publish_one(self, post: dict[str, Any], dry_run: bool = True) -> PublishResult:
        """Send (or, when dry_run, only prepare) one calendar post."""

    def publish_many(self, posts: list[dict[str, Any]], dry_run: bool = True) -> list[PublishResult]:
        """Default: publish posts one by one. Override for batch APIs."""
        results = []
        for post in posts:
            try:
                results.append(self.publish_one(post, dry_run=dry_run))
            except Exception as exc:  # keep going: one failure shouldn't stop the batch
                results.append(PublishResult(post["post_id"], post["platform"], ok=False, dry_run=dry_run,
                                             message=f"{type(exc).__name__}: {exc}"))
        return results
