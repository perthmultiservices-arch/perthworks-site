"""
LLM factory: one place that decides which model powers the agents.

Supported providers
-------------------
* anthropic (default) -> Claude, via CrewAI's native Anthropic integration
* openai              -> OpenAI models, via CrewAI's native OpenAI integration

Choose with `LLM_PROVIDER` / `LLM_MODEL` in `.env`, or `--provider` / `--model`
on the command line. If no provider is set, we use whichever API key exists
(Anthropic first).
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from crewai import LLM

# Default model per provider. Override with LLM_MODEL or --model.
DEFAULT_MODELS = {
    "anthropic": "claude-opus-5-5",   # Claude Opus 5.5: best writing quality
    "openai": "gpt-5",
}

API_KEY_ENV = {"anthropic": "ANTHROPIC_API_KEY", "openai": "OPENAI_API_KEY"}


@dataclass(frozen=True)
class LLMChoice:
    provider: str
    model: str

    @property
    def label(self) -> str:
        return f"{self.provider}/{self.model}"


class LLMConfigError(RuntimeError):
    """Raised when no usable provider/API key is configured."""


def resolve_llm_choice(provider: str | None = None, model: str | None = None) -> LLMChoice:
    """Work out provider + model from CLI args, then env vars, then defaults."""
    provider = (provider or os.getenv("LLM_PROVIDER") or "").strip().lower()

    if not provider:
        # No explicit choice: pick the first provider that has a key.
        if os.getenv("ANTHROPIC_API_KEY"):
            provider = "anthropic"
        elif os.getenv("OPENAI_API_KEY"):
            provider = "openai"
        else:
            raise LLMConfigError(
                "No LLM API key found. Add ANTHROPIC_API_KEY (or OPENAI_API_KEY) to your .env file. "
                "Tip: run `python run.py --demo` to try the pipeline without any API key."
            )

    if provider not in DEFAULT_MODELS:
        raise LLMConfigError(f"Unknown LLM provider '{provider}'. Use 'anthropic' or 'openai'.")

    if not os.getenv(API_KEY_ENV[provider]):
        raise LLMConfigError(f"LLM provider is '{provider}' but {API_KEY_ENV[provider]} is not set in .env.")

    model = (model or os.getenv("LLM_MODEL") or DEFAULT_MODELS[provider]).strip()
    # Accept "anthropic/claude-..." style names too.
    if "/" in model:
        model = model.split("/", 1)[1]
    return LLMChoice(provider=provider, model=model)


def build_llm(choice: LLMChoice) -> LLM:
    """Create the CrewAI LLM object shared by all four agents."""
    if choice.provider == "anthropic":
        # Notes for Claude:
        # * stream=True: long outputs (a full week of posts) can take minutes.
        #   Streaming avoids HTTP timeouts on large responses.
        # * max_tokens=64000 leaves room for the model's thinking plus a
        #   week of JSON content (and reviewer rewrites). It is a ceiling,
        #   not a target: you only pay for tokens actually generated.
        # * No temperature/top_p: current Claude models reject sampling
        #   parameters, and the defaults already give varied, natural copy.
        return LLM(
            model=f"anthropic/{choice.model}",
            max_tokens=int(os.getenv("LLM_MAX_TOKENS", "64000")),
            stream=True,
            max_retries=3,
        )

    # OpenAI: leave sampling at the provider default (GPT-5-class models only
    # accept the default temperature).
    return LLM(model=f"openai/{choice.model}", max_retries=3)
