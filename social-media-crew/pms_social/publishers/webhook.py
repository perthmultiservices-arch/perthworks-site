"""
Generic webhook publisher: POST each post as JSON to any URL.

Works with Make, Zapier, n8n, Pipedream or your own API, which then forwards
to Buffer, Meta Graph API, Google Sheets, Slack for approval, etc.

.env:
    WEBHOOK_URL=https://hook.eu1.make.com/xxxx
    WEBHOOK_AUTH_HEADER=Authorization: Bearer xyz   (optional, "Name: value")
"""

from __future__ import annotations

import os
from typing import Any

import httpx

from .base import PublishResult, Publisher


class WebhookPublisher(Publisher):
    name = "webhook"

    def __init__(self, config: dict[str, Any] | None = None, business: str | None = None):
        cfg = config or {}
        self.url = os.getenv("WEBHOOK_URL", "")
        self.business = business
        self.include_full_post = bool(cfg.get("include_full_post", True))
        self.headers = {"Content-Type": "application/json"}
        auth = os.getenv("WEBHOOK_AUTH_HEADER", "")
        if ":" in auth:
            name, value = auth.split(":", 1)
            self.headers[name.strip()] = value.strip()

    def build_payload(self, post: dict[str, Any]) -> dict[str, Any]:
        payload = {
            "event": "social_post.ready",
            "business": self.business,
            "post_id": post["post_id"],
            "platform": post["platform"],
            "scheduled_at_local": post.get("scheduled_at_local"),
            "scheduled_at_utc": post.get("scheduled_at_utc"),
            "text": post["publish_text"],
            "first_comment": post.get("first_comment"),
            "media": post.get("media") or [],
            "review_status": post["review"]["status"],
        }
        if self.include_full_post:
            payload["post"] = post
        return payload

    def publish_one(self, post: dict[str, Any], dry_run: bool = True) -> PublishResult:
        payload = self.build_payload(post)
        if dry_run:
            return PublishResult(post["post_id"], post["platform"], ok=True, dry_run=True,
                                 message=f"would POST to {self.url or '<WEBHOOK_URL>'}", payload=payload)
        if not self.url:
            raise RuntimeError("WEBHOOK_URL is not set in .env")
        response = httpx.post(self.url, json=payload, headers=self.headers, timeout=30)
        ok = response.status_code < 400
        external_id = None
        if ok and "application/json" in response.headers.get("content-type", ""):
            body = response.json()
            external_id = str(body.get("id")) if isinstance(body, dict) and body.get("id") else None
        return PublishResult(post["post_id"], post["platform"], ok=ok, dry_run=False,
                             message=f"HTTP {response.status_code}", external_id=external_id, payload=payload)
