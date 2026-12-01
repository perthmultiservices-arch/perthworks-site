"""
Web search tool for the Trend Researcher Agent.

Two backends, picked automatically:
  * Serper (Google results)  -> used when SERPER_API_KEY is set (best quality, free tier at serper.dev)
  * DuckDuckGo via `ddgs`    -> free fallback, no key needed (may rate-limit if hammered)

Results are biased to Australia so Perth/WA content surfaces first.
Errors never crash the crew: the agent gets a short message and carries on
with what it already knows (marking those insights as 'evergreen').
"""

from __future__ import annotations

import os
from typing import Literal

import httpx
from crewai.tools import BaseTool
from pydantic import BaseModel, Field

SERPER_ENDPOINTS = {"web": "https://google.serper.dev/search", "news": "https://google.serper.dev/news"}


class WebSearchInput(BaseModel):
    """Arguments the agent can pass to the tool."""

    query: str = Field(..., description="What to search for, e.g. 'microcement bathroom trend TikTok 2026'")
    search_type: Literal["web", "news"] = Field(
        "web", description="'web' for articles/guides, 'news' for recent news and platform updates"
    )
    max_results: int = Field(6, ge=1, le=10, description="Number of results (1-10)")


class WebSearchTool(BaseTool):
    name: str = "web_search"
    description: str = (
        "Search the live web for current trends, platform updates and examples. "
        "Returns title, URL, date (when known) and a snippet for each result. "
        "Use specific queries (platform + topic + year) and cite the URLs you rely on."
    )
    args_schema: type[BaseModel] = WebSearchInput

    def _run(self, query: str, search_type: str = "web", max_results: int = 6) -> str:
        try:
            if os.getenv("SERPER_API_KEY"):
                results = self._search_serper(query, search_type, max_results)
                backend = "serper"
            else:
                results = self._search_duckduckgo(query, search_type, max_results)
                backend = "duckduckgo"
        except Exception as exc:  # network errors, rate limits, missing package...
            return (
                f"Search failed ({type(exc).__name__}: {exc}). Continue with your own expertise and "
                "mark those insights as 'evergreen' (not sourced)."
            )

        if not results:
            return f"No results for '{query}'. Try a broader or differently worded query."

        lines = [f"Results for '{query}' ({search_type}, via {backend}):"]
        for i, r in enumerate(results, 1):
            date_part = f" [{r['date']}]" if r.get("date") else ""
            lines.append(f"{i}. {r['title']}{date_part}\n   {r['url']}\n   {r['snippet']}")
        return "\n".join(lines)

    # ---- backends ------------------------------------------------------------
    @staticmethod
    def _search_serper(query: str, search_type: str, max_results: int) -> list[dict]:
        response = httpx.post(
            SERPER_ENDPOINTS.get(search_type, SERPER_ENDPOINTS["web"]),
            headers={"X-API-KEY": os.environ["SERPER_API_KEY"], "Content-Type": "application/json"},
            json={"q": query, "gl": "au", "hl": "en", "num": max_results},
            timeout=20,
        )
        response.raise_for_status()
        data = response.json()
        items = data.get("news" if search_type == "news" else "organic", [])[:max_results]
        return [
            {"title": it.get("title", ""), "url": it.get("link", ""),
             "snippet": it.get("snippet", ""), "date": it.get("date", "")}
            for it in items
        ]

    @staticmethod
    def _search_duckduckgo(query: str, search_type: str, max_results: int) -> list[dict]:
        from ddgs import DDGS  # imported lazily so the package stays optional

        ddgs = DDGS()
        if search_type == "news":
            items = ddgs.news(query, region="au-en", timelimit="m", max_results=max_results)
            return [
                {"title": it.get("title", ""), "url": it.get("url", ""),
                 "snippet": it.get("body", ""), "date": it.get("date", "")}
                for it in items
            ]
        items = ddgs.text(query, region="au-en", max_results=max_results)
        return [
            {"title": it.get("title", ""), "url": it.get("href", ""), "snippet": it.get("body", ""), "date": ""}
            for it in items
        ]
