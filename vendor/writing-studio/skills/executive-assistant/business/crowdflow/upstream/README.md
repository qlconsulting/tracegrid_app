# crowdflow-cli

Backtest a cold-outreach pitch against a simulated crowd before you send it. The CLI runs the
full pipeline from the `crowdflow` skill — brief, personas, conversation simulation, and a
graded objection map — against any OpenAI-compatible API (DeepSeek, OpenAI, Groq, Ollama, ...).

## Install

One **universal source zip** that works identically on Windows, macOS and Linux — any machine
with Python 3.9+:

```bash
pip install crowdflow-cli-<version>.zip      # or: extract, then pip install .
crowdflow configure                          # store API key / base URL / model
crowdflow doctor                             # verify everything works
```

`configure` prompts for the API key, base URL and model, then tests the connection. A
buyer-facing guide ships inside every zip as `INSTALL.txt`.

Developers can also install from source as usual:

```bash
pip install .            # from this directory
crowdflow --version
```

Or run in place without installing: `python -m crowdflow_cli` (or the `crowdflow.bat` launcher).

The zip is built with:

```bash
build.bat        # (Windows) writes dist/crowdflow-cli-<version>.zip
```

Only an explicit allow-list is packaged — pyproject.toml, MANIFEST.in, README.md, LICENSE,
INSTALL.txt and the `crowdflow_cli` package — and the staged tree is audited and scanned for
secrets before zipping. No `.env`, no `config.json`, no `runs/`, no build junk: the zip is
exactly the product.

## Configure

```bash
crowdflow configure                 # interactive: key, base URL, model + connection test
crowdflow configure --key sk-...    # non-interactive
crowdflow configure --show          # what is currently configured
crowdflow configure --unset         # remove the stored config
crowdflow config                    # quick summary of the effective config
crowdflow doctor                    # diagnose config, connectivity and install
```

Configuration is read, highest to lowest precedence:

1. command-line flags (`--key`, `--base-url`, `--model`)
2. environment variables (`CROWDFLOW_API_KEY`, `CROWDFLOW_BASE_URL`, `CROWDFLOW_MODEL`)
3. `./.env` in the current directory (project-scoped; `configure --local`)
4. the user config file (`%APPDATA%\crowdflow\config` on Windows, `~/.config/crowdflow/config`
   on Linux, `~/Library/Application Support/crowdflow/config` on macOS)
5. built-in defaults (`https://api.deepseek.com/v1`, `deepseek-chat`)

The config file path can be overridden with `CROWDFLOW_CONFIG` or the global `--config PATH`
flag. The API key is stored outside the repo and never committed.

## Pipeline settings (config.json)

On top of the API config there is a second file that tunes *how a run is cast and simulated*.
Scaffold it with:

```bash
crowdflow init                       # writes ./config.json
crowdflow init --force               # overwrite an existing one
```

```jsonc
{
  "brief": {
    "temperature": 0.6,              // creativity for the brief model
    "max_tokens": 4000,
    "repair_attempts": 3             // times a draft pitch is repaired before giving up
  },
  "personas": {
    "count": 9,                      // audience size (1-40)
    "temperature": 1.0,
    "max_tokens": 8000,
    "attention_range": [0.2, 0.6],   // how much of the pitch people actually read
    "axes": ["budget", "incumbent", "authority", "burned", "unaware",
             "channel", "timing", "fit"]   // one persona per axis
  },
  "simulation": {
    "temperature": 0.9,
    "max_tokens": 6000,
    "parallel": 1                    // personas in flight (default for --parallel)
  },
  "realism": {
    "email": { "open": [0.20, 0.50], "reply": [0.00, 0.15] },
    "dm":    { "open": [0.45, 0.90], "reply": [0.02, 0.25] }
  },
  "runs_dir": "runs"
}
```

Every key is optional; missing keys fall back to the default above. Out-of-range numbers are
clamped (with a warning), unknown keys are ignored, and a broken JSON file is skipped. Settings
are read, highest to lowest:

1. `--settings PATH` flag or `CROWDFLOW_SETTINGS` env var
2. `./config.json` in the current directory
3. `<user config dir>/config.json`
4. built-in defaults

The `realism` values override the channel's expected open/reply rates on the brief, so the
per-persona budget and the final report measure against the same numbers.

## Usage

```bash
crowdflow new "I'm pitching game developers to port their game, over email"
crowdflow personas runs/game-port-email-v1
crowdflow simulate runs/game-port-email-v1     # add --parallel 4 for concurrency
crowdflow report runs/game-port-email-v1       # report.json + threads.html
crowdflow run "I'm pitching ..."               # all of the above in one shot
crowdflow run -b brief.json                    # full pipeline from an existing brief
crowdflow "cold email to indie studios"        # one-shot: condensed summary only
crowdflow report --full runs/...               # also dump the full objection map
crowdflow serve runs/game-port-email-v1        # host threads.html, Ctrl-C to stop
crowdflow chat runs/game-port-email-v1         # ask the model about a run (interactive)
crowdflow chat runs/... "why did TRUST hurt most?"
crowdflow compare runs/v1 runs/v2              # A/B difference between two runs
```

`report`, `run` and the one-shot form print a compact summary (conversion, objections, biggest
leak, realism check, verdict) and then host `threads.html` on a localhost server and open it in
your browser; the server stops when you press Ctrl-C. Add `--full` to also print the full objection
map in the terminal, or `--no-host` to skip the local server. Debug logging goes to a log file
under the config directory; add `-v` to also see it on stderr.

`chat` loads the run's brief, report and outcomes into the context and answers questions about
them (one-off with a question argument, or an interactive session otherwise; `exit`/`quit`/Ctrl-C
leaves). It only answers from the run's own data and says so when the run doesn't record the
answer.

## Terminal colours

Colours and boxed output are on by default on a terminal, and off automatically when output is
piped, when `NO_COLOR`, `CLICOLOR=0` or `TERM=dumb` is set. Force the behaviour with the global
`--color auto|always|never` flag.

## Outputs

A run directory `runs/<slug>-v1/` contains:

- `brief.json` — the pitch, channel, and the objection map predicted before any simulation
- `personas.json` — the simulated audience (one per objection axis)
- `reactions.jsonl` — one conversation per persona
- `report.json` — the graded objection map
- `threads.html` — every conversation, readable in a browser

## The report tells you

- what kind of problem the pitch actually has (proof, targeting, offer, copy)
- every objection raised, tagged by root cause and graded KILLER / DRAG / GRUMBLE
- what people said would change their minds
- where the room emptied, step by step, plus a realism check on open rates
- the objection map predicted up front, compared to what really showed up

## Notes

- **Never invent proof.** The report may ask you for a real checkable fact (a named client, a
  number, a before-and-after). Supplying a fake one poisons the whole run.
- The realism budget and the channel model (`aggregate.BASE_RATES`) bias outcomes toward the
  real channel; the report flags when a run ran hot or cold.
- Requires Python 3.9+ and `requests`.
