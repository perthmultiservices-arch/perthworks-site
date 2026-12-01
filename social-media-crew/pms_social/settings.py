"""
Project-wide settings: paths, environment variables and the brand profile.

Everything configurable lives in two places:
  * `.env`               -> secrets and runtime switches (API keys, LLM provider, model)
  * `config/brand.yaml`  -> what the agents know about Perth Multi Services
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import yaml
from dotenv import load_dotenv

# --- Paths -------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = PROJECT_ROOT / "config"
DEFAULT_BRAND_FILE = CONFIG_DIR / "brand.yaml"
DEFAULT_OUTPUT_DIR = PROJECT_ROOT / "output"
FIXTURES_DIR = PROJECT_ROOT / "tests" / "fixtures"

# --- Time zone ---------------------------------------------------------------
# Perth runs on AWST (UTC+8) all year round: Western Australia has no daylight
# saving, so the UTC offset never changes.
PERTH_TZ = ZoneInfo("Australia/Perth")

# The three platforms this system writes for. Their order is the display order
# in posts.md.
PLATFORMS: tuple[str, ...] = ("tiktok", "instagram", "facebook")
PLATFORM_LABELS = {"tiktok": "TikTok", "instagram": "Instagram", "facebook": "Facebook"}


def load_env() -> None:
    """Load `.env` from the project folder and set safe CrewAI defaults.

    CrewAI can ask an interactive "view your execution trace?" question at the
    end of the first run, which would block an unattended CLI. We switch that
    off unless the user explicitly turned tracing on in their `.env`.
    """
    load_dotenv(PROJECT_ROOT / ".env")
    os.environ.setdefault("CREWAI_TRACING_ENABLED", "false")


def load_brand(path: str | Path | None = None) -> dict[str, Any]:
    """Read the brand profile YAML into a plain dict."""
    brand_path = Path(path) if path else DEFAULT_BRAND_FILE
    with brand_path.open(encoding="utf-8") as fh:
        brand = yaml.safe_load(fh) or {}
    if "business" not in brand:
        raise ValueError(f"{brand_path} has no 'business' section; is it the right file?")
    return brand


def brand_brief(brand: dict[str, Any]) -> str:
    """Render the brand profile as YAML text for the agents' prompts.

    YAML is compact and LLMs read it reliably. We drop the scheduling sections
    here because only the Scheduler needs them (it gets them separately).
    """
    skip = {"posting_frequency", "posting_windows_awst"}
    trimmed = {k: v for k, v in brand.items() if k not in skip}
    return yaml.safe_dump(trimmed, sort_keys=False, allow_unicode=True, width=110).strip()


def env_flag(name: str, default: bool = False) -> bool:
    """Read a true/false switch from the environment."""
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}
