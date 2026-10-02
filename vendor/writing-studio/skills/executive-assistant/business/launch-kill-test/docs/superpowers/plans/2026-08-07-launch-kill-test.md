# Launch Kill Test Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standalone Agent Skill that stress-tests launch copy with grounded, repeatable simulated buyers and calibrates its findings against real outcomes.

**Architecture:** JSON/JSONL run artifacts are the stable interface. The skill instructions create and interpret briefs, personas, and reactions; standard-library Python helpers validate artifacts, aggregate findings, compare fixed-persona revisions, persist user learning, and render a self-contained HTML report.

**Tech Stack:** Agent Skill Markdown, Python 3.11+ standard library only (`json`, `csv`, `re`, `statistics`, `pathlib`, `html`, `unittest`), no third-party packages, no network calls.

## Global Constraints

- The package must work without external libraries, API keys, databases, browsers, or network access.
- Every report must distinguish evidence-grounded findings from assumption-grounded findings.
- The package must not claim conversion-rate prediction or invent proof, customer quotes, names, or metrics.
- Retests must reuse identical persona IDs and reject more than one changed variable.
- Python tests must use `unittest` and run with `python -m unittest discover -s tests -v`.
- User-facing verdicts are exactly `LAUNCH`, `RERUN`, or `STOP`.

---

### Task 1: Artifact schemas and validation

**Files:**
- Create: `scripts/validate.py`
- Create: `assets/brief.minimal.json`
- Create: `assets/brief.example.json`
- Create: `tests/test_validate.py`

**Interfaces:**
- `validate_brief(data: dict) -> list[str]`
- `validate_persona(data: dict) -> list[str]`
- `validate_reaction(data: dict) -> list[str]`
- `validate_run_directory(path: pathlib.Path) -> list[str]`

- [ ] **Step 1: Write failing tests** for required brief fields, rejection of missing reaction evidence fields, and valid fixture acceptance.
- [ ] **Step 2: Run `python -m unittest tests.test_validate -v` and verify the failures are caused by missing validators.**
- [ ] **Step 3: Implement minimal standard-library validators with stable error strings.**
- [ ] **Step 4: Run the focused tests and then `python -m unittest discover -s tests -v`.**
- [ ] **Step 5: Commit the schema and validator work.**

### Task 2: Evidence-aware aggregation and verdicts

**Files:**
- Create: `scripts/aggregate.py`
- Create: `tests/test_aggregate.py`
- Create: `assets/fixture/reactions.jsonl`

**Interfaces:**
- `load_reactions(path: pathlib.Path) -> list[dict]`
- `extract_themes(reactions: list[dict]) -> list[dict]`
- `check_saturation(reactions: list[dict], window: int = 3) -> dict`
- `compute_verdict(themes: list[dict], saturation: dict, evidence_status: str) -> dict`
- `aggregate_run(run_dir: pathlib.Path) -> dict`

- [ ] **Step 1: Write failing tests** for killer-vs-drag severity, evidence-status separation, saturation, realism warnings, and exact verdict strings.
- [ ] **Step 2: Run the focused aggregation tests and verify expected failures.**
- [ ] **Step 3: Implement deterministic theme normalization, counts, severity, evidence grouping, saturation, and verdict rules.**
- [ ] **Step 4: Run the focused tests and full suite.**
- [ ] **Step 5: Commit aggregation and fixtures.**

### Task 3: Revision comparison

**Files:**
- Create: `scripts/compare.py`
- Create: `tests/test_compare.py`

**Interfaces:**
- `compare_personas(before: list[dict], after: list[dict]) -> list[str]`
- `changed_fields(before_brief: dict, after_brief: dict) -> list[str]`
- `compare_runs(before_dir: pathlib.Path, after_dir: pathlib.Path) -> dict`

