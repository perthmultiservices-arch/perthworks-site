"""
The four tasks, one per agent, run in order:

    research_task  ->  content_task  ->  schedule_task  ->  review_task

Each task:
  * gets a detailed brief (description) built from the run settings and brand.yaml
  * shows the exact JSON shape it must return (expected_output)
  * has a guardrail that validates the JSON and business rules; if something is
    off, the agent is told what to fix and tries again automatically

Note: we build every prompt with Python f-strings and call `crew.kickoff()`
without inputs, so curly braces in the JSON examples are passed through as-is.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from typing import Any, Literal

from crewai import Agent, Task

from .parsing import make_guardrail, parse_model
from .perth_calendar import DayInfo, perth_season, window_as_text
from .schemas import (
    ContentPack,
    FacebookContent,
    InstagramContent,
    Post,
    ReviewReport,
    Schedule,
    TikTokContent,
    TrendReport,
)
from .settings import PLATFORM_LABELS, PLATFORMS, brand_brief

ID_PREFIX = {"tiktok": "tt", "instagram": "ig", "facebook": "fb"}
GUARDRAIL_RETRIES = 2  # each retry regenerates the whole answer, so keep it modest


@dataclass
class RunContext:
    """Everything the task briefs need to know about this run."""

    mode: Literal["weekly", "topic"]
    topic: str | None
    window: list[DayInfo]
    brand: dict[str, Any]
    use_search: bool
    frequency: dict[str, int] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not self.frequency:
            configured = self.brand.get("posting_frequency", {})
            self.frequency = {p: int(configured.get(p, 5)) for p in PLATFORMS}

    # -- derived helpers ---------------------------------------------------------
    @property
    def expected_ids(self) -> dict[str, list[str]]:
        """tt-01..tt-05, ig-01..ig-05, fb-01..fb-04 (from posting_frequency)."""
        return {p: [f"{ID_PREFIX[p]}-{i:02d}" for i in range(1, n + 1)] for p, n in self.frequency.items() if n > 0}

    @property
    def all_ids(self) -> list[str]:
        return [i for ids in self.expected_ids.values() for i in ids]

    def request_text(self) -> str:
        if self.mode == "topic" and self.topic:
            return (
                f'TOPIC MODE: build this week\'s content around "{self.topic}". Every post must connect '
                "to this topic, approached from different angles (transformation, tips, process, "
                "behind the scenes, FAQs) so the week doesn't feel repetitive."
            )
        return (
            "WEEKLY MODE: plan a balanced week across our services. Lead with microcement and "
            "painting, then bathrooms/kitchens; roofing or maintenance at most once."
        )

    def week_text(self) -> str:
        first = self.window[0]
        return (
            f"{first.date.isoformat()} to {self.window[-1].date.isoformat()} "
            f"(Perth {perth_season(first.date)})\n{window_as_text(self.window)}"
        )

    def counts_text(self) -> str:
        lines = []
        for platform, ids in self.expected_ids.items():
            lines.append(f"- {PLATFORM_LABELS[platform]}: exactly {len(ids)} posts, ids {', '.join(ids)}")
        return "\n".join(lines)


# =============================================================================
# Business-rule checks (used by the guardrails)
# =============================================================================
def post_rule_problems(post: Post, brand: dict[str, Any]) -> list[str]:
    """Hard platform rules for a single post: hashtag limits, banned tags, lengths."""
    rules = brand.get("platform_rules", {})
    banned = {t.lower() for t in brand.get("hashtags", {}).get("banned_or_low_value", [])}
    problems: list[str] = []
    pid, platform = post.post_id, post.platform
    limit = rules.get(platform, {}).get("max_hashtags")
    tags = post.all_hashtags()

    if limit is not None and len(tags) > int(limit):
        problems.append(f"{pid}: {len(tags)} hashtags, the {PLATFORM_LABELS[platform]} maximum is {limit}")
    bad = [t for t in tags if t.lower() in banned]
    if bad:
        problems.append(f"{pid}: remove low-value hashtags {bad}")

    caption = getattr(post.content, "caption", "")
    max_chars = rules.get(platform, {}).get("caption_max_chars")
    if max_chars and len(caption) > int(max_chars):
        problems.append(f"{pid}: caption is {len(caption)} characters, limit is {max_chars}")
    if platform == "instagram" and "#" in caption:
        problems.append(f"{pid}: move hashtags out of the Instagram caption into first_comment_hashtags")
    return problems


def content_problems(pack: ContentPack, ctx: RunContext) -> list[str]:
    """Checks for the Content Creator's whole pack."""
    problems: list[str] = []
    ids = [p.post_id for p in pack.posts]
    expected = ctx.all_ids
    missing = [i for i in expected if i not in ids]
    extra = [i for i in ids if i not in expected]
    if missing:
        problems.append(f"missing posts: {missing}")
    if extra:
        problems.append(f"unexpected post_ids (use exactly the ids listed in the brief): {extra}")

    for post in pack.posts:
        prefix = post.post_id.split("-")[0]
        if prefix in ID_PREFIX.values() and ID_PREFIX[post.platform] != prefix:
            problems.append(f"{post.post_id}: id prefix does not match platform '{post.platform}'")
        problems.extend(post_rule_problems(post, ctx.brand))

    ig_posts = [p for p in pack.posts if p.platform == "instagram"]
    if len(ig_posts) >= 3 and not any(p.instagram and p.instagram.format == "carousel" for p in ig_posts):
        problems.append("include at least one Instagram carousel (format 'carousel') this week")
    return problems


