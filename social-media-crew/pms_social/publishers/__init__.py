"""
Publishers: send calendar posts to a scheduling tool or posting API.

    postiz      Postiz public REST API (recommended)
    postiz-mcp  Postiz through its MCP server, driven by a CrewAI agent
    webhook     Any URL (Make, Zapier, n8n, your own API)
"""

from __future__ import annotations

from typing import Any

from .base import PublishResult, Publisher
from .postiz import PostizPublisher
from .postiz_mcp import PostizMCPPublisher
from .webhook import WebhookPublisher

PUBLISHERS = ("postiz", "postiz-mcp", "webhook")


def get_publisher(name: str, config: dict[str, Any], **kwargs: Any) -> Publisher:
    """Build a publisher by name. `config` is config/publishing.yaml as a dict."""
    if name == "postiz":
        return PostizPublisher(config.get("postiz"), post_type=kwargs.get("post_type"))
    if name == "postiz-mcp":
        return PostizMCPPublisher(config.get("postiz"), post_type=kwargs.get("post_type"),
                                  provider=kwargs.get("provider"), model=kwargs.get("model"),
                                  verbose=kwargs.get("verbose", False))
    if name == "webhook":
        return WebhookPublisher(config.get("webhook"), business=kwargs.get("business"))
    raise ValueError(f"Unknown publisher '{name}'. Choose from: {', '.join(PUBLISHERS)}")


__all__ = ["PUBLISHERS", "PublishResult", "Publisher", "get_publisher"]
