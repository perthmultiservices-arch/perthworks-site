"""
Postiz publisher (REST public API).

Postiz (postiz.com, open source) schedules posts to TikTok, Instagram, Facebook
and more. This adapter turns calendar posts into Postiz "create post" requests.

API used (public API, key from Postiz > Settings > Developers > Public API):
    GET  {base}/integrations        list connected channels (id, identifier, name)
    POST {base}/upload-from-url     import media from a public URL -> {id, path}
    POST {base}/upload              upload a local media file      -> {id, path}
    POST {base}/posts               create draft / scheduled post

    base = https://api.postiz.com/public/v1            (Postiz cloud)
         = https://<your-domain>/api/public/v1          (self-hosted)
    Auth header: "Authorization: <API key>"  (no "Bearer" prefix)

Docs: https://docs.postiz.com/public-api  (check provider settings there if
Postiz changes a field: they live in config/publishing.yaml, not in code).
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import httpx

from .base import PublishResult, Publisher

DEFAULT_BASE_URL = "https://api.postiz.com/public/v1"

# Postiz "identifier" of each channel type, in order of preference.
CHANNEL_IDENTIFIERS = {
    "tiktok": ["tiktok"],
    "instagram": ["instagram", "instagram-standalone"],
    "facebook": ["facebook"],
}


class PostizPublisher(Publisher):
    name = "postiz"

    def __init__(self, config: dict[str, Any] | None = None, post_type: str | None = None):
        cfg = config or {}
        self.api_key = os.getenv("POSTIZ_API_KEY", "")
        self.base_url = os.getenv("POSTIZ_API_URL", DEFAULT_BASE_URL).rstrip("/")
        self.post_type = (post_type or cfg.get("post_type") or "draft").lower()
        self.integration_ids = {k: v for k, v in (cfg.get("integration_ids") or {}).items() if v}
        self.instagram_first_comment = bool(cfg.get("instagram_first_comment", True))
        self.settings = cfg.get("settings") or {}
        self._channels: list[dict[str, Any]] | None = None

    # ---- HTTP helpers -----------------------------------------------------------
    def _client(self) -> httpx.Client:
        if not self.api_key:
            raise RuntimeError("POSTIZ_API_KEY is not set in .env")
        return httpx.Client(base_url=self.base_url, headers={"Authorization": self.api_key}, timeout=60)

    def list_channels(self) -> list[dict[str, Any]]:
        """Connected Postiz channels (cached)."""
        if self._channels is None:
            with self._client() as client:
                response = client.get("/integrations")
                response.raise_for_status()
                self._channels = response.json()
        return self._channels

    def integration_id(self, platform: str, dry_run: bool) -> str:
        """Channel id for a platform: from config, else auto-detected."""
        if platform in self.integration_ids:
            return self.integration_ids[platform]
        if dry_run and not self.api_key:
            return f"<{platform}-integration-id>"
        for identifier in CHANNEL_IDENTIFIERS[platform]:
            for channel in self.list_channels():
                if channel.get("identifier") == identifier and not channel.get("disabled"):
                    self.integration_ids[platform] = channel["id"]
                    return channel["id"]
        raise RuntimeError(f"No connected {platform} channel found in Postiz (see --list-channels)")

    def upload_media(self, ref: str) -> dict[str, str]:
        """Upload one media item (public URL or local file path) -> {id, path}."""
        with self._client() as client:
            if ref.startswith(("http://", "https://")):
                response = client.post("/upload-from-url", json={"url": ref})
            else:
                path = Path(ref).expanduser()
                with path.open("rb") as fh:
                    response = client.post("/upload", files={"file": (path.name, fh)})
            response.raise_for_status()
            data = response.json()
        return {"id": data["id"], "path": data["path"]}

    # ---- Payload ----------------------------------------------------------------
    def build_payload(self, post: dict[str, Any], dry_run: bool) -> tuple[dict[str, Any], str]:
        """Translate one calendar post into a Postiz POST /posts body."""
        platform = post["platform"]
        media_refs: list[str] = post.get("media") or []
        post_type = self.post_type
        note = ""

        # TikTok and Instagram cannot publish without a video/photo: keep those as drafts.
        if post_type != "draft" and not media_refs and platform in ("tiktok", "instagram"):
            post_type, note = "draft", "no media attached yet: sent as a draft"

        if dry_run:
            images = [{"id": f"<uploaded:{ref}>", "path": ref} for ref in media_refs]
        else:
            images = [self.upload_media(ref) for ref in media_refs]

        values = [{"content": post["publish_text"], "image": images}]
        if platform == "instagram" and self.instagram_first_comment and post.get("first_comment"):
            values.append({"content": post["first_comment"], "image": []})

        settings = dict(self.settings.get(platform) or {"__type": platform})
        settings.setdefault("__type", platform)

        payload = {
            "type": post_type,
            "date": post["scheduled_at_utc"].replace("Z", ".000Z") if post.get("scheduled_at_utc") else None,
            "shortLink": False,
            "tags": [],
            "posts": [{
                "integration": {"id": self.integration_id(platform, dry_run)},
                "value": values,
                "settings": settings,
            }],
        }
        return payload, note

    # ---- Publish ------------------------------------------------------------------
    def publish_one(self, post: dict[str, Any], dry_run: bool = True) -> PublishResult:
        if not post.get("scheduled_at_utc"):
            return PublishResult(post["post_id"], post["platform"], ok=False, dry_run=dry_run,
                                 message="post has no scheduled time")
        payload, note = self.build_payload(post, dry_run)
        if dry_run:
            return PublishResult(post["post_id"], post["platform"], ok=True, dry_run=True,
                                 message=f"would create Postiz {payload['type']}" + (f" ({note})" if note else ""),
                                 payload=payload)

        with self._client() as client:
            response = client.post("/posts", json=payload)
        if response.status_code >= 400:
            return PublishResult(post["post_id"], post["platform"], ok=False, dry_run=False,
                                 message=f"Postiz error {response.status_code}: {response.text[:300]}", payload=payload)
        data = response.json()
        first = data[0] if isinstance(data, list) and data else data
        external_id = (first or {}).get("postId") or (first or {}).get("id")
        return PublishResult(post["post_id"], post["platform"], ok=True, dry_run=False,
                             message=f"created Postiz {payload['type']}" + (f" ({note})" if note else ""),
                             external_id=external_id, payload=payload)
