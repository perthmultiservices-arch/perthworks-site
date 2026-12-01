#!/usr/bin/env python3
"""
Perth Multi Services: social media content generator (command line).

Examples
--------
    python run.py "generate weekly content"           # full 7-day plan
    python run.py "microcement bathroom makeovers"    # week built around a topic
    python run.py --topic "exterior repaints before summer" --start-date 2026-12-07
    python run.py --demo                              # sample output, no API key needed
    python run.py                                     # asks what you want

Output
------
    output/content_calendar.json   (structured, ready for Postiz / any posting API)
    output/posts.md                (readable plan with captions, scripts, shot lists)
"""

from __future__ import annotations

import argparse
import sys
from datetime import date
from pathlib import Path

from pms_social.settings import DEFAULT_OUTPUT_DIR, load_env

# Phrases that mean "make the normal weekly plan" rather than a topic.
WEEKLY_PHRASES = {"", "weekly", "week", "generate weekly content", "weekly content", "generate weekly",
                  "generate", "this week", "next week"}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate a 7-day TikTok / Instagram / Facebook content plan for Perth Multi Services.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog='Examples:\n  python run.py "generate weekly content"\n  python run.py "microcement kitchen benchtops"',
    )
    parser.add_argument("request", nargs="*",
                        help='"generate weekly content" or a topic, e.g. "microcement bathroom in a 1970s home"')
    parser.add_argument("--topic", help="Build the week around this topic (same as passing it as the request)")
    parser.add_argument("--weekly", action="store_true", help="Generate the standard weekly plan")
    parser.add_argument("--start-date", type=date.fromisoformat, metavar="YYYY-MM-DD",
                        help="First day of the 7-day calendar (default: tomorrow, Perth time)")
    parser.add_argument("--provider", choices=["anthropic", "openai"], help="LLM provider (default: from .env)")
    parser.add_argument("--model", help="Model name, e.g. claude-opus-5-5 or gpt-5 (default: from .env)")
    parser.add_argument("--no-search", action="store_true", help="Skip live web search (research from model knowledge)")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR, help="Where to write the files")
    parser.add_argument("--brand", type=Path, help="Alternative brand profile YAML (default: config/brand.yaml)")
    parser.add_argument("--demo", action="store_true", help="Use bundled sample data instead of calling the LLM")
    parser.add_argument("-v", "--verbose", action="store_true", help="Show every agent step (thoughts, searches)")
    return parser.parse_args(argv)


def resolve_mode(args: argparse.Namespace) -> tuple[str, str | None]:
    """Decide weekly vs topic mode from the arguments (asking if needed)."""
    if args.topic:
        return "topic", args.topic.strip()
    request = " ".join(args.request).strip()
    if args.weekly or request.lower().strip(" .!") in WEEKLY_PHRASES:
        if not request and not args.weekly and not args.demo and sys.stdin.isatty():
            answer = input("What should the crew create? Press Enter for weekly content, or type a topic: ").strip()
            if answer and answer.lower() not in WEEKLY_PHRASES:
                return "topic", answer
        return "weekly", None
    return "topic", request


def main(argv: list[str] | None = None) -> int:
    load_env()
    args = parse_args(argv)
    mode, topic = resolve_mode(args)

    # Imported after load_env() so CrewAI sees the settings from .env.
    from pms_social.crew import RunOptions, run, run_demo
    from pms_social.llm import LLMConfigError

    options = RunOptions(
        mode=mode, topic=topic, start_date=args.start_date, provider=args.provider, model=args.model,
        use_search=not args.no_search, verbose=args.verbose, output_dir=args.output_dir, brand_path=args.brand,
    )

    print(f"\n🎨 Perth Multi Services social crew · {'topic: ' + topic if topic else 'weekly content'}")
    try:
        result = run_demo(options) if args.demo else run(options)
    except LLMConfigError as err:
        print(f"\n❌ {err}")
        return 2
    except KeyboardInterrupt:
        print("\nStopped.")
        return 130

    summary = result.calendar["summary"]
    needs_attention = [p for p in result.calendar["posts"] if p["review"]["status"] == "needs_attention"]
    placeholders = sum(1 for p in result.calendar["posts"] if p["placeholders_to_fill"])

    print("\n✅ Done!")
    print(f"   Posts: {summary['total_posts']} "
          f"({', '.join(f'{k}: {v}' for k, v in summary['per_platform'].items())})")
    print(f"   Review score: {summary['overall_score']}/10 · statuses: {summary['review_status']}")
    if needs_attention:
        print(f"   ⚠️  {len(needs_attention)} post(s) need a human decision: "
              f"{', '.join(p['post_id'] for p in needs_attention)}")
    if placeholders:
        print(f"   ✍️  {placeholders} post(s) have [placeholders] to fill in before posting")
    print(f"   📄 {result.paths['markdown']}")
    print(f"   🗂️  {result.paths['json']}")
    print("   Next: film the shots, add media to the JSON, then `python publish.py --to postiz` (dry run first).\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
