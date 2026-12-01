"""
Crew assembly and the end-to-end run.

    run(options)       -> real run with the LLM (4 agents, sequential)
    run_demo(options)  -> same pipeline on bundled sample data, no API key needed

Pipeline:
    1. Trend Researcher  searches the web       -> TrendReport
    2. Content Creator   writes the posts        -> ContentPack
    3. Scheduler         picks Perth times       -> Schedule
    4. Review Agent      checks and fixes        -> ReviewReport
    5. Python merges everything                  -> content_calendar.json + posts.md
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Callable, Literal

from crewai import LLM, Crew, Process, Task

from . import agents, tasks
from .assemble import assemble_calendar
from .llm import build_llm, resolve_llm_choice
from .parsing import parse_model
from .perth_calendar import default_start_date, week_window
from .schemas import ContentPack, ReviewReport, Schedule, TrendReport
from .settings import FIXTURES_DIR, load_brand
from .tools import WebSearchTool
from .writers import write_outputs


@dataclass
class RunOptions:
    mode: Literal["weekly", "topic"] = "weekly"
    topic: str | None = None
    start_date: date | None = None
    provider: str | None = None
    model: str | None = None
    use_search: bool = True
    verbose: bool = False
    output_dir: Path = Path("output")
    brand_path: Path | None = None


@dataclass
class RunResult:
    calendar: dict[str, Any]
    paths: dict[str, Path]


TASK_LABELS = {
    "trend_research": "Trend research",
    "content_creation": "Content creation",
    "scheduling": "Scheduling",
    "review": "Brand & compliance review",
}


def build_crew(ctx: tasks.RunContext, llm: LLM, verbose: bool = False,
               on_task_done: Callable[[Any], None] | None = None) -> tuple[Crew, dict[str, Task]]:
    """Create the 4 agents and 4 tasks and wire them into a sequential crew."""
    search_tools = [WebSearchTool()] if ctx.use_search else []

    researcher = agents.trend_researcher(llm, ctx.brand, search_tools, verbose)
    creator = agents.content_creator(llm, ctx.brand, verbose)
    planner = agents.scheduler(llm, ctx.brand, verbose)
    checker = agents.reviewer(llm, ctx.brand, verbose)

    t_research = tasks.research_task(researcher, ctx)
    t_content = tasks.content_task(creator, ctx, t_research)
    t_schedule = tasks.schedule_task(planner, ctx, t_research, t_content)
    t_review = tasks.review_task(checker, ctx, t_research, t_content, t_schedule)

    crew = Crew(
        agents=[researcher, creator, planner, checker],
        tasks=[t_research, t_content, t_schedule, t_review],
        process=Process.sequential,  # research -> create -> schedule -> review
        memory=False,                # each run is independent (and needs no embeddings key)
        tracing=False,               # no interactive trace prompt at the end of the run
        verbose=verbose,
        task_callback=on_task_done,
    )
    return crew, {"research": t_research, "content": t_content, "schedule": t_schedule, "review": t_review}


def _make_context(opts: RunOptions) -> tasks.RunContext:
    brand = load_brand(opts.brand_path)
    window = week_window(opts.start_date or default_start_date())
    return tasks.RunContext(mode=opts.mode, topic=opts.topic, window=window, brand=brand,
                            use_search=opts.use_search)


def run(opts: RunOptions, log: Callable[[str], None] = print) -> RunResult:
    """Run the full crew with the configured LLM and write the output files."""
    ctx = _make_context(opts)
    choice = resolve_llm_choice(opts.provider, opts.model)
    llm = build_llm(choice)

    def on_task_done(output: Any) -> None:
        label = TASK_LABELS.get(getattr(output, "name", "") or "", getattr(output, "name", "Task"))
        log(f"  ✓ {label} done")

    crew, t = build_crew(ctx, llm, opts.verbose, on_task_done)
    log(f"Running 4 agents with {choice.label} for {ctx.window[0].date} → {ctx.window[-1].date} "
        f"({'web search on' if ctx.use_search else 'web search off'})...")
    crew.kickoff()

    # Every task output already passed its guardrail, so this parsing succeeds.
    trends = parse_model(t["research"].output.raw, TrendReport)
    content = parse_model(t["content"].output.raw, ContentPack)
    schedule = parse_model(t["schedule"].output.raw, Schedule)
    review = parse_model(t["review"].output.raw, ReviewReport)

    calendar = assemble_calendar(
        window=ctx.window, trends=trends, content=content, schedule=schedule, review=review,
        meta={"business": ctx.brand["business"]["name"], "mode": ctx.mode, "topic": ctx.topic, "llm": choice.label},
    )
    return RunResult(calendar=calendar, paths=write_outputs(calendar, opts.output_dir))


def run_demo(opts: RunOptions, log: Callable[[str], None] = print) -> RunResult:
    """Run the merge + file-writing pipeline on bundled sample data (no LLM calls).

    Useful to check your setup, see the output format, or test a publisher.
    The sample schedule is shifted so it lands on the requested week.
    """
    ctx = _make_context(opts)
    load = lambda name: json.loads((FIXTURES_DIR / name).read_text(encoding="utf-8"))  # noqa: E731

    trends = TrendReport.model_validate(load("trend_report.json"))
    content = ContentPack.model_validate(load("content_pack.json"))
    schedule = Schedule.model_validate(load("schedule.json"))
    review = ReviewReport.model_validate(load("review_report.json"))

    # Move the sample dates onto the requested week.
    first_sample_day = min(s.date for s in schedule.slots)
    shift = ctx.window[0].date - first_sample_day
    for slot in schedule.slots:
        slot.date = slot.date + timedelta(days=shift.days)

    log("Demo mode: using sample agent outputs from tests/fixtures (no API calls).")
    calendar = assemble_calendar(
        window=ctx.window, trends=trends, content=content, schedule=schedule, review=review,
        meta={"business": ctx.brand["business"]["name"] + " (DEMO DATA)", "mode": ctx.mode,
              "topic": ctx.topic, "llm": "demo (no LLM)"},
    )
    return RunResult(calendar=calendar, paths=write_outputs(calendar, opts.output_dir))
