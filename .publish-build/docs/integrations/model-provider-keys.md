# Model provider API keys — Cloudflare secret setup (handoff)

This note tells Cursor (and any deployer) which provider API keys the app's model routing needs and exactly how to set them. **No key values appear in this file or anywhere in the repository.** Secrets live only in Cloudflare's encrypted secret store and in a local, gitignored `.dev.vars` for development.

## Required secrets (as of 2026-10-18 model-routing work)

| Env var | Used by | Status |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Agent brains a1/a2/a7/a10/a11; Information Domain Analysis; Writing Studio | **Must be set** — a1/a2/a10 moved to the Anthropic brain 2026-10-18 (`72376a9`); IDA + Writing Studio move to Claude in the same model-routing pass. A missing key makes these surfaces fail safe (send nothing, no fallback). |
| `XAI_API_KEY` | Agent brains a3/a4/a5; Entity Search; Social Research; Grid news summarization; **Grok live-X (Live Search)** | **Must be set** — Entity + Social Research route to Grok (`dc13d59`), Grid news summarization live (`f0af66f`), and every Grok call now pulls live posts from X via Live Search (`db62063`). |
| `ANTHROPIC_MODEL` | Optional override for the Anthropic model (default `claude-sonnet-4-5`) | Optional |
| `XAI_MODEL` | Optional override for the xAI model (default `grok-4`) | Optional — set `grok-4.7` to run live-X on the newer Grok. |
| `XAI_LIVE_SEARCH_MODE` | Global Grok Live Search mode: `on` (default), `auto`, or `off` | Optional — `off` disables live-X without a code change. |
| `XAI_LIVE_SEARCH_MAX` | Cap on X results per Live Search call (1–50) | Optional — unset uses the provider default. |
| `GEMINI_API_KEY` | Agent brains a6/a8/a9/a12; Grid media studio; **intake SOURCE REVIEW** (direct Gemini, Teable fallback — `9febfe3`) | **Must be set** — intake source review now calls the direct Gemini API. |
| `GEMINI_FALLBACK_FAST_MODEL` | Optional override for the Gemini model (default `gemini-3.8-flash`) | Optional |
| `TEABLE_AI_API_KEY` | Default system AI for all other features; Mission Intake request review/cues; prompt generation; **logged backup** for every non-Teable feature | Already configured |
| Qolaba key (`QOLABA_API_KEY`) | Mission Intake request review / cue preview (Gemini `google/gemini-2.5-flash` via Qolaba, Teable fallback) | Already configured |

## How to set them in Cloudflare (production)

Use Wrangler against the Worker/Pages project, or the Cloudflare dashboard. **The value is entered interactively or pasted into the dashboard — never written to a file, never committed.**

```sh
# Interactive: Wrangler prompts for the value; it is stored encrypted by Cloudflare.
wrangler secret put ANTHROPIC_API_KEY
wrangler secret put XAI_API_KEY
```

Dashboard path: Workers & Pages → (project) → Settings → Variables and Secrets → add as **Secret** (encrypted), not plaintext Variable.

## Local development

A gitignored `.dev.vars` at the repo root holds the same keys for local runs (Wrangler and Next.js read it). It is listed in `.gitignore` (`.dev.vars`, `.env*`) and must never be committed or copied into a tracked file. Each developer creates their own.

## Security notes

- Any key pasted into a chat, PR, or issue is considered exposed and should be **rotated** in the provider console before production use.
- Fail-safe behavior is intentional: `agentReasoningClient` and the feature model selectors send nothing and do not fall back to another provider when a key is absent, so a misconfiguration degrades to "no output," never to a silent wrong-provider call.
- The Teable **base** token (`TEABLE_APP_TOKEN` / `TEABLE_API_KEY`) is the database credential and is kept off agent/model calls; do not substitute it for `TEABLE_AI_API_KEY` (the AI proxy credential).