def schedule_problems(schedule: Schedule, ctx: RunContext, content_task: Task) -> list[str]:
    """Checks for the Scheduler: every post exactly once, dates inside the week."""
    problems: list[str] = []
    valid_dates = {d.date for d in ctx.window}

    # The ids to schedule come from the Content Creator's validated output.
    expected = ctx.all_ids
    if content_task.output is not None:
        try:
            expected = [p.post_id for p in parse_model(content_task.output.raw, ContentPack).posts]
        except Exception:
            pass

    scheduled = [s.post_id for s in schedule.slots]
    for pid in expected:
        count = scheduled.count(pid)
        if count == 0:
            problems.append(f"{pid} is not scheduled")
        elif count > 1:
            problems.append(f"{pid} is scheduled {count} times (exactly once please)")
    unknown = sorted(set(scheduled) - set(expected))
    if unknown:
        problems.append(f"unknown post_ids in slots: {unknown}")

    for slot in schedule.slots:
        if slot.date not in valid_dates:
            problems.append(f"{slot.post_id}: date {slot.date} is outside the week {min(valid_dates)}..{max(valid_dates)}")

    # No more than ceil(freq/7) posts per platform per day.
    for platform, n in ctx.frequency.items():
        per_day_limit = max(1, math.ceil(n / len(ctx.window)))
        for day in ctx.window:
            count = sum(1 for s in schedule.slots if s.platform == platform and s.date == day.date)
            if count > per_day_limit:
                problems.append(f"{PLATFORM_LABELS[platform]} has {count} posts on {day.date}; max {per_day_limit} per day")
    return problems


def review_problems(report: ReviewReport, ctx: RunContext, content_task: Task) -> list[str]:
    """Checks for the Review Agent: every post reviewed, rewrites still follow the rules."""
    problems: list[str] = []
    expected = ctx.all_ids
    if content_task.output is not None:
        try:
            expected = [p.post_id for p in parse_model(content_task.output.raw, ContentPack).posts]
        except Exception:
            pass
    reviewed = {r.post_id for r in report.post_reviews}
    missing = [pid for pid in expected if pid not in reviewed]
    if missing:
        problems.append(f"add a post_review for: {missing}")
    for review in report.post_reviews:
        if review.revised_post is not None:
            problems.extend(f"revised_post {p}" for p in post_rule_problems(review.revised_post, ctx.brand))
    return problems


