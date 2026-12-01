"""
Data models (Pydantic) for everything the agents produce.

Each agent must answer with JSON matching one of these models:

    Trend Researcher  -> TrendReport
    Content Creator   -> ContentPack   (a list of Post objects)
    Scheduler         -> Schedule      (time slots that point at post_ids)
    Review Agent      -> ReviewReport  (verdict per post + optional rewrites)

Validators are deliberately forgiving about small formatting slips (casing,
missing '#', "IG" instead of "instagram") so the agents don't burn retries on
trivia, and strict about the things that would break the calendar.
"""

from __future__ import annotations

import datetime as dt
import re
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

Platform = Literal["tiktok", "instagram", "facebook"]

_PLATFORM_ALIASES = {
    "tiktok": "tiktok", "tik tok": "tiktok", "tt": "tiktok",
    "instagram": "instagram", "ig": "instagram", "insta": "instagram",
    "instagram reels": "instagram", "reels": "instagram",
    "facebook": "facebook", "fb": "facebook", "meta": "facebook",
}


def normalise_platform(value: Any) -> Any:
    """Map loose platform names ('IG', 'Instagram Reels', 'FB') to our keys."""
    if isinstance(value, str):
        return _PLATFORM_ALIASES.get(value.strip().lower(), value.strip().lower())
    return value


def normalise_hashtags(values: Any) -> list[str]:
    """Clean a hashtag list: add '#', strip spaces, drop duplicates (keep order).

    Accepts a list or a single space/comma separated string.
    """
    if values is None:
        return []
    if isinstance(values, str):
        values = re.split(r"[\s,]+", values)
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in values:
        tag = re.sub(r"\s+", "", str(raw)).strip()
        if not tag:
            continue
        tag = "#" + tag.lstrip("#")
        if tag.lower() not in seen:
            seen.add(tag.lower())
            cleaned.append(tag)
    return cleaned


# =============================================================================
# 1. Trend Researcher output
# =============================================================================
class Trend(BaseModel):
    title: str
    description: str
    why_it_works: str
    platforms: list[Platform]
    how_pms_can_use_it: str = Field(description="A concrete video/post idea for Perth Multi Services")
    evidence: Literal["sourced", "evergreen"] = Field(
        description="'sourced' = backed by a search result from this run; 'evergreen' = proven best practice"
    )
    source_urls: list[str] = Field(default_factory=list)

    _norm_platforms = field_validator("platforms", mode="before")(
        lambda v: [normalise_platform(p) for p in (v or [])]
    )

    @field_validator("evidence", mode="before")
    @classmethod
    def _norm_evidence(cls, v: Any) -> Any:
        return v.strip().lower() if isinstance(v, str) else v


class PlatformInsight(BaseModel):
    platform: Platform
    top_formats: list[str]
    ideal_length: str
    hook_patterns: list[str]
    notes: str = ""

    _norm_platform = field_validator("platform", mode="before")(normalise_platform)


class TrendReport(BaseModel):
    summary: str
    trends: list[Trend] = Field(min_length=3)
    platform_insights: list[PlatformInsight]
    seasonal_hooks: list[str] = Field(default_factory=list, description="Perth season, weather, holidays this week")
    hashtag_ideas: list[str] = Field(default_factory=list)
    recommended_themes: list[str] = Field(default_factory=list)

    _norm_tags = field_validator("hashtag_ideas", mode="before")(normalise_hashtags)


# =============================================================================
# 2. Content Creator output
# =============================================================================
class TikTokContent(BaseModel):
    hook: str = Field(description="First 1–2 seconds: spoken line or on-screen text that stops the scroll")
    script: list[str] = Field(description="Timed beats, e.g. '0–2s: ...', '2–8s: ...'")
    on_screen_text: list[str] = Field(description="Text overlays in order of appearance")
    caption: str
    hashtags: list[str]
    sound_suggestion: str = ""
    duration_seconds: int = Field(ge=5, le=180)

    _norm_tags = field_validator("hashtags", mode="before")(normalise_hashtags)

    @field_validator("script", "on_screen_text", mode="before")
    @classmethod
    def _split_lines(cls, v: Any) -> Any:
        # Accept a single multi-line string as well as a list.
        if isinstance(v, str):
            return [line.strip() for line in v.splitlines() if line.strip()]
        return v


