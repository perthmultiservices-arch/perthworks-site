# Perth Multi Services: AI Social Media Crew

A multi-agent system built with [CrewAI](https://docs.crewai.com) that plans a week of TikTok, Instagram and Facebook content for **Perth Multi Services** (painting, microcement and renovations, Perth WA).

One command gives you:

- **`output/posts.md`**: a readable plan with hooks, scripts, on-screen text, captions, hashtags, shot lists, posting times and review notes
- **`output/content_calendar.json`**: the same plan as structured data, ready for Postiz or any posting API

See a sample: [`examples/demo-output/posts.md`](examples/demo-output/posts.md) (demo data, not an AI run).

---

## How it works

```
 ┌────────────────────┐   ┌────────────────────┐   ┌────────────────────┐   ┌────────────────────┐
 │ 1. Trend Researcher│ → │ 2. Content Creator │ → │ 3. Scheduler       │ → │ 4. Review Agent    │
 │ web search: trends,│   │ TikTok scripts,    │   │ 7-day calendar,    │   │ brand voice,       │
 │ formats, platform  │   │ IG Reels/carousels,│   │ best Perth times   │   │ hashtags, claims,  │
 │ changes, Perth     │   │ Facebook stories   │   │ (AWST, UTC+8)      │   │ safety, privacy    │
 │ seasonal hooks     │   │                    │   │                    │   │ → approve/fix/flag │
 └────────────────────┘   └────────────────────┘   └────────────────────┘   └────────────────────┘
                                                                                     │
                       Python merges everything → content_calendar.json + posts.md ◄─┘
                                                     │
                                       publish.py → Postiz (REST or MCP) / any webhook
```

| Agent | What it produces |
|---|---|
| **Trend Researcher** | 5+ trends (each marked *sourced* with URLs, or *evergreen*), per-platform insights (formats, length, hook patterns), Perth seasonal hooks, hashtag ideas, themes for the week |
| **Content Creator** | **TikTok:** hook + timed script + on-screen text + caption + hashtags. **Instagram:** Reel or carousel, caption, first-comment hashtags, carousel ideas. **Facebook:** longer story-led caption, engagement question, CTA. Every post includes a visual brief and shot list for filming on site. |
| **Scheduler** | A 7-day calendar with a time for every post in Perth time, reasoning per slot, and recommended posting windows per platform. WA public holidays are detected automatically. |
| **Review Agent** | A verdict per post: ✅ approved, ✏️ revised (it rewrites the post) or ⚠️ needs attention (a human decides). Checks brand voice, hashtag quality and limits, unverifiable claims (Australian Consumer Law), microcement waterproofing claims, safety (PPE, asbestos/lead paint) and client privacy. |

**Built-in safeguards**

- Each agent must return JSON that is checked by code (a CrewAI *guardrail*). If something is wrong (a missing post, too many hashtags, a date outside the week), the agent is told exactly what to fix and tries again automatically.
- Dates, weekdays, holidays and UTC conversions are computed in Python, not by the AI.
- The AI never invents client names, suburbs or project facts: it writes `[placeholders]` such as `[suburb]`, which are listed under every post as **Fill in before posting**.
- Instagram now allows a maximum of **5 hashtags** per post (change from December 2025), so first-comment hashtags are capped at 5.

---

## Quick start

**Requirements:** Python 3.10 to 3.13, plus an [Anthropic API key](https://console.anthropic.com) (Claude) or an [OpenAI API key](https://platform.openai.com).

```bash
cd social-media-crew

# 1. Create a virtual environment
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate

# 2. Install
pip install -r requirements.txt

# 3. Add your API key
cp .env.example .env               # Windows: copy .env.example .env
#    then open .env and set ANTHROPIC_API_KEY=... (or OPENAI_API_KEY=...)

# 4. Check everything works without spending anything
python run.py --demo

# 5. Generate your week
python run.py "generate weekly content"
```

A real run usually takes 5 to 15 minutes (four agents, live research, automatic fixes).

---

## Usage

```bash
# Standard weekly plan (calendar starts tomorrow, Perth time)
python run.py "generate weekly content"

# A week built around a topic
python run.py "microcement bathroom makeovers"
python run.py --topic "exterior repaints before the summer heat"

# Start on a specific date
python run.py "generate weekly content" --start-date 2026-12-07

# Interactive: asks for a topic, or press Enter for weekly content
python run.py

# Options
python run.py "..." --no-search            # skip live web search
python run.py "..." --provider openai      # use OpenAI instead of Claude
python run.py "..." --model claude-sonnet-5-5
python run.py "..." --verbose              # watch every agent step
python run.py "..." --output-dir output/december
python run.py --demo                       # sample data, no API calls
```

Every run overwrites `output/content_calendar.json` and `output/posts.md` and keeps a copy in `output/archive/<date_time>_<mode>/`.

---

## Customising

Everything the agents know about the business lives in **`config/brand.yaml`**. You can edit it without touching code:

| Section | What it controls |
|---|---|
| `business`, `proof_points` | Facts the agents may use. The reviewer flags any claim that isn't listed. |
| `services` | Services in priority order (microcement and painting first) |
| `voice` | Tone, local Perth flavour, do's and don'ts |
| `calls_to_action` | Approved CTAs |
| `hashtags` | Brand, service and local tags, plus banned or low-value tags |
| `platform_rules` | Hashtag limits and caption lengths per platform |
| `posting_frequency` | Posts per platform per week (default: TikTok 5, Instagram 5, Facebook 4) |
| `posting_windows_awst` | Starting-point posting times. Update them with your real Insights data. |

**Model choice** (`.env`):

| Setting | Notes |
|---|---|
| `LLM_MODEL=claude-opus-5-5` (default) | Best writing quality |
| `LLM_MODEL=claude-sonnet-5-5` | About half the cost, still very good |
| `LLM_PROVIDER=openai`, `LLM_MODEL=gpt-5` | OpenAI alternative |

**Web search:** with no key, the Trend Researcher uses DuckDuckGo (free). For better, Australia-focused Google results, add a free `SERPER_API_KEY` from [serper.dev](https://serper.dev).

---

## The output files

### `content_calendar.json`

```jsonc
{
  "schema_version": "1.0",
  "business": "Perth Multi Services",
  "mode": "weekly",                       // or "topic"
  "timezone": "Australia/Perth",
  "week": { "start": "2026-12-07", "end": "2026-12-13" },
  "summary":  { "total_posts": 14, "per_platform": {...}, "review_status": {...}, "overall_score": 8 },
  "strategy": { "summary": "...", "posting_windows": [...] },
  "review":   { "summary": "...", "risk_flags": [...], "recommendations": [...] },
  "trend_insights": { "trends": [...], "platform_insights": [...], ... },
  "days": [ { "date": "2026-12-07", "weekday": "Monday", "public_holiday": null, "post_ids": ["tt-01"] } ],
  "posts": [
    {
      "post_id": "tt-01",
      "platform": "tiktok",
      "scheduled_at_local": "2026-12-07T19:30:00+08:00",
      "scheduled_at_utc":   "2026-12-07T11:30:00Z",
      "review": { "status": "approved", "issues": [] },
      "placeholders_to_fill": ["[suburb]"],
      "content": { "hook": "...", "script": [...], "on_screen_text": [...], "caption": "...", "hashtags": [...] },
      "publish_text": "Caption + hashtags, ready to paste",
      "first_comment": null,               // Instagram: the hashtag comment
      "media": [],                         // add video/photo URLs or file paths after filming
      "publish": { "status": "not_published", "provider": null, "external_id": null }
    }
  ]
}
```

`publish_text`, `first_comment`, `scheduled_at_utc` and `media` are all a posting API needs, so connecting a new service is a small adapter.

---

## Publishing (Postiz, MCP or any API)

The AI writes the content; **you film it**. The workflow:

1. Run the crew and read `posts.md`. Fill in any `[placeholders]` in the JSON.
2. Film the shots, upload the media somewhere with a public link (or keep local paths), and add them to each post's `media` list.
3. Preview, then send:

```bash
python publish.py --to postiz                  # DRY RUN: shows what would be sent
python publish.py --to postiz --list-channels  # check your connected Postiz channels
python publish.py --to postiz --live           # create DRAFTS in Postiz (recommended)
python publish.py --to postiz --live --post-type schedule   # let Postiz publish automatically
```

Safety rules in `publish.py`:
- Dry run by default. Nothing is sent without `--live`.
- Posts flagged ⚠️ *needs attention* are skipped (use `--include-flagged` to override).
- When scheduling (not drafts), posts with unfilled `[placeholders]` are skipped.
- TikTok and Instagram posts without media are sent as drafts, because they can't publish without a video or photo.
- After a live run, the JSON records what was sent, so running it again won't double-post.

Filter with `--platform instagram facebook` or `--post-id ig-01 tt-03`.

### Option A: Postiz REST API (recommended)

1. In Postiz: connect TikTok, Instagram and Facebook, then go to **Settings → Developers → Public API** and copy the key.
2. In `.env`: `POSTIZ_API_KEY=...` (self-hosted: also set `POSTIZ_API_URL=https://your-domain/api/public/v1`).
3. Optional: pin channel ids and per-platform settings in `config/publishing.yaml`.

Code: `pms_social/publishers/postiz.py`. Provider settings such as TikTok privacy level or Instagram post type are in `config/publishing.yaml`. If Postiz changes a field, edit it there using the [Postiz public API docs](https://docs.postiz.com/public-api).

### Option B: Postiz MCP server

```bash
python publish.py --to postiz-mcp --live
```

This runs a fifth CrewAI agent connected to the Postiz MCP server (`https://api.postiz.com/mcp/<your-api-key>` by default, override with `POSTIZ_MCP_URL`), which loads the posts using Postiz's own tools. It costs one LLM run per batch. Code: `pms_social/publishers/postiz_mcp.py`. You can reuse `postiz_mcp_server()` to give any agent Postiz tools:

```python
from crewai import Agent
from pms_social.publishers.postiz_mcp import postiz_mcp_server
agent = Agent(role="Publisher", goal="...", backstory="...", mcps=[postiz_mcp_server()])
```

### Option C: Any API through a webhook

Set `WEBHOOK_URL` (and optionally `WEBHOOK_AUTH_HEADER`) in `.env`, then run `python publish.py --to webhook --live`. Each post is sent as JSON, which works with Make, Zapier, n8n or your own endpoint (for example to forward to Buffer or the Meta Graph API, or to a Slack approval step).

### Adding another service

Subclass `Publisher` in `pms_social/publishers/base.py`, implement `publish_one(post, dry_run)`, and register it in `pms_social/publishers/__init__.py`. Every adapter receives the same post dict described above.

---

## Project structure

```
social-media-crew/
├── run.py                     # CLI: generate content
├── publish.py                 # CLI: send to Postiz / MCP / webhook
├── config/
│   ├── brand.yaml             # ← business facts, voice, hashtags, frequency (edit me)
│   └── publishing.yaml        # Postiz post type, channel ids, provider settings
├── pms_social/
│   ├── agents.py              # the 4 agents (role, goal, backstory)
│   ├── tasks.py               # the 4 task briefs + business-rule checks
│   ├── crew.py                # wires agents/tasks into a sequential crew; demo mode
│   ├── schemas.py             # Pydantic models for every agent's JSON output
│   ├── parsing.py             # JSON extraction + guardrails (auto-retry on bad output)
│   ├── assemble.py            # merges outputs into the final calendar
│   ├── writers.py             # writes content_calendar.json + posts.md
│   ├── perth_calendar.py      # Perth time zone, 7-day window, WA public holidays
│   ├── llm.py                 # Claude / OpenAI selection
│   ├── settings.py            # paths, .env, brand loading
│   ├── tools/web_search.py    # Serper or DuckDuckGo search tool
│   └── publishers/            # postiz.py, postiz_mcp.py, webhook.py, base.py
├── tests/                     # offline tests + sample data (fixtures)
├── examples/demo-output/      # example posts.md + content_calendar.json
└── output/                    # your generated files (git-ignored)
```

---

## Costs

Each weekly run makes roughly 10 to 30 model calls. As a guide, with **Claude Opus 5.5** ($4 per million input tokens, $20 per million output tokens) expect about **US$1–3 per weekly run**. Automatic retries and longer research push it to the top of that range. `claude-sonnet-5-5` costs about half. `--demo` and the tests cost nothing.

## Tests

```bash
pytest -q
```

The tests run offline. They include a full 4-agent CrewAI run using a fake LLM that replays the sample data and checks the automatic retry.

## Troubleshooting

| Problem | Fix |
|---|---|
| `No LLM API key found` | Add `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` to `.env` (in the `social-media-crew` folder). |
| `Search failed (...)` in verbose logs | DuckDuckGo rate-limited or blocked. Add `SERPER_API_KEY`, or run with `--no-search`. The run continues either way. |
| A run stops with a guardrail error | The agent couldn't produce valid output after 2 retries. Run again, or try `--verbose` to see why. Lowering `posting_frequency` also helps. |
| Times look wrong | All times are Perth (AWST, UTC+8). `scheduled_at_utc` is what APIs receive. |
| Postiz rejects a post | Run `--list-channels` to check the channel is connected, and compare `config/publishing.yaml` settings with the Postiz provider docs. |
| `zoneinfo` error on Windows | `pip install tzdata` (already in requirements.txt). |

> Always read the plan before posting. The Review Agent catches a lot, but you know your jobs, clients and consents best.
