"""
Write the final calendar to disk.

    output/content_calendar.json   machine-readable, used by publish.py / any API
    output/posts.md                human-readable plan to read, share or print
    output/archive/<timestamp>/    a copy of both files for every run
"""

from __future__ import annotations

import json
import shutil
from datetime import date, datetime
from pathlib import Path
from typing import Any

from .perth_calendar import perth_now
from .settings import PLATFORM_LABELS

STATUS_BADGE = {
    "approved": "✅ Approved",
    "revised": "✏️ Revised by reviewer",
    "needs_attention": "⚠️ Needs attention",
}


def write_outputs(calendar: dict[str, Any], output_dir: Path, archive: bool = True) -> dict[str, Path]:
    """Save content_calendar.json + posts.md (and an archived copy)."""
    output_dir.mkdir(parents=True, exist_ok=True)
    json_path = output_dir / "content_calendar.json"
    md_path = output_dir / "posts.md"

    json_path.write_text(json.dumps(calendar, indent=2, ensure_ascii=False), encoding="utf-8")
    md_path.write_text(render_markdown(calendar), encoding="utf-8")
    paths = {"json": json_path, "markdown": md_path}

    if archive:
        stamp = perth_now().strftime("%Y-%m-%d_%H%M")
        archive_dir = output_dir / "archive" / f"{stamp}_{calendar.get('mode') or 'run'}"
        archive_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(json_path, archive_dir / json_path.name)
        shutil.copy2(md_path, archive_dir / md_path.name)
        paths["archive"] = archive_dir
    return paths


# =============================================================================
# Markdown rendering
# =============================================================================
def _fmt_day(iso_date: str) -> str:
    d = date.fromisoformat(iso_date)
    return f"{d:%a} {d.day} {d:%b}"


def _fmt_time(iso_dt: str | None) -> str:
    return datetime.fromisoformat(iso_dt).strftime("%H:%M") if iso_dt else "--:--"


def _bullets(items: list[str], indent: str = "") -> str:
    return "\n".join(f"{indent}- {item}" for item in items) if items else f"{indent}- _none_"


def _code_block(text: str) -> str:
    return f"```text\n{text.strip()}\n```"


def render_markdown(cal: dict[str, Any]) -> str:
    out: list[str] = []
    add = out.append
    summary = cal["summary"]
    week = cal["week"]
    posts = cal["posts"]
    by_id = {p["post_id"]: p for p in posts}

    # ---- Header -----------------------------------------------------------------
    mode = "Topic: " + cal["topic"] if cal.get("mode") == "topic" and cal.get("topic") else "Weekly content"
    add(f"# {cal.get('business') or 'Social'} — Social Content Plan\n")
    add(f"**Week:** {_fmt_day(week['start'])} – {_fmt_day(week['end'])} {week['end'][:4]} "
        f"(all times Perth / AWST, UTC+8)  ")
    add(f"**Mode:** {mode} · **Generated:** {cal['generated_at'][:16].replace('T', ' ')} · "
        f"**Model:** {cal.get('llm') or 'n/a'}\n")
    statuses = summary.get("review_status", {})
    add(f"> **Review score {summary['overall_score']}/10** · Brand {summary['brand_consistency_score']}/10 · "
        f"Hashtags {summary['hashtag_quality_score']}/10 · "
        + " · ".join(f"{STATUS_BADGE.get(k, k)}: {v}" for k, v in statuses.items())
        + f" · {summary['total_posts']} posts\n")

    # ---- At a glance ------------------------------------------------------------
    add("## 📅 Week at a glance\n")
    add("| Day | Time | Platform | Post | Pillar | Status |")
    add("|---|---|---|---|---|---|")
    for day in cal["days"]:
        if not day["post_ids"]:
            holiday = f" ({day['public_holiday']})" if day.get("public_holiday") else ""
            add(f"| {_fmt_day(day['date'])}{holiday} | | | _no posts_ | | |")
        for pid in day["post_ids"]:
            p = by_id[pid]
            holiday = f" ({day['public_holiday']})" if day.get("public_holiday") else ""
            add(f"| {_fmt_day(day['date'])}{holiday} | {_fmt_time(p['scheduled_at_local'])} | "
                f"{PLATFORM_LABELS[p['platform']]} | `{pid}` {p['title']} | {p['pillar']} | "
                f"{STATUS_BADGE.get(p['review']['status'], p['review']['status'])} |")
    add("")

    # ---- Strategy -----------------------------------------------------------------
    add("## 🧭 Strategy & posting windows\n")
    add(cal["strategy"]["summary"] + "\n")
    for w in cal["strategy"]["posting_windows"]:
        add(f"- **{PLATFORM_LABELS.get(w['platform'], w['platform'])}:** {', '.join(w['best_times'])} — {w['reasoning']}")
    add("")

    # ---- Trends -------------------------------------------------------------------
    t = cal["trend_insights"]
    add("## 🔎 Trend insights\n")
    add(t["summary"] + "\n")
    for trend in t["trends"]:
        platforms = ", ".join(PLATFORM_LABELS.get(p, p) for p in trend["platforms"])
        sources = " ".join(f"[{i}]({u})" for i, u in enumerate(trend.get("source_urls", []), 1))
        add(f"- **{trend['title']}** _({trend['evidence']}; {platforms})_ — {trend['description']}  ")
        add(f"  _Why it works:_ {trend['why_it_works']}  ")
        add(f"  _How we use it:_ {trend['how_pms_can_use_it']}" + (f"  \n  _Sources:_ {sources}" if sources else ""))
    if t.get("seasonal_hooks"):
        add("\n**Seasonal / local hooks this week:**\n" + _bullets(t["seasonal_hooks"]))
    if t.get("hashtag_ideas"):
        add("\n**Hashtag ideas:** " + " ".join(t["hashtag_ideas"]))
    add("")

    # ---- Review -------------------------------------------------------------------
    r = cal["review"]
    add("## 🛡️ Review notes\n")
    add(r["summary"] + "\n")
    add("**Risk flags**\n" + _bullets(r.get("risk_flags", [])) + "\n")
    add("**Schedule issues**\n" + _bullets(r.get("schedule_issues", [])) + "\n")
    add("**Recommendations**\n" + _bullets(r.get("recommendations", [])) + "\n")

    # ---- Posts by day -----------------------------------------------------------------
    add("## 📝 Posts by day\n")
    for day in cal["days"]:
        holiday = f" — 🎉 {day['public_holiday']}" if day.get("public_holiday") else ""
        d = date.fromisoformat(day["date"])
        add(f"### {day['weekday']} {d.day} {d:%B %Y}{holiday}\n")
        if not day["post_ids"]:
            add("_No posts scheduled._\n")
        for pid in day["post_ids"]:
            out.extend(_render_post(by_id[pid]))

    unscheduled = [p for p in posts if not p["scheduled_at_local"]]
    if unscheduled:
        add("### ⏳ Not scheduled\n")
        for p in unscheduled:
            out.extend(_render_post(p))

    add("\n_Generated by the Perth Multi Services social media crew. Edit `config/brand.yaml` to tune "
        "voice, hashtags and posting frequency._\n")
    return "\n".join(out)