class InstagramContent(BaseModel):
    format: Literal["reel", "carousel"]
    hook: str = Field(default="", description="Opening line / first-frame text for Reels")
    cover_text: str = Field(default="", description="Short text for the Reel cover so it reads well in the grid")
    caption: str
    first_comment_hashtags: list[str] = Field(description="Posted as the first comment (max 5)")
    carousel_ideas: list[str] = Field(
        default_factory=list,
        description="Slide-by-slide ideas: the carousel itself, or a carousel repurpose of the Reel",
    )

    _norm_tags = field_validator("first_comment_hashtags", mode="before")(normalise_hashtags)

    @field_validator("format", mode="before")
    @classmethod
    def _norm_format(cls, v: Any) -> Any:
        return v.strip().lower().rstrip("s") if isinstance(v, str) else v


class FacebookContent(BaseModel):
    caption: str = Field(description="Longer, story-led caption written for engagement")
    engagement_prompt: str = Field(description="A question or prompt that invites comments")
    call_to_action: str
    hashtags: list[str] = Field(default_factory=list, description="0–3 hashtags")

    _norm_tags = field_validator("hashtags", mode="before")(normalise_hashtags)


class Post(BaseModel):
    """One piece of content for one platform."""

    post_id: str = Field(description="Unique id like 'tt-01', 'ig-03', 'fb-02'")
    platform: Platform
    title: str = Field(description="Internal working title")
    pillar: str = Field(description="before_after | timelapse | tips | process | behind_the_scenes | social_proof")
    service: str = Field(description="Which service it promotes, e.g. 'microcement', 'painting'")
    trend_used: str = ""
    media_type: Literal["video", "carousel", "image"]
    visual_brief: str = Field(description="What the finished video/photo looks like")
    shot_list: list[str] = Field(description="Shots to capture on site, in order")
    tiktok: TikTokContent | None = None
    instagram: InstagramContent | None = None
    facebook: FacebookContent | None = None

    _norm_platform = field_validator("platform", mode="before")(normalise_platform)

    @field_validator("post_id", mode="before")
    @classmethod
    def _norm_id(cls, v: Any) -> Any:
        return str(v).strip().lower() if v is not None else v

    @field_validator("media_type", "pillar", mode="before")
    @classmethod
    def _lower(cls, v: Any) -> Any:
        return v.strip().lower().replace(" ", "_") if isinstance(v, str) else v

    @model_validator(mode="after")
    def _platform_block_present(self) -> "Post":
        """The block matching `platform` must be filled; other blocks are dropped."""
        if getattr(self, self.platform) is None:
            raise ValueError(f"post {self.post_id}: platform is '{self.platform}' but the '{self.platform}' block is missing")
        for other in ("tiktok", "instagram", "facebook"):
            if other != self.platform:
                setattr(self, other, None)
        return self

    # ---- helpers used by the writers/publishers -----------------------------
    @property
    def content(self) -> TikTokContent | InstagramContent | FacebookContent:
        return getattr(self, self.platform)

    def all_hashtags(self) -> list[str]:
        c = self.content
        if isinstance(c, InstagramContent):
            return c.first_comment_hashtags
        return c.hashtags

    def all_text(self) -> str:
        """Every human-readable string in the post (used for placeholder checks)."""
        c = self.content.model_dump()
        parts: list[str] = [self.title, self.visual_brief, *self.shot_list]
        for value in c.values():
            if isinstance(value, str):
                parts.append(value)
            elif isinstance(value, list):
                parts.extend(str(x) for x in value)
        return "\n".join(parts)