# =============================================================================
# JSON examples shown to the agents (expected_output)
# =============================================================================
def _json(example: dict[str, Any]) -> str:
    return json.dumps(example, indent=2, ensure_ascii=False)


TREND_EXAMPLE = {
    "summary": "2–4 sentences: the big picture for this week",
    "trends": [{
        "title": "Seamless 'no-grout' bathrooms",
        "description": "What the trend is",
        "why_it_works": "Why it performs (watch time, saves, shares...)",
        "platforms": ["tiktok", "instagram"],
        "how_pms_can_use_it": "Concrete video idea for Perth Multi Services",
        "evidence": "sourced",
        "source_urls": ["https://..."],
    }],
    "platform_insights": [{
        "platform": "tiktok",
        "top_formats": ["before/after hard cut", "..."],
        "ideal_length": "15–30s",
        "hook_patterns": ["'Watch this 1980s bathroom disappear'", "..."],
        "notes": "Recent platform changes that matter",
    }],
    "seasonal_hooks": ["Perth summer / holidays / weather angles for these dates"],
    "hashtag_ideas": ["#microcementbathroom", "#perthrenovations"],
    "recommended_themes": ["One theme per idea for the week"],
}


def _post_examples() -> list[dict[str, Any]]:
    tiktok = Post(
        post_id="tt-01", platform="tiktok", title="Tired tiles to seamless microcement",
        pillar="before_after", service="microcement", trend_used="Seamless 'no-grout' bathrooms",
        media_type="video", visual_brief="Same-angle before/after of a shower wall with a hard cut on the beat",
        shot_list=["Wide 'before' from the doorway", "Close-up trowel pass", "Same-angle 'after' reveal"],
        tiktok=TikTokContent(
            hook="No grout. No tiles. Just one seamless finish.",
            script=["0–2s: Before shot + hook text", "2–10s: Fast process montage", "10–18s: Slow reveal + CTA"],
            on_screen_text=["Before: 1990s tiles", "Prep, membrane, 4 coats", "After: seamless microcement"],
            caption="Same bathroom. One seamless finish. Would you go grout-free? DM us 'QUOTE'.",
            hashtags=["#microcement", "#bathroomrenovation", "#perthrenovations", "#perthmultiservices"],
            sound_suggestion="Calm, upbeat instrumental with a beat drop for the reveal",
            duration_seconds=18,
        ),
    )
    instagram = Post(
        post_id="ig-01", platform="instagram", title="Microcement vs tiles: 5 differences",
        pillar="tips", service="microcement", media_type="carousel",
        visual_brief="6-slide carousel with close-up texture photos and bold text",
        shot_list=["Texture close-up in natural light", "Tiled wall for comparison", "Finished room wide"],
        instagram=InstagramContent(
            format="carousel", hook="", cover_text="",
            caption="Thinking about microcement? Here's what we tell every Perth client first... (save this) \n\nDM us 'QUOTE' for a free fixed-price quote.",
            first_comment_hashtags=["#microcement", "#perthhomes", "#bathroomdesign", "#perthmultiservices"],
            carousel_ideas=["Slide 1: Microcement vs tiles", "Slide 2: No grout lines", "Slide 3: ..."],
        ),
    )
    facebook = Post(
        post_id="fb-01", platform="facebook", title="The [suburb] beach-house repaint",
        pillar="before_after", service="painting", media_type="video",
        visual_brief="30–45s walkthrough of the finished exterior with before photos cut in",
        shot_list=["Before photos", "Prep: sanding and filling", "Finished exterior walkthrough"],
        facebook=FacebookContent(
            caption="Story-led caption of 80–200 words...",
            engagement_prompt="Which colour would you pick for a beach house?",
            call_to_action="Call or text 0406 637 407 for a free quote",
            hashtags=["#perthpainter", "#perthmultiservices"],
        ),
    )
    return [p.model_dump(exclude_none=True) for p in (tiktok, instagram, facebook)]


