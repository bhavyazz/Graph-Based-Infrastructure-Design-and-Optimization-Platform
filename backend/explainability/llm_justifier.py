"""
LLM Justifier.

Given the final architecture graph, its metric tuple, the action trajectory,
and the GNNExplainer subgraph, calls an Anthropic model with a strict template
to emit a natural-language justification per design decision.

Uses Claude claude-haiku-4-5-20251001 by default (fast, cheap, sufficient for structured output).
"""
from __future__ import annotations

import logging
import os
from typing import Any

logger = logging.getLogger(__name__)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
DEFAULT_MODEL = "claude-haiku-4-5-20251001"

JUSTIFICATION_PROMPT = """\
You are an infrastructure architect explaining design decisions to engineers.
You will receive structured data and must produce a concise justification.

STRICT OUTPUT FORMAT — respond ONLY with valid JSON matching this schema exactly:
{{
  "headline": "<15-word summary of the architecture>",
  "decisions": [
    {{
      "decision": "<what was chosen>",
      "rationale": "<why this was optimal given constraints>",
      "trade_off": "<what was sacrificed>"
    }}
  ],
  "constraint_satisfaction": {{
    "latency": "<met/not met — actual vs target>",
    "cost": "<met/not met — actual vs budget>",
    "reliability": "<met/not met — actual vs min>",
    "scalability": "<assessment>"
  }},
  "key_risks": ["<risk 1>", "<risk 2>"],
  "counterfactual_summary": "<1 sentence on what changed under stress>"
}}

DATA:
Requirements: {requirements}
Metrics: {metrics}
Top actions taken: {actions}
Critical subgraph nodes: {critical_nodes}
Counterfactual results: {counterfactuals}
"""


def justify(
    requirements: dict,
    metrics: dict,
    action_trajectory: list[dict],
    critical_nodes: list[dict],
    counterfactual_results: list[dict] | None = None,
    model: str = DEFAULT_MODEL,
) -> dict:
    """
    Call Anthropic API with strict JSON template.
    Returns parsed JSON dict.
    Falls back to a structured heuristic response if API unavailable.
    """
    if not ANTHROPIC_API_KEY:
        return _heuristic_justify(requirements, metrics, action_trajectory, critical_nodes, counterfactual_results)

    try:
        import anthropic
        client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)

        top_actions = [
            {"action": a.get("action", ""), "reward_delta": a.get("reward_delta", 0)}
            for a in sorted(action_trajectory, key=lambda x: abs(x.get("reward_delta", 0)), reverse=True)[:5]
        ]

        prompt = JUSTIFICATION_PROMPT.format(
            requirements=_fmt(requirements),
            metrics=_fmt(metrics),
            actions=_fmt(top_actions),
            critical_nodes=_fmt(critical_nodes[:5]),
            counterfactuals=_fmt(counterfactual_results or []),
        )

        response = client.messages.create(
            model=model,
            max_tokens=1024,
            messages=[{"role": "user", "content": prompt}],
        )
        text = response.content[0].text.strip()

        import json
        return json.loads(text)

    except Exception as exc:
        logger.warning(f"LLM justifier API call failed: {exc} — using heuristic fallback")
        return _heuristic_justify(requirements, metrics, action_trajectory, critical_nodes, counterfactual_results)


def _fmt(obj: Any) -> str:
    import json
    return json.dumps(obj, indent=None, default=str)


def _heuristic_justify(
    requirements: dict,
    metrics: dict,
    action_trajectory: list[dict],
    critical_nodes: list[dict],
    counterfactuals: list[dict] | None,
) -> dict:
    """Structured fallback when LLM is unavailable."""
    lat_ok   = metrics.get("avg_latency_ms", 9999) <= requirements.get("max_latency_ms", 200)
    cost_ok  = metrics.get("total_cost_monthly", 9999) <= requirements.get("budget_monthly_usd", 5000)
    rel_ok   = metrics.get("reliability", 0) >= requirements.get("min_reliability", 0.999)

    actions_summary = [a.get("action", "unknown") for a in action_trajectory[-5:]]
    critical_types  = [n.get("component_type", "unknown") for n in critical_nodes[:3]]

    headline = (
        "Multi-tier architecture optimized for "
        + ("low latency" if lat_ok else "moderate latency")
        + " within budget"
    )

    return {
        "headline": headline,
        "decisions": [
            {
                "decision": f"Added {t} for critical path reliability",
                "rationale": "GNNExplainer identified this component as high-betweenness in the request path",
                "trade_off": "Increased monthly cost by ~15%",
            }
            for t in critical_types[:2]
        ] + [
            {
                "decision": f"Action: {a}",
                "rationale": "RL agent selected this to maximise multi-objective reward",
                "trade_off": "Unknown without LLM analysis",
            }
            for a in actions_summary[:2]
        ],
        "constraint_satisfaction": {
            "latency":    f"{'Met' if lat_ok else 'Not met'} — {metrics.get('avg_latency_ms', 'N/A')}ms vs {requirements.get('max_latency_ms', 'N/A')}ms target",
            "cost":       f"{'Met' if cost_ok else 'Not met'} — ${metrics.get('total_cost_monthly', 'N/A')}/mo vs ${requirements.get('budget_monthly_usd', 'N/A')} budget",
            "reliability":f"{'Met' if rel_ok else 'Not met'} — {metrics.get('reliability', 'N/A')} vs {requirements.get('min_reliability', 'N/A')} minimum",
            "scalability": f"Score: {metrics.get('scalability_score', 'N/A')}",
        },
        "key_risks": [
            "Single point of failure if no load balancer present",
            "DB contention under flash-sale workloads without read replicas",
        ],
        "counterfactual_summary": (
            f"{len(counterfactuals or [])} stress scenarios evaluated — "
            + (f"system survived {sum(1 for c in (counterfactuals or []) if c.get('survived', False))} of them"
               if counterfactuals else "no counterfactuals run yet")
        ),
        "_generated_by": "heuristic_fallback",
    }
