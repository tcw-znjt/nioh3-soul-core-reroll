# PS5 X Auto-Detect for Veyra

Version **v0.1** (`0.1.0`).

DSH plugin that sends the mapped PS5 `×` through Veyra's own keyboard/mouse controller simulation, reads a target window, and detects user-defined candidate-list entries. It is built for the Nioh 3 “魂核变化” candidate list shown through Veyra.

## Repository layout

| Path | Purpose |
|---|---|
| `ps5-x-autopilot/` | Installable DSH plugin bundle: Host service, API, agent tool, Client panel, locales, runtime helper, tests. |
| `ps5-x-autopilot/lib/service.js` | Loop state machine, fixed normalized 5-row layout, per-row OCR parsing, loose/strict matching, safety stops. |
| `ps5-x-autopilot/client.js` | React panel for DSH (`PS5 自动检测` in the sidebar). |
| `ps5-x-autopilot/tests/service.test.mjs` | Unit, matching/fallback, and loop state-machine tests. |
| `helper/Ps5LoopHelper/` | C# helper source (Windows window capture, OCR, keyboard/mouse injection, template matching, notifications). |
| `ps5-x-autopilot/bin/win-x64-v2/` | Built runtime helper included with the bundle so the plugin can run. |

## Build and test

Requires Windows, .NET 9 SDK, and Node.js 24 for the test suite.

```powershell
# Rebuild the helper after changing helper/Ps5LoopHelper
dotnet publish .\helper\Ps5LoopHelper\Ps5LoopHelper.csproj -c Release -r win-x64 --self-contained false -o .\ps5-x-autopilot\bin\win-x64-v2

# Plugin syntax and logic tests
node --check .\ps5-x-autopilot\index.js
node --check .\ps5-x-autopilot\client.js
node --test .\ps5-x-autopilot\tests\service.test.mjs
```

The DSH profile loads the local bundle directory `ps5-x-autopilot/` (installed via Plugins). See [ps5-x-autopilot/README.md](ps5-x-autopilot/README.md) for user instructions, matching semantics, OCR layout limits, and the Veyra keyboard/mouse setup.

## Git versioning

- Default branch: `main`
- Release tag for this snapshot: `v0.1`
- Build outputs of the helper (`helper/Ps5LoopHelper/bin`, `obj`), research references (`reference/`), local test artifacts (`.scratch/`), and DSH inspection tools (`tools/`) are intentionally ignored.
