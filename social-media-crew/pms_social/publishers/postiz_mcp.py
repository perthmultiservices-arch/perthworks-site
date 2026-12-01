"""
Postiz via MCP: a fifth CrewAI agent that publishes through the Postiz MCP server.

Instead of calling the REST API ourselves (postiz.py), this hands the posts to
an agent that can use Postiz's own MCP tools (list channels, create/schedule
posts). Handy if you already use the Postiz MCP server with Claude, or when
Postiz adds features to MCP before the REST docs catch up.

.env:
    POSTIZ_API_KEY=...                       (Postiz > Settings > Developers > Public API)
    POSTIZ_MCP_URL=https://api.postiz.com/mcp/<your-api-key>   (optional; this is the default)
    POSTIZ_MCP_TRANSPORT=http                (or 'sse' for older/self-hosted servers)

For a deterministic, cheaper path use the REST publisher (`--to postiz`). The
MCP route costs one LLM run per batch.
"""

from __future__ import annotations

import json
import os
from typing import Any

from pydantic import BaseModel, Field

from ..parsing import make_guardrail, parse_model
from .base import PublishResult, Publisher


class _MCPResult(BaseModel):
    post_id: str
    ok: bool
    external_id: str | None = None
    message: str = ""


class _MCPResults(BaseModel):
    results: list[_MCPResult] = Field(default_factory=list)


def postiz_mcp_server():
    """CrewAI MCP server config for Postiz (streamable HTTP or SSE)."""
    from crewai.mcp import MCPServerHTTP, MCPServerSSE

    api_key = os.getenv("POSTIZ_API_KEY", "")
    if not api_key:
        raise RuntimeError("POSTIZ_API_KEY is not set in .env")
    url = os.getenv("POSTIZ_MCP_URL") or f"https://api.postiz.com/mcp/{api_key}"
    headers = {"Authorization": f"Bearer {api_key}"}
    if os.getenv("POSTIZ_MCP_TRANSPORT", "http").lower() == "sse":
        return MCPServerSSE(url=url, headers=headers)
    return MCPServerHTTP(url=url, headers=headers, cache_tools_list=True)


class PostizMCPPublisher(Publisher):
    name = "postiz-mcp"

    def __init__(self, config: dict[str, Any] | None = None, post_type: str | None = None,
                 provider: str | None = None, model: str | None = None, verbose: bool = False):
        cfg = config or {}
        self.post_type = (post_type or cfg.get("post_type") or "draft").lower()
        self.provider, self.model, self.verbose = provider, model, verbose

    @staticmethod
    def _brief(post: dict[str, Any]) -> dict[str, Any]:
        """The fields the agent needs for one post."""
        return {
            "post_id": post["post_id"], "platform": post["platform"],
            "scheduled_at_utc": post.get("scheduled_at_utc"), "text": post["publish_text"],
            "first_comment": post.get("first_comment"), "media": post.get("media") or [],
        }

    def publish_one(self, post: dict[str, Any], dry_run: bool = True) -> PublishResult:
        return self.publish_many([post], dry_run)[0]

    def publish_many(self, posts: list[dict[str, Any]], dry_run: bool = True) -> list[PublishResult]:
        briefs = [self._brief(p) for p in posts]
        if dry_run:
            return [PublishResult(b["post_id"], b["platform"], ok=True, dry_run=True,
                                  message=f"would ask the Postiz MCP agent to create a {self.post_type}", payload=b)
                    for b in briefs]

        from crewai import Agent, Crew, Process, Task

        from ..llm import build_llm, resolve_llm_choice

        llm = build_llm(resolve_llm_choice(self.provider, self.model))
        agent = Agent(
            role="Social Media Publisher",
            goal="Load each approved post into Postiz exactly as written, on the right channel and time.",
            backstory="You operate Postiz for Perth Multi Services. You never change the wording of a post, "
                      "and you report exactly what happened for every post.",
            llm=llm, mcps=[postiz_mcp_server()], allow_delegation=False, verbose=self.verbose,
        )
        task = Task(
            description=(
                f"Use the Postiz tools to create each post below as a '{self.post_type}'.\n"
                "1. List the connected channels and match each post's platform (tiktok, instagram, facebook).\n"
                "2. Create one Postiz post per item, at scheduled_at_utc, with `text` as the content, unchanged.\n"
                "   For Instagram, add `first_comment` as the first comment if the tool supports comments.\n"
                "   Attach `media` items if any are given.\n"
                "3. If something fails, keep going and report the error for that post.\n\n"
                f"POSTS:\n{json.dumps(briefs, indent=2, ensure_ascii=False)}"
            ),
            expected_output='ONLY JSON: {"results": [{"post_id": "ig-01", "ok": true, "external_id": "...", "message": "..."}]}',
            agent=agent,
            guardrail=make_guardrail(_MCPResults),
            guardrail_max_retries=1,
        )
        Crew(agents=[agent], tasks=[task], process=Process.sequential, tracing=False,
             verbose=self.verbose).kickoff()

        reported = {r.post_id: r for r in parse_model(task.output.raw, _MCPResults).results}
        results = []
        for b in briefs:
            r = reported.get(b["post_id"])
            results.append(PublishResult(b["post_id"], b["platform"], ok=bool(r and r.ok), dry_run=False,
                                         message=r.message if r else "agent did not report this post",
                                         external_id=r.external_id if r else None, payload=b))
        return results
