"""Capability-first execution: tools are a means to an end.

An agent is never locked to one tool. For each capability it needs, it works through every tool its own lane may use
that serves the capability (strongest first), then every tool for each substitute capability, in that order. Only when
all of them have been tried does it report a gap, and the gap is written to the agent's failure log and shown to the
owner in plain words. Lanes still hold: an agent only ever receives tools its own lane is registered for, so
flexibility never lets an agent leave its silo. Everything here is deterministic and reads tools only from the current
profiles, so new tools join the chain on the next build and removed tools leave it.
"""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import datetime, timezone

from .build import APP_PROVIDERS_PATH, CAPABILITIES_PATH, PROFILES_PATH, load_registry

OUTCOMES = frozenset({"ok", "failed", "unavailable", "contained", "empty", "timeout"})


@dataclass(frozen=True)
class Attempt:
    tool: str
    capability: str
    outcome: str
    detail: str = ""


class Executor:
    def __init__(self, profiles: dict | None = None, capabilities: list[dict] | None = None, registry: dict | None = None, app: list[dict] | None = None):
        self.profiles = profiles or json.loads(PROFILES_PATH.read_text())
        raw = capabilities or json.loads(CAPABILITIES_PATH.read_text())["capabilities"]
        self.labels = {capability["id"]: capability["label"] for capability in raw}
        self.fallbacks = {capability["id"]: capability.get("fallbacks", []) for capability in raw}
        registry = registry or load_registry()
        self.lanes: dict[str, set[str]] = {server["id"]: set(server.get("agents", [])) for server in registry["servers"]}
        app = app if app is not None else (json.loads(APP_PROVIDERS_PATH.read_text())["providers"] if APP_PROVIDERS_PATH.exists() else [])
        for provider in app:
            self.lanes.setdefault(provider["id"], set()).update(provider.get("agentIds", []))

    def chain(self, capability: str, agent: str) -> list[tuple[str, str]]:
        """Every configuration the agent's lane allows, in the order it tries them: the capability's own tools, strongest
        first, then each substitute capability's tools."""
        steps: list[tuple[str, str]] = []
        seen: set[str] = set()
        for option in (capability, *self.fallbacks.get(capability, [])):
            for tool in self.profiles["capabilityTools"].get(option, []):
                if tool not in seen and agent in self.lanes.get(tool.split("/", 1)[0], set()):
                    seen.add(tool)
                    steps.append((option, tool))
        return steps

    def next_step(self, capability: str, agent: str, attempts: list[Attempt], mission: str = "", run: str = "", action: str = "") -> dict:
        """The next tool to try, or, once every configuration is exhausted, the failure-log entry and the owner notice."""
        unknown = {attempt.outcome for attempt in attempts} - OUTCOMES
        if unknown:
            raise ValueError(f"Unknown attempt outcomes: {', '.join(sorted(unknown))}.")
        if any(attempt.outcome == "ok" for attempt in attempts):
            return {"status": "served"}
        tried = {attempt.tool for attempt in attempts}
        for option, tool in self.chain(capability, agent):
            if tool not in tried:
                return {"status": "try", "capability": option, "tool": tool}
        return {"status": "gap", "failureLog": self.failure_entry(capability, agent, attempts, mission, run, action),
                "notice": self.notice(capability, agent, attempts, action)}

    def notice(self, capability: str, agent: str, attempts: list[Attempt], action: str = "") -> str:
        what = action or self.labels.get(capability, capability).lower()
        if not attempts:
            return (f"No connected tool in agent {agent}'s lane can do this part of the mission: {what}. Connect a provider that serves "
                    f"{self.labels.get(capability, capability)}, or ask an administrator to run it.")
        return (f"Agent {agent} could not complete this part of the mission: {what}. It tried every tool its lane allows "
                f"({len(attempts)} configurations across {len({attempt.capability for attempt in attempts})} capabilities) and none returned a usable "
                f"result. The details are in the agent's failure log. Connect another provider that serves {self.labels.get(capability, capability)}, "
                f"or ask an administrator to run it.")

    def failure_entry(self, capability: str, agent: str, attempts: list[Attempt], mission: str = "", run: str = "", action: str = "") -> dict:
        """A failure record in the shape of the app's agent learning repository (outcome 'failure')."""
        recorded = datetime.now(timezone.utc).isoformat(timespec="seconds")
        considered = [capability, *self.fallbacks.get(capability, [])]
        steps = [f"{attempt.capability}: {attempt.tool} returned {attempt.outcome}{f' ({attempt.detail})' if attempt.detail else ''}" for attempt in attempts]
        return {"key": "gap:" + hashlib.sha256(f"{mission}|{run}|{agent}|{capability}".encode()).hexdigest()[:16], "agentId": agent, "sourceAgentId": agent,
                "outcome": "failure", "missionId": mission, "runId": run, "recordedAt": recorded, "capability": capability, "action": action,
                "method": {"approach": "Capability-first execution: every tool the lane allows for the capability, then for each substitute capability",
                           "steps": steps or ["No tool in this lane serves the capability or any substitute."],
                           "validation": [f"Capabilities considered: {', '.join(considered)}", f"Configurations tried: {len(attempts)}"]},
                "result": self.notice(capability, agent, attempts, action)}