SCHEDULE_EXAMPLE = {
    "strategy_summary": "How the week is balanced and why",
    "posting_windows": [
        {"platform": "instagram", "best_times": ["Tue–Thu 18:30–20:30"], "reasoning": "Evening scroll peak for Perth homeowners"}
    ],
    "slots": [
        {"post_id": "tt-01", "platform": "tiktok", "date": "YYYY-MM-DD", "time": "19:30",
         "rationale": "Strongest before/after on the evening peak"}
    ],
}

REVIEW_EXAMPLE = {
    "overall_score": 8,
    "brand_consistency_score": 8,
    "hashtag_quality_score": 7,
    "summary": "2–4 sentences",
    "post_reviews": [
        {"post_id": "tt-01", "status": "approved", "brand_score": 9, "hashtag_score": 8, "issues": []},
        {"post_id": "ig-02", "status": "revised", "brand_score": 7, "hashtag_score": 6,
         "issues": ["Swapped #reels for #perthhomes", "Removed 'fully waterproof' claim"],
         "revised_post": {"post_id": "ig-02", "platform": "instagram", "...": "COMPLETE corrected post, same structure as the original"}},
        {"post_id": "fb-03", "status": "needs_attention", "brand_score": 6, "hashtag_score": 8,
         "issues": ["Shows a client's house number: get consent or blur it"]},
    ],
    "schedule_issues": [],
    "risk_flags": [],
    "recommendations": ["Short, practical suggestions for next week"],
}


# =============================================================================
# Task builders
# =============================================================================
def research_task(agent: Agent, ctx: RunContext) -> Task:
    if ctx.use_search:
        search_steps = (
            "1. Run 5–8 focused web searches (use search_type 'news' for platform updates). Cover:\n"
            "   - trending renovation / painting / microcement video formats on TikTok and Instagram Reels this year\n"
            "   - microcement trends (colours, finishes, bathrooms, benchtops, furniture)\n"
            "   - current paint colour trends in Australia (e.g. the latest Dulux colour forecast)\n"
            "   - kitchen and bathroom renovation trends in Australia\n"
            "   - recent Instagram / TikTok / Facebook algorithm or feature changes that affect reach\n"
            "   - Perth / WA seasonal or local hooks for these dates\n"
            + ("   - at least 2 searches specifically about the topic\n" if ctx.mode == "topic" else "")
            + "2. Keep only insights a two-person crew can act on with a phone on a job site.\n"
            "3. Mark each trend 'sourced' (with the URLs you found) or 'evergreen' (proven practice). "
            "Never invent statistics, view counts or 'trending sounds' you did not find."
        )
    else:
        search_steps = (
            "Web search is switched OFF for this run: rely on your expertise, mark every trend as "
            "'evergreen' and leave source_urls empty."
        )

    description = f"""Research what is trending for Perth Multi Services' social media this week.

{ctx.request_text()}

WEEK:
{ctx.week_text()}

PLATFORMS: TikTok, Instagram (Reels + carousels), Facebook.

HOW TO WORK:
{search_steps}

Give at least 5 trends, one platform_insights entry for EACH of tiktok, instagram and facebook,
seasonal hooks for these exact dates, 10–15 hashtag ideas (specific, local, no generic tags) and
6–8 recommended themes for the week.

BRAND PROFILE:
{brand_brief(ctx.brand)}
"""

    def extra(report: TrendReport) -> list[str]:
        problems = []
        covered = {pi.platform for pi in report.platform_insights}
        for platform in PLATFORMS:
            if platform not in covered:
                problems.append(f"add a platform_insights entry for '{platform}'")
        if ctx.use_search:
            for trend in report.trends:
                if trend.evidence == "sourced" and not trend.source_urls:
                    problems.append(f"trend '{trend.title}' is marked 'sourced' but has no source_urls")
        return problems

    return Task(
        name="trend_research",
        description=description,
        expected_output="ONLY a JSON object with this structure (no other text):\n" + _json(TREND_EXAMPLE),
        agent=agent,
        guardrail=make_guardrail(TrendReport, extra),
        guardrail_max_retries=GUARDRAIL_RETRIES,
    )


