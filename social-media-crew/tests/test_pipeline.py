"""
Offline tests: no API keys, no network.

    pytest -q

They cover JSON parsing, the guardrail rules, merging, file output, the
publishers' payloads and a full CrewAI run driven by a fake LLM that replays
the sample data in tests/fixtures.
"""

from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path
from typing import Any

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from crewai.llms.base_llm import BaseLLM  # noqa: E402

from pms_social import tasks  # noqa: E402
from pms_social.assemble import assemble_calendar  # noqa: E402
from pms_social.crew import build_crew  # noqa: E402
from pms_social.parsing import extract_json, make_guardrail, parse_model  # noqa: E402
from pms_social.perth_calendar import week_window  # noqa: E402
from pms_social.publishers import get_publisher  # noqa: E402
from pms_social.schemas import ContentPack, ReviewReport, Schedule, TrendReport  # noqa: E402
from pms_social.settings import FIXTURES_DIR, load_brand  # noqa: E402
from pms_social.writers import write_outputs  # noqa: E402

START = date(2026, 12, 2)


def fixture_text(name: str) -> str:
    return (FIXTURES_DIR / name).read_text(encoding="utf-8")


def fixture(name: str) -> dict[str, Any]:
    return json.loads(fixture_text(name))


@pytest.fixture
def ctx() -> tasks.RunContext:
    brand = load_brand()
    brand["posting_frequency"] = {"tiktok": 2, "instagram": 2, "facebook": 2}  # matches the fixtures
    return tasks.RunContext(mode="weekly", topic=None, window=week_window(START), brand=brand, use_search=False)


@pytest.fixture
def models():
    return (TrendReport.model_validate(fixture("trend_report.json")),
            ContentPack.model_validate(fixture("content_pack.json")),
            Schedule.model_validate(fixture("schedule.json")),
            ReviewReport.model_validate(fixture("review_report.json")))


# ---- parsing ------------------------------------------------------------------
def test_extract_json_handles_fences_and_prose():
    assert extract_json('Sure! Here it is:\n```json\n{"a": 1}\n```\nCheers') == {"a": 1}
    assert extract_json('Final Answer: {"a": {"b": [1, 2]}} trailing') == {"a": {"b": [1, 2]}}
    with pytest.raises(ValueError):
        extract_json("no json here")


def test_guardrail_reports_schema_errors_and_accepts_valid_json():
    guard = make_guardrail(Schedule)
    ok, message = guard('{"strategy_summary": "x"}')
    assert not ok and "posting_windows" in message
    ok, value = guard(fixture_text("schedule.json"))
    assert ok and isinstance(value, Schedule)


# ---- business rules -----------------------------------------------------------
def test_content_rules(ctx, models):
    _, content, _, _ = models
    assert tasks.content_problems(content, ctx) == []

    broken = content.model_copy(deep=True)
    broken.posts[2].instagram.first_comment_hashtags += ["#reels", "#extra1"]
    broken.posts = broken.posts[1:]  # drop tt-01
    problems = " | ".join(tasks.content_problems(broken, ctx))
    assert "missing posts: ['tt-01']" in problems
    assert "Instagram maximum is 5" in problems
    assert "#reels" in problems


def test_schedule_rules(ctx, models):
    _, _, schedule, _ = models

    class _Done:  # stands in for a finished content task
        output = type("O", (), {"raw": fixture_text("content_pack.json")})()

    assert tasks.schedule_problems(schedule, ctx, _Done()) == []
    broken = schedule.model_copy(deep=True)
    broken.slots[0].date = date(2027, 1, 1)
    broken.slots.append(broken.slots[1].model_copy())
    problems = " | ".join(tasks.schedule_problems(broken, ctx, _Done()))
    assert "outside the week" in problems and "scheduled 2 times" in problems


