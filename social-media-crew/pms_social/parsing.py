"""
Turning agent text into validated data.

Every task asks its agent for a single JSON object. A CrewAI *guardrail*
(a function that runs after the agent answers) parses that JSON, validates it
against the Pydantic model and runs extra business checks. If anything is
wrong, the guardrail returns the problems to the agent, which then fixes its
answer automatically (up to `guardrail_max_retries` times).

This works the same with Claude and OpenAI because it only relies on plain
text output, not on provider-specific "structured output" features.
"""

from __future__ import annotations

import json
import re
from typing import Any, Callable, TypeVar

from pydantic import BaseModel, ValidationError

M = TypeVar("M", bound=BaseModel)

# A check receives the validated model and returns a list of problems
# (empty list = all good).
ExtraCheck = Callable[[Any], list[str]]

_FENCE_RE = re.compile(r"```(?:json|JSON)?\s*(.*?)```", re.DOTALL)


def extract_json(text: str) -> Any:
    """Pull the first JSON object out of an LLM answer.

    Handles the usual wrappers: ```json fences, a sentence before/after the
    JSON, or "Final Answer:" prefixes.
    """
    if not text or not text.strip():
        raise ValueError("The answer was empty.")

    candidates = [m.group(1) for m in _FENCE_RE.finditer(text)] + [text]
    decoder = json.JSONDecoder()
    for candidate in candidates:
        candidate = candidate.strip()
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            pass
        # Fall back to the first '{' and let raw_decode find where it ends.
        start = candidate.find("{")
        while start != -1:
            try:
                obj, _end = decoder.raw_decode(candidate[start:])
                return obj
            except json.JSONDecodeError:
                start = candidate.find("{", start + 1)
    raise ValueError("No valid JSON object found in the answer.")


def parse_model(text: str, model: type[M]) -> M:
    """Extract JSON from `text` and validate it as `model`."""
    return model.model_validate(extract_json(text))


def _format_validation_error(err: ValidationError, limit: int = 15) -> str:
    lines = []
    for e in err.errors()[:limit]:
        loc = ".".join(str(p) for p in e.get("loc", ())) or "(root)"
        lines.append(f"- {loc}: {e.get('msg')}")
    more = len(err.errors()) - limit
    if more > 0:
        lines.append(f"- ... and {more} more")
    return "\n".join(lines)


def make_guardrail(model: type[M], extra_check: ExtraCheck | None = None) -> Callable[[Any], tuple[bool, Any]]:
    """Build a CrewAI guardrail that enforces `model` (+ optional business rules).

    On success it returns the validated Pydantic object, so the task's raw
    output becomes clean JSON for the next agent. On failure it returns a
    message that tells the agent exactly what to fix.
    """

    # No type annotations on purpose: CrewAI inspects the guardrail's signature
    # and rejects string annotations (this module uses `from __future__ import annotations`).
    def guardrail(task_output):  # returns (passed: bool, result_or_error)
        raw = getattr(task_output, "raw", task_output)
        try:
            parsed = parse_model(str(raw), model)
        except ValidationError as err:
            return False, (
                "Your JSON does not match the required structure. Fix these fields and return the "
                f"COMPLETE corrected JSON object only:\n{_format_validation_error(err)}"
            )
        except ValueError as err:
            return False, (
                f"{err} Return ONLY one JSON object (no commentary) that follows the structure "
                "shown in the expected output."
            )

        if extra_check is not None:
            problems = extra_check(parsed)
            if problems:
                bullet_list = "\n".join(f"- {p}" for p in problems[:20])
                return False, (
                    "The JSON is valid but breaks these rules. Fix them and return the COMPLETE "
                    f"corrected JSON object only:\n{bullet_list}"
                )
        return True, parsed

    guardrail.__name__ = f"validate_{model.__name__}"
    return guardrail