def content_task(agent: Agent, ctx: RunContext, research: Task) -> Task:
    rules = ctx.brand.get("platform_rules", {})
    description = f"""Write this week's social media posts for Perth Multi Services.

{ctx.request_text()}

WEEK:
{ctx.week_text()}

HOW MANY POSTS (exactly these ids):
{ctx.counts_text()}

USE THE TREND RESEARCH from the previous task (in your context): build on its recommended themes,
platform insights and seasonal hooks. Put the trend you used in `trend_used`.

CONTENT MIX ACROSS THE WEEK:
- Pillars: at least 2 before_after, 1–2 timelapse, 2+ tips, 2+ process; behind_the_scenes and social_proof optional.
- The same project may appear on several platforms, but never copy-paste: adapt hook, length and copy to each platform.

PLATFORM REQUIREMENTS:
TikTok ("tiktok" block): hook of at most 12 words for the first 1–2 seconds; script as timed beats
("0–2s: ...", "2–8s: ..."); on_screen_text overlays (many people watch muted); short caption (1–3 lines + CTA);
max {rules.get('tiktok', {}).get('max_hashtags', 5)} hashtags; sound_suggestion describing the vibe (only name a
specific trending sound if the research found it); duration_seconds 15–45.

Instagram ("instagram" block): format "reel" or "carousel" (at least one carousel this week); for reels a hook and
cover_text that reads well in the grid; caption = hook line, 2–5 short lines of value or story, then a CTA
(max {rules.get('instagram', {}).get('caption_max_chars', 2200)} characters, NO hashtags in the caption);
first_comment_hashtags: max {rules.get('instagram', {}).get('max_hashtags', 5)} specific tags (Instagram's limit);
carousel_ideas: 5–8 slide-by-slide ideas for carousels, or 3–5 ideas to repurpose a reel as a carousel.

Facebook ("facebook" block): caption of 80–200 words, story-led and local (what the client wanted, the problem,
how we solved it, the result); engagement_prompt (a question people want to answer); call_to_action;
0–{rules.get('facebook', {}).get('max_hashtags', 3)} hashtags.

EVERY POST:
- media_type: "video" (TikTok and reels), "carousel" or "image".
- visual_brief + shot_list of 4–8 shots the crew can capture on site with a phone (tripod for time-lapses,
  texture close-ups, identical angle for before/after, safe work practice visible).
- Follow the voice in the brand profile. Australian English. Max 3 emojis per caption. Use CTAs from the brand list.
- Never invent client names, reviews, suburbs, colours or project facts: write a [placeholder] in square brackets
  (e.g. [suburb], [colour name]) wherever a real detail is needed.
- No prices and no promised timeframes.
- Microcement in wet areas: never call it waterproof on its own (it goes over a waterproofing membrane and is sealed).

BRAND PROFILE:
{brand_brief(ctx.brand)}
"""
    example = {"posts": _post_examples()}
    return Task(
        name="content_creation",
        description=description,
        expected_output=(
            "ONLY a JSON object with a 'posts' array (no other text). Each post fills ONLY the block for its "
            "platform. Example with one post per platform:\n" + _json(example)
        ),
        agent=agent,
        context=[research],
        guardrail=make_guardrail(ContentPack, lambda pack: content_problems(pack, ctx)),
        guardrail_max_retries=GUARDRAIL_RETRIES,
    )


