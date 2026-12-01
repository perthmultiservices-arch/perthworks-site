#!/usr/bin/env python3
"""
Send a generated calendar to Postiz (REST or MCP) or any webhook.

Dry run by default: builds the exact requests and saves them to
output/publish_preview_<publisher>.json without sending anything.

Examples
--------
    python publish.py --to postiz                     # dry run: preview payloads
    python publish.py --to postiz --list-channels     # see your connected Postiz channels
    python publish.py --to postiz --live              # create drafts in Postiz
    python publish.py --to postiz --live --post-type schedule --platform facebook
    python publish.py --to webhook --live --post-id ig-01 tt-02
    python publish.py --to postiz-mcp --live          # let an agent publish through the Postiz MCP server

Rules (to avoid embarrassing posts):
  * posts the reviewer marked "needs_attention" are skipped (use --include-flagged to override)
  * posts already published are skipped
  * in "schedule"/"now" mode, posts with unfilled [placeholders] are skipped
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import yaml

from pms_social.perth_calendar import perth_now
from pms_social.settings import CONFIG_DIR, DEFAULT_OUTPUT_DIR, load_env


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Publish content_calendar.json to Postiz or a webhook.")
    parser.add_argument("calendar", nargs="?", type=Path, default=DEFAULT_OUTPUT_DIR / "content_calendar.json",
                        help="Calendar file (default: output/content_calendar.json)")
    parser.add_argument("--to", dest="publisher", default="postiz", choices=["postiz", "postiz-mcp", "webhook"])
    parser.add_argument("--live", action="store_true", help="Actually send (default is a dry run)")
    parser.add_argument("--post-type", choices=["draft", "schedule", "now"],
                        help="Postiz post type (default from config/publishing.yaml: draft)")
    parser.add_argument("--platform", nargs="+", choices=["tiktok", "instagram", "facebook"], help="Only these platforms")
    parser.add_argument("--post-id", nargs="+", help="Only these post ids, e.g. ig-01 tt-02")
    parser.add_argument("--include-flagged", action="store_true", help="Also send posts marked needs_attention")
    parser.add_argument("--list-channels", action="store_true", help="List connected Postiz channels and exit")
    parser.add_argument("--config", type=Path, default=CONFIG_DIR / "publishing.yaml")
    parser.add_argument("--provider", choices=["anthropic", "openai"], help="LLM for --to postiz-mcp")
    parser.add_argument("--model", help="Model for --to postiz-mcp")
    parser.add_argument("-v", "--verbose", action="store_true")
    return parser.parse_args(argv)


def select_posts(calendar: dict, args: argparse.Namespace, post_type: str) -> tuple[list[dict], list[str]]:
    """Pick the posts to send and explain every skip."""
    selected, skipped = [], []
    for post in calendar["posts"]:
        pid = post["post_id"]
        if args.platform and post["platform"] not in args.platform:
            continue
        if args.post_id and pid not in args.post_id:
            continue
        sent_status = post.get("publish", {}).get("status")
        if sent_status in ("published", "draft_created"):
            skipped.append(f"{pid}: already sent ({sent_status}); reset its 'publish' block in the JSON to resend")
            continue
        if post["review"]["status"] == "needs_attention" and not args.include_flagged:
            skipped.append(f"{pid}: reviewer flagged it (needs_attention); fix it or use --include-flagged")
            continue
        if post.get("placeholders_to_fill") and post_type != "draft":
            skipped.append(f"{pid}: fill {', '.join(post['placeholders_to_fill'])} first (or send as draft)")
            continue
        selected.append(post)
    return selected, skipped


def main(argv: list[str] | None = None) -> int:
    load_env()
    args = parse_args(argv)
    from pms_social.publishers import get_publisher
    from pms_social.publishers.postiz import PostizPublisher

    config = yaml.safe_load(args.config.read_text(encoding="utf-8")) if args.config.exists() else {}

    if args.list_channels:
        try:
            channels = PostizPublisher(config.get("postiz")).list_channels()
        except Exception as exc:
            print(f"❌ Could not list Postiz channels: {exc}")
            return 1
        for ch in channels:
            state = " (disabled)" if ch.get("disabled") else ""
            print(f"- {ch.get('identifier'):<22} {ch.get('name')!s:<30} id={ch.get('id')}{state}")
        return 0

    if not args.calendar.exists():
        print(f"❌ {args.calendar} not found. Run `python run.py \"generate weekly content\"` first.")
        return 1
    calendar = json.loads(args.calendar.read_text(encoding="utf-8"))

    post_type = (args.post_type or (config.get("postiz") or {}).get("post_type") or "draft").lower()
    publisher = get_publisher(args.publisher, config, post_type=post_type, business=calendar.get("business"),
                              provider=args.provider, model=args.model, verbose=args.verbose)
    posts, skipped = select_posts(calendar, args, post_type)

    mode = "LIVE" if args.live else "DRY RUN"
    print(f"\n📤 {mode} · publisher: {publisher.name} · post type: {post_type} · {len(posts)} post(s) selected")
    for line in skipped:
        print(f"   ⏭️  {line}")
    if not posts:
        return 0

    results = publisher.publish_many(posts, dry_run=not args.live)
    for r in results:
        icon = "✅" if r.ok else "❌"
        ext = f" · id {r.external_id}" if r.external_id else ""
        print(f"   {icon} {r.post_id:<6} {r.platform:<9} {r.message}{ext}")

    if not args.live:
        preview = args.calendar.parent / f"publish_preview_{publisher.name}.json"
        preview.write_text(json.dumps([r.to_dict() for r in results], indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"\n   Payloads saved to {preview}. Add --live to send.\n")
        return 0

    # Record what happened in the calendar so re-runs don't double-post.
    by_id = {p["post_id"]: p for p in calendar["posts"]}
    for r in results:
        if r.ok:
            by_id[r.post_id]["publish"] = {
                "status": "published" if post_type in ("schedule", "now") else "draft_created",
                "provider": publisher.name, "external_id": r.external_id,
                "published_at": perth_now().isoformat(timespec="seconds"),
            }
    args.calendar.write_text(json.dumps(calendar, indent=2, ensure_ascii=False), encoding="utf-8")
    failed = sum(1 for r in results if not r.ok)
    print(f"\n   Updated {args.calendar} · {len(results) - failed} ok, {failed} failed.\n")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
