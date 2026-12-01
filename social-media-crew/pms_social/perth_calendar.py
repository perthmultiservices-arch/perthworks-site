"""
Perth date/time helpers.

The 7-day window is computed here in plain Python (not by the LLM) so dates,
weekdays and WA public holidays are always correct. The Scheduler Agent gets
this table in its prompt and only has to choose times.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

import holidays

from .settings import PERTH_TZ


@dataclass(frozen=True)
class DayInfo:
    date: date
    weekday: str
    holiday: str | None  # WA public holiday name, if any

    @property
    def label(self) -> str:
        """e.g. 'Wednesday 2 December 2026'."""
        return f"{self.weekday} {self.date.day} {self.date:%B %Y}"


def perth_now() -> datetime:
    return datetime.now(PERTH_TZ)


def default_start_date() -> date:
    """Calendars start tomorrow (Perth time) by default."""
    return (perth_now() + timedelta(days=1)).date()


def perth_season(d: date) -> str:
    """Southern-hemisphere seasons as Perth locals use them."""
    return {12: "summer", 1: "summer", 2: "summer",
            3: "autumn", 4: "autumn", 5: "autumn",
            6: "winter", 7: "winter", 8: "winter",
            9: "spring", 10: "spring", 11: "spring"}[d.month]


def week_window(start: date, days: int = 7) -> list[DayInfo]:
    """The calendar days, with WA public holidays from the `holidays` package."""
    dates = [start + timedelta(days=i) for i in range(days)]
    wa_holidays = holidays.Australia(subdiv="WA", years={d.year for d in dates})
    return [DayInfo(date=d, weekday=d.strftime("%A"), holiday=wa_holidays.get(d)) for d in dates]


def window_as_text(window: list[DayInfo]) -> str:
    """Render the window as a small table for prompts."""
    lines = []
    for day in window:
        note = f"  <- WA public holiday: {day.holiday}" if day.holiday else ""
        lines.append(f"- {day.date.isoformat()} ({day.weekday}){note}")
    return "\n".join(lines)


def to_perth_datetime(d: date, hhmm: str) -> datetime:
    """Combine a date and 'HH:MM' into a timezone-aware Perth datetime."""
    hour, minute = (int(x) for x in hhmm.split(":"))
    return datetime.combine(d, time(hour, minute), tzinfo=PERTH_TZ)


def to_utc_iso(dt: datetime) -> str:
    """ISO 8601 UTC with a trailing 'Z' (the format most posting APIs expect)."""
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