def _render_post(p: dict[str, Any]) -> list[str]:
    c = p["content"]
    lines = [
        f"#### {PLATFORM_LABELS[p['platform']]} · {_fmt_time(p['scheduled_at_local'])} · `{p['post_id']}` — {p['title']}\n",
        f"{STATUS_BADGE.get(p['review']['status'], p['review']['status'])} · **Pillar:** {p['pillar']} · "
        f"**Service:** {p['service']}" + (f" · **Trend:** {p['trend_used']}" if p.get("trend_used") else "") + "\n",
    ]
    add = lines.append

    if p["platform"] == "tiktok":
        add(f"**Hook (0–2s):** {c['hook']}\n")
        add("**Script:**\n" + _bullets(c["script"]) + "\n")
        add("**On-screen text:**\n" + _bullets(c["on_screen_text"]) + "\n")
        add(f"**Caption + hashtags (ready to paste):**\n{_code_block(p['publish_text'])}\n")
        if c.get("sound_suggestion"):
            add(f"**Sound:** {c['sound_suggestion']} · **Length:** ~{c['duration_seconds']}s\n")
    elif p["platform"] == "instagram":
        add(f"**Format:** {c['format'].title()}" + (f" · **Hook:** {c['hook']}" if c.get("hook") else "")
            + (f" · **Cover text:** {c['cover_text']}" if c.get("cover_text") else "") + "\n")
        add(f"**Caption (ready to paste):**\n{_code_block(p['publish_text'])}\n")
        add(f"**First comment (hashtags):**\n{_code_block(p.get('first_comment') or '')}\n")
        label = "Carousel slides" if c["format"] == "carousel" else "Carousel repurpose ideas"
        add(f"**{label}:**\n" + _bullets(c.get("carousel_ideas", [])) + "\n")
    else:  # facebook
        add(f"**Post text (ready to paste):**\n{_code_block(p['publish_text'])}\n")

    add(f"**🎬 Film this ({p['media_type']}):** {p['visual_brief']}\n")
    add("\n".join(f"{i}. {shot}" for i, shot in enumerate(p["shot_list"], 1)) + "\n")
    if p.get("schedule_rationale"):
        add(f"**Why this slot:** {p['schedule_rationale']}\n")
    if p.get("placeholders_to_fill"):
        add(f"**✍️ Fill in before posting:** {', '.join(p['placeholders_to_fill'])}\n")
    if p["review"]["issues"]:
        add("**Reviewer notes:**\n" + _bullets(p["review"]["issues"]) + "\n")
    add("---\n")
    return lines
