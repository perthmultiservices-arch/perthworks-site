"""
Merge the four agents' outputs into one final calendar.

    content (posts) + schedule (slots) + review (verdicts / rewrites) + research
        -> the dict saved as content_calendar.json

This step is plain Python (no LLM), so the final file is deterministic:
  * reviewer rewrites replace the original posts
  * each post gets exact Perth and UTC timestamps
  * `publish_text` is the ready-to-paste text for each platform
  * [placeholders] the team must fill in are listed per post
  * a `publish` block per post is reserved for Postiz / any posting API
"""

from __future__ import annotations

import re
from typing import Any

from .perth_calendar import DayInfo, perth_now, to_perth_datetime, to_utc_iso
from .schemas import ContentPack, Post, ReviewReport, Schedule, TrendReport
from .settings import PLATFORMS

SCHEMA_VERSION = "1.0"
_PLACEHOLDER_RE = re.compile(r"\[([^\[\]]{2,40})\]")


def find_placeholders(post: Post) -> list[str]:
    """Return unique [placeholders] like '[suburb]' found anywhere in the post."""
    seen: list[str] = []
    for match in _PLACEHOLDER_RE.finditer(post.all_text()):
        token = f"[{match.group(1)}]"
        if token not in seen:
            seen.append(token)
    return seen


def publish_text(post: Post) -> tuple[str, str | None]:
    """Build the exact text to post, plus the Instagram first comment.

    * TikTok: caption + hashtags on the last line
    * Instagram: caption only; hashtags go in the first comment
    * Facebook: caption + engagement question + CTA + a few hashtags
    """
    c = post.content
    if post.platform == "tiktok":
        return f"{c.caption.strip()}\n\n{' '.join(c.hashtags)}".strip(), None
    if post.platform == "instagram":
        first_comment = " ".join(c.first_comment_hashtags) or None
        return c.caption.strip(), first_comment
    # facebook
    parts = [c.caption.strip()]
    if c.engagement_prompt and c.engagement_prompt.strip() not in c.caption:
        parts.append(c.engagement_prompt.strip())
    if c.call_to_action and c.call_to_action.strip() not in c.caption:
        parts.append(c.call_to_action.strip())
    if c.hashtags:
        parts.append(" ".join(c.hashtags))
    return "\n\n".join(parts), None


def assemble_calendar(
    *,
    window: list[DayInfo],
    trends: TrendReport,
    content: ContentPack,
    schedule: Schedule,
    review: ReviewReport,
    meta: dict[str, Any],
) -> dict[str, Any]:
    posts_by_id = content.by_id()
    reviews_by_id = {r.post_id: r for r in review.post_reviews}

    # 1) Apply the reviewer's rewrites.
    for pid, rev in reviews_by_id.items():
        if rev.status == "revised" and rev.revised_post is not None and pid in posts_by_id:
            fixed = rev.revised_post
            fixed.platform = posts_by_id[pid].platform  # a rewrite never changes platform
            posts_by_id[pid] = fixed

    # 2) Attach schedule slots (first slot wins if the scheduler duplicated one).
    slots_by_id = {}
    for slot in schedule.slots:
        slots_by_id.setdefault(slot.post_id, slot)

    entries: list[dict[str, Any]] = []
    for pid, post in posts_by_id.items():
        slot = slots_by_id.get(pid)
        rev = reviews_by_id.get(pid)
        local_dt = to_perth_datetime(slot.date, slot.time) if slot else None
        text, first_comment = publish_text(post)

        if rev is None:
            review_status, review_issues = "needs_attention", ["Not reviewed by the Review Agent."]
        else:
            review_status, review_issues = rev.status, list(rev.issues)
        if slot is None:
            review_status = "needs_attention"
            review_issues.append("Not scheduled: pick a date/time manually.")

        entries.append({
            "post_id": pid,
            "platform": post.platform,
            "title": post.title,
            "pillar": post.pillar,
            "service": post.service,
            "trend_used": post.trend_used,
            "scheduled_at_local": local_dt.isoformat() if local_dt else None,
            "scheduled_at_utc": to_utc_iso(local_dt) if local_dt else None,
            "schedule_rationale": slot.rationale if slot else "",
            "review": {
                "status": review_status,
                "brand_score": rev.brand_score if rev else None,
                "hashtag_score": rev.hashtag_score if rev else None,
                "issues": review_issues,
            },
            "placeholders_to_fill": find_placeholders(post),
            "media_type": post.media_type,
            "visual_brief": post.visual_brief,
            "shot_list": post.shot_list,
            "content": post.content.model_dump(),
            "publish_text": text,
            "first_comment": first_comment,
            # Filled in by you / the publishers. Add media URLs or local file
            # paths in `media` after filming, then run publish.py.
            "media": [],
            "publish": {"status": "not_published", "provider": None, "external_id": None, "published_at": None},
        })

    # Chronological order; unscheduled posts last.
    entries.sort(key=lambda e: (e["scheduled_at_local"] is None, e["scheduled_at_local"] or "",
                                PLATFORMS.index(e["platform"])))

    days = []
    for day in window:
        ids = [e["post_id"] for e in entries
               if e["scheduled_at_local"] and e["scheduled_at_local"][:10] == day.date.isoformat()]
        days.append({"date": day.date.isoformat(), "weekday": day.weekday, "public_holiday": day.holiday,
                     "post_ids": ids})

    status_counts: dict[str, int] = {}
    for e in entries:
        status_counts[e["review"]["status"]] = status_counts.get(e["review"]["status"], 0) + 1

    return {
        "schema_version": SCHEMA_VERSION,
        "business": meta.get("business"),
        "generated_at": perth_now().isoformat(timespec="seconds"),
        "mode": meta.get("mode"),
        "topic": meta.get("topic"),
        "llm": meta.get("llm"),
        "timezone": "Australia/Perth",
        "week": {"start": window[0].date.isoformat(), "end": window[-1].date.isoformat()},
        "summary": {
            "total_posts": len(entries),
            "per_platform": {p: sum(1 for e in entries if e["platform"] == p) for p in PLATFORMS},
            "review_status": status_counts,
            "overall_score": review.overall_score,
            "brand_consistency_score": review.brand_consistency_score,
            "hashtag_quality_score": review.hashtag_quality_score,
        },
        "strategy": {
            "summary": schedule.strategy_summary,
            "posting_windows": [w.model_dump() for w in schedule.posting_windows],
        },
        "review": {
            "summary": review.summary,
            "schedule_issues": review.schedule_issues,
            "risk_flags": review.risk_flags,
            "recommendations": review.recommendations,
        },
        "trend_insights": trends.model_dump(),
        "days": days,
        "posts": entries,
    }