- [ ] **Step 1: Write failing tests** for identical persona enforcement, one-variable enforcement, killed/surviving/introduced themes, and invalid comparisons.
- [ ] **Step 2: Run the focused comparison tests and verify expected failures.**
- [ ] **Step 3: Implement the comparison contract using only standard-library data structures.**
- [ ] **Step 4: Run the focused tests and full suite.**
- [ ] **Step 5: Commit comparison support.**

### Task 4: Persistent learning and real-world calibration

**Files:**
- Create: `scripts/learn.py`
- Create: `tests/test_learn.py`

**Interfaces:**
- `load_profile(root: pathlib.Path) -> dict`
- `record_run(profile_path: pathlib.Path, run: dict) -> dict`
- `record_outcome(profile_path: pathlib.Path, outcome: dict) -> dict`
- `calculate_recall(predicted: list[str], heard: list[str]) -> dict`

- [ ] **Step 1: Write failing tests** for append-only outcome records, explicit mapping recall, fallback-floor labeling, and confirmed/rejected theme persistence.
- [ ] **Step 2: Run the focused learning tests and verify expected failures.**
- [ ] **Step 3: Implement profile persistence and calibration without overwriting prior evidence.**
- [ ] **Step 4: Run the focused tests and full suite.**
- [ ] **Step 5: Commit calibration support.**

### Task 5: HTML report and transcript viewer

**Files:**
- Create: `scripts/threads.py`
- Create: `tests/test_threads.py`

**Interfaces:**
- `render_report(report: dict, reactions: list[dict]) -> str`
- `write_report(run_dir: pathlib.Path) -> pathlib.Path`

- [ ] **Step 1: Write failing tests** for HTML escaping, required report sections, synthetic-quote labeling, and stable output path.
- [ ] **Step 2: Run the focused tests and verify expected failures.**
- [ ] **Step 3: Implement a self-contained HTML report with no external assets.**
- [ ] **Step 4: Run the focused tests and full suite.**
- [ ] **Step 5: Commit report generation.**

### Task 6: Skill instructions and reference pack

**Files:**
- Create: `SKILL.md`
- Create: `README.md`
- Create: `references/consult.md`
- Create: `references/evidence.md`
- Create: `references/personas.md`
- Create: `references/simulation.md`
- Create: `references/diagnosis.md`
- Create: `references/rewrite.md`
- Create: `references/calibration.md`
- Create: `tests/test_package_contract.py`

**Interfaces:**
- The Markdown package must invoke the helper contracts from Tasks 1–5 and preserve the exact verdict, realism, evidence, and comparison rules.

- [ ] **Step 1: Write failing contract tests** that assert required files, exact user-facing verdicts, no-forecast language, and standard-library-only script imports.
- [ ] **Step 2: Run the contract tests and verify expected failures.**
- [ ] **Step 3: Write the skill instructions and references as a concise first-run workflow with honest limitations.**
- [ ] **Step 4: Run contract tests and full suite.**
- [ ] **Step 5: Commit the package contract.**

### Task 7: End-to-end and adversarial subagent test fixtures

**Files:**
- Create: `tests/test_end_to_end.py`
- Create: `tests/fixtures/grounded_evidence.txt`
- Create: `tests/fixtures/launch_v1.json`
- Create: `tests/fixtures/launch_v2.json`
- Create: `docs/subagent-test-protocol.md`

**Interfaces:**
- The fixture run must produce a report, a verdict, a calibration record, and a revision diff using only checked-in artifacts.

- [ ] **Step 1: Write failing end-to-end tests** for grounded and assumption-only runs, a realistic-warning path, revision comparison, and calibration recall.
- [ ] **Step 2: Run the end-to-end tests and verify expected failures.**
- [ ] **Step 3: Implement fixture orchestration and document three adversarial subagent roles: skeptical buyer, methodology auditor, and AppSumo buyer.**
- [ ] **Step 4: Run the complete suite and execute the subagent test protocol against the package.**
- [ ] **Step 5: Commit the verified end-to-end package.**