def schedule_task(agent: Agent, ctx: RunContext, research: Task, content: Task) -> Task:
    windows = ctx.brand.get("posting_windows_awst", {})
    windows_text = "\n".join(f"- {PLATFORM_LABELS.get(p, p)}: {', '.join(w)}" for p, w in windows.items())
    description = f"""Build the 7-day posting calendar in Perth time (AWST, UTC+8, no daylight saving).

THE WEEK (use only these dates):
{ctx.week_text()}

POSTS TO SCHEDULE: every post from the Content Creator (in your context), each exactly once:
{ctx.counts_text()}

STARTING-POINT POSTING WINDOWS (AWST); adapt them using the trend research:
{windows_text}

RULES:
- Each post_id appears in exactly one slot, with its own platform, on a date from the week above.
- At most one post per platform per day (unless a platform has more than 7 posts).
- Spread the pillars: avoid the same pillar twice in a row on a platform.
- Put the strongest before_after content on the best slots (evening peaks; weekend mornings on Facebook).
- When the same project appears on several platforms, stagger it (different day or several hours apart).
- On WA public holidays, prefer relaxed late-morning or evening slots.
- time is "HH:MM" in 24h Perth time; rationale is one short sentence.
- posting_windows: your recommended windows per platform for this audience, with reasoning.
"""
    return Task(
        name="scheduling",
        description=description,
        expected_output="ONLY a JSON object with this structure (no other text):\n" + _json(SCHEDULE_EXAMPLE),
        agent=agent,
        context=[research, content],
        guardrail=make_guardrail(Schedule, lambda s: schedule_problems(s, ctx, content)),
        guardrail_max_retries=GUARDRAIL_RETRIES,
    )


def review_task(agent: Agent, ctx: RunContext, research: Task, content: Task, schedule: Task) -> Task:
    rules = ctx.brand.get("platform_rules", {})
    limits = ", ".join(
        f"{PLATFORM_LABELS[p]} max {rules.get(p, {}).get('max_hashtags', '?')}" for p in PLATFORMS
    )
    description = f"""Review every post and the schedule before anything is published.

CHECK EACH POST FOR:
1. Brand consistency: the voice in the brand profile (friendly, professional, light Perth flavour, at most one slang
   word), Australian spelling, a CTA from the brand list, services we actually offer, no prices or timeframes.
2. Hashtag quality: relevant and specific; a mix of brand + service + local; limits ({limits}; Instagram tags live in
   first_comment_hashtags, none in the caption); nothing from the banned/low-value list; no duplicates.
3. Claims: only proof points listed in the brand profile; no "best", "cheapest", "guaranteed"; microcement must not be
   called waterproof on its own; no invented testimonials, client names or project facts (they must be [placeholders]).
4. Safety & privacy: shot lists show safe practice (PPE, ladders, dust control, ventilation); no house numbers,
   addresses or faces without consent; flag asbestos / lead-paint risk when sanding or demolishing in older homes.
5. Platform fit: hook in the first 2 seconds, sensible length, readable Reel cover text, caption limits.
6. Schedule: clashes, weak times, repetition, public-holiday handling, trend claims not backed by the research.

VERDICT PER POST (review ALL of: {', '.join(ctx.all_ids)}):
- "approved": ready to film/post (apart from [placeholders] the team fills in).
- "revised": you fixed it. Put the COMPLETE corrected post in revised_post (same post_id, platform and structure
  as the original). Use this for fixable issues: wording, hashtags, claims, CTA, spelling.
- "needs_attention": a human must decide (client consent, safety concern, a claim to verify).
Scores are 1–10. Keep good copy as it is: revise only what needs it.

BRAND PROFILE:
{brand_brief(ctx.brand)}
"""
    return Task(
        name="review",
        description=description,
        expected_output="ONLY a JSON object with this structure (no other text):\n" + _json(REVIEW_EXAMPLE),
        agent=agent,
        context=[research, content, schedule],
        guardrail=make_guardrail(ReviewReport, lambda r: review_problems(r, ctx, content)),
        guardrail_max_retries=GUARDRAIL_RETRIES,
    )