# ---- merge + files ------------------------------------------------------------
def test_assemble_and_write(tmp_path, ctx, models):
    trends, content, schedule, review = models
    cal = assemble_calendar(window=ctx.window, trends=trends, content=content, schedule=schedule, review=review,
                            meta={"business": "Perth Multi Services", "mode": "weekly", "topic": None, "llm": "test"})
    posts = {p["post_id"]: p for p in cal["posts"]}

    assert posts["tt-01"]["scheduled_at_local"] == "2026-12-02T19:30:00+08:00"
    assert posts["tt-01"]["scheduled_at_utc"] == "2026-12-02T11:30:00Z"   # AWST = UTC+8
    assert posts["tt-01"]["placeholders_to_fill"] == ["[suburb]"]
    assert "forever" not in posts["fb-02"]["publish_text"]                  # reviewer rewrite applied
    assert posts["ig-01"]["first_comment"].startswith("#microcement")
    assert "#" not in posts["ig-01"]["publish_text"]
    assert cal["summary"]["review_status"] == {"approved": 4, "needs_attention": 1, "revised": 1}
    assert [d["post_ids"] for d in cal["days"]][0] == ["tt-01"]

    paths = write_outputs(cal, tmp_path)
    assert json.loads(paths["json"].read_text())["posts"][0]["post_id"] == "tt-01"
    md = paths["markdown"].read_text()
    for heading in ("Week at a glance", "Trend insights", "Review notes", "Posts by day", "Film this"):
        assert heading in md
    assert (paths["archive"] / "posts.md").exists()


# ---- publishers ------------------------------------------------------------------
def test_postiz_payload_dry_run(monkeypatch, ctx, models):
    monkeypatch.delenv("POSTIZ_API_KEY", raising=False)
    trends, content, schedule, review = models
    cal = assemble_calendar(window=ctx.window, trends=trends, content=content, schedule=schedule, review=review,
                            meta={"business": "PMS", "mode": "weekly", "topic": None, "llm": "test"})
    ig = next(p for p in cal["posts"] if p["post_id"] == "ig-01")
    publisher = get_publisher("postiz", {"postiz": {"post_type": "schedule", "instagram_first_comment": True,
                                                     "settings": {"instagram": {"__type": "instagram", "post_type": "post"}}}})
    result = publisher.publish_one(ig, dry_run=True)
    body = result.payload
    assert result.ok and body["type"] == "draft"          # no media yet -> kept as draft
    assert body["date"] == "2026-12-03T10:45:00.000Z"
    assert body["posts"][0]["settings"]["__type"] == "instagram"
    assert body["posts"][0]["value"][1]["content"] == ig["first_comment"]

    hook = get_publisher("webhook", {}, business="PMS").publish_one(ig, dry_run=True)
    assert hook.payload["text"] == ig["publish_text"]


# ---- full crew with a fake LLM -----------------------------------------------------------
class FakeLLM(BaseLLM):
    """Replays fixture JSON per agent; the first research answer is deliberately broken."""

    replies: dict[str, list[str]]
    calls: list[str] = []

    def call(self, messages, tools=None, callbacks=None, available_functions=None,
             from_task=None, from_agent=None, response_model=None):
        role = getattr(from_agent, "role", "")
        key = next(k for k in self.replies if k in role)
        queue = self.replies[key]
        self.calls.append(key)
        body = queue.pop(0) if len(queue) > 1 else queue[0]
        return f"Thought: I now know the final answer\nFinal Answer: {body}"

    def supports_function_calling(self) -> bool:
        return False


def test_full_crew_with_fake_llm(ctx):
    llm = FakeLLM(model="fake-llm", replies={
        "Trend Researcher": ['{"summary": "oops"}', fixture_text("trend_report.json")],  # 1st fails guardrail
        "Content Creator": [fixture_text("content_pack.json")],
        "Scheduler": [fixture_text("schedule.json")],
        "Reviewer": [fixture_text("review_report.json")],
    })
    done: list[str] = []
    crew, t = build_crew(ctx, llm, verbose=False, on_task_done=lambda out: done.append(out.name))
    crew.kickoff()

    assert done == ["trend_research", "content_creation", "scheduling", "review"]
    assert llm.calls.count("Trend Researcher") == 2          # guardrail made it retry once
    review = parse_model(t["review"].output.raw, ReviewReport)
    assert {r.post_id for r in review.post_reviews} == set(ctx.all_ids)