class ContentPack(BaseModel):
    posts: list[Post] = Field(min_length=1)

    @model_validator(mode="after")
    def _unique_ids(self) -> "ContentPack":
        ids = [p.post_id for p in self.posts]
        dupes = sorted({i for i in ids if ids.count(i) > 1})
        if dupes:
            raise ValueError(f"post_id values must be unique; duplicated: {dupes}")
        return self

    def by_id(self) -> dict[str, Post]:
        return {p.post_id: p for p in self.posts}


# =============================================================================
# 3. Scheduler output
# =============================================================================
_TIME_RE = re.compile(r"^([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm)?$", re.IGNORECASE)


class ScheduleSlot(BaseModel):
    post_id: str
    platform: Platform
    date: dt.date  # field named 'date', so the type is spelled dt.date to avoid a name clash
    time: str = Field(description="24h Perth time, 'HH:MM'")
    rationale: str = ""

    _norm_platform = field_validator("platform", mode="before")(normalise_platform)

    @field_validator("post_id", mode="before")
    @classmethod
    def _norm_id(cls, v: Any) -> Any:
        return str(v).strip().lower() if v is not None else v

    @field_validator("time", mode="before")
    @classmethod
    def _norm_time(cls, v: Any) -> str:
        """Accept '18:30', '6:30pm', '18.30' -> always store 'HH:MM' (24h)."""
        text = str(v).strip()
        match = _TIME_RE.match(text)
        if not match:
            raise ValueError(f"time '{text}' must look like 'HH:MM' (24h Perth time)")
        hour, minute, ampm = int(match.group(1)), int(match.group(2)), (match.group(3) or "").lower()
        if ampm == "pm" and hour < 12:
            hour += 12
        if ampm == "am" and hour == 12:
            hour = 0
        return f"{hour:02d}:{minute:02d}"


class PostingWindow(BaseModel):
    platform: Platform
    best_times: list[str]
    reasoning: str

    _norm_platform = field_validator("platform", mode="before")(normalise_platform)


class Schedule(BaseModel):
    strategy_summary: str
    posting_windows: list[PostingWindow]
    slots: list[ScheduleSlot] = Field(min_length=1)


# =============================================================================
# 4. Review Agent output
# =============================================================================
class PostReview(BaseModel):
    post_id: str
    status: Literal["approved", "revised", "needs_attention"]
    brand_score: int = Field(ge=1, le=10)
    hashtag_score: int = Field(ge=1, le=10)
    issues: list[str] = Field(default_factory=list)
    revised_post: Post | None = Field(
        default=None, description="Full corrected post. Only when status is 'revised'."
    )

    @field_validator("post_id", mode="before")
    @classmethod
    def _norm_id(cls, v: Any) -> Any:
        return str(v).strip().lower() if v is not None else v

    @field_validator("status", mode="before")
    @classmethod
    def _norm_status(cls, v: Any) -> Any:
        return v.strip().lower().replace(" ", "_") if isinstance(v, str) else v

    @model_validator(mode="after")
    def _revision_consistency(self) -> "PostReview":
        # Forgiving: a 'revised' verdict without the rewrite becomes a flag
        # for a human instead of failing the whole review.
        if self.status == "revised" and self.revised_post is None:
            self.status = "needs_attention"
            self.issues.append("Reviewer marked this as revised but did not supply the rewrite.")
        if self.revised_post is not None and self.status != "revised":
            self.revised_post = None
        if self.revised_post is not None and self.revised_post.post_id != self.post_id:
            self.revised_post.post_id = self.post_id
        return self


class ReviewReport(BaseModel):
    overall_score: int = Field(ge=1, le=10)
    brand_consistency_score: int = Field(ge=1, le=10)
    hashtag_quality_score: int = Field(ge=1, le=10)
    summary: str
    post_reviews: list[PostReview]
    schedule_issues: list[str] = Field(default_factory=list)
    risk_flags: list[str] = Field(default_factory=list, description="Claims, safety, privacy or platform-rule risks")
    recommendations: list[str] = Field(default_factory=list)
