# uitxt

Give LLMs eyes. Sort of.

uitxt turns web UIs into structured text so language models can actually reason about layout, styling, and interactive elements without squinting at screenshots. It runs a background browser daemon, captures DOM + accessibility tree snapshots, merges them, and spits out text at whatever verbosity level you need.

## Why

Screenshots are tokens. Lots of them. And LLMs can't reliably diff two screenshots to tell you what changed. uitxt encodes the UI as text — deterministic, diffable, cheap. Three verbosity levels let the LLM pick the right fidelity for the task.

## Install

```bash
git clone https://github.com/grytsayev/ui-to-text.git
cd ui-to-text
npm install
npx playwright install chromium
npm link
```

That's it. `uitxt` is now in your PATH.

## Quick Start

```bash
uitxt start https://example.com   # launches daemon + headless browser
uitxt snap                         # standard snapshot — tree with refs and boxes
uitxt snap -m                      # minimal — flat list of interactive elements
uitxt snap -d                      # detailed — full tree with colors, fonts, spacing
uitxt click s3                     # click element by ref
uitxt type s5 "hello world"        # type into an input
uitxt snap                         # see what changed
uitxt stop                         # kill everything
```

## How It Works

```
CLI (uitxt) ──HTTP──> Daemon (Fastify, port 7600)
                         │
                         ├── Playwright (browser automation, actions)
                         └── CDP Session (DOMSnapshot + AXTree capture)
                                │
                                └── Merge ──> Ref Assignment ──> Format ──> stdout
```

The daemon keeps a Playwright browser alive in the background. The CLI sends thin HTTP requests. Snapshots use raw CDP calls for speed (`DOMSnapshot.captureSnapshot` + `Accessibility.getFullAXTree`), then merge the two trees using `backendDOMNodeId` as the join key. Actions use Playwright's high-level API for proper actionability checks.

Single-client request queue (mutex) ensures operations don't step on each other. Auto-shutdown after 30min idle.

## Snapshot Verbosity

### Minimal (`-m`)

Flat list of interactive elements. Cheapest on tokens. Good for "what can I click" questions.

```
[s1] link "Home"
[s2] link "About"
[s3] textbox "Search..."
[s4] button "Search"
```

### Standard (default)

Indented tree with roles, names, refs, and bounding boxes.

```
navigation "Main Nav" box:0,0,800x40
  link "Home" [s1] box:0,0,80x40
  link "About" [s2] box:80,0,80x40
main box:0,40,800x560
  heading "Welcome" [s3] box:0,40,800x60
  form box:0,100,400x40
    textbox "Search..." [s4] box:0,100,300x40
    button "Search" [s5] box:300,100,100x40
```

### Detailed (`-d`)

Full tree with visual properties — colors, fonts, spacing, borders.

```
navigation "Main Nav" box:0,0,800x40 bg:#FFF
  link "Home" [s1] box:0,0,80x40 color:#1F2937 font:14px/500
  button "Sign In" [s2] box:700,0,100x40 bg:#2563EB color:#FFF radius:6px font:14px/500
```

## Element Refs

Every element gets a short ref: `s1`, `s2`, etc. Refs are:
- **Stable within a snapshot** — same ref always means same element until you snap again
- **Priority ordered** — interactive elements get low numbers (s1, s2...), landmarks next, then everything else
- **Prefixed by source** — `s` for snapshots, `f` for Figma, `e` for encode (CV pipeline)

You can only use `s*` refs with action commands. `f*` and `e*` refs are read-only.

## Commands

### Session

| Command | What it does |
|---------|-------------|
| `uitxt start [url]` | Launch daemon + browser. Options: `--port`, `--user-data-dir`, `--storage-state` |
| `uitxt stop` | Kill daemon + browser |
| `uitxt status` | Show daemon status and open tabs |
| `uitxt save-auth <path>` | Export cookies/localStorage to Playwright storage state JSON |

### Navigation

| Command | What it does |
|---------|-------------|
| `uitxt go <url>` | Navigate to URL |
| `uitxt back` | Browser back |
| `uitxt forward` | Browser forward |

### Snapshots

| Command | What it does |
|---------|-------------|
| `uitxt snap` | Standard snapshot. Aliases: `s` |
| `uitxt snap -m` | Minimal (interactive elements only) |
| `uitxt snap -d` | Detailed (with visual properties) |
| `uitxt snap --full-page` | Capture entire scrollable document |
| `uitxt snap --limit 50` | Cap output at N elements |
| `uitxt snap --region s3` | Scope to subtree rooted at ref |
| `uitxt snap --show-hidden` | Include invisible elements |
| `uitxt inspect <ref>` | Deep dive on a single element. Alias: `i` |

### Actions

| Command | What it does |
|---------|-------------|
| `uitxt click <ref>` | Click element. Alias: `c` |
| `uitxt type <ref> <text>` | Type into input. Alias: `ty` |
| `uitxt clear <ref>` | Clear input value |
| `uitxt select <ref> <value>` | Select dropdown option |
| `uitxt check <ref>` | Check checkbox/radio |
| `uitxt uncheck <ref>` | Uncheck checkbox |
| `uitxt hover <ref>` | Hover over element |
| `uitxt press <key>` | Press keyboard key (Enter, Tab, Escape, etc.) |
| `uitxt scroll [target]` | Scroll. `down`/`up` or a ref to scroll into view |
| `uitxt wait <ref>` | Wait for element to appear. `--timeout 5000` |

### Tabs

| Command | What it does |
|---------|-------------|
| `uitxt tabs` | List open tabs |
| `uitxt tab <id>` | Switch to tab |
| `uitxt tab new [url]` | Open new tab |

### Viewport

| Command | What it does |
|---------|-------------|
| `uitxt resize 375x812` | Change viewport size |
| `uitxt screenshot [path]` | Save screenshot. Alias: `sc` |

### Figma

| Command | What it does |
|---------|-------------|
| `uitxt figma <url>` | Convert Figma design to text. Same format as `snap` |
| `uitxt figma --file <key> --node <id>` | Fetch by file key + node ID |

Options: `-m` (minimal), `-d` (detailed)

### CV Pipeline

| Command | What it does |
|---------|-------------|
| `uitxt encode <image>` | Convert screenshot image to text via OmniParser |
| `uitxt models download` | Download OmniParser ONNX models |
| `uitxt models path` | Show model cache location |
| `uitxt models clean` | Remove cached models |

## Config

Optional config file at `~/.uitxt/config.json`:

```json
{
  "port": 7600,
  "defaultFormat": "standard",
  "idleTimeoutMinutes": 30,
  "modelsPath": "~/.uitxt/models"
}
```

All fields optional. Defaults shown above.

## Auth

For sites that need login:

```bash
# Option 1: Reuse your existing Chrome profile
uitxt start --user-data-dir ~/Library/Application\ Support/Google/Chrome/Default

# Option 2: Log in manually, then save state for next time
uitxt start https://app.example.com
# ... log in manually in the browser ...
uitxt save-auth ./auth.json
# Next time:
uitxt start --storage-state ./auth.json https://app.example.com
```

## Architecture

```
src/
  cli/                    # Commander CLI + HTTP client
    commands/             # One file per command group
    client.ts             # HTTP client for daemon communication
    daemon-launcher.ts    # Spawns daemon as detached process
    program.ts            # Command registration + error handler
  daemon/                 # Fastify server + browser management
    server.ts             # All HTTP routes + request queue
    session-manager.ts    # Playwright browser/context/page wrapper
    ref-map.ts            # Ref assignment and resolution
  snapshot/               # Capture + merge + format pipeline
    capture.ts            # CDP DOMSnapshot + AXTree capture
    merge.ts              # Join AX + DOM trees via backendDOMNodeId
    pipeline.ts           # Orchestrates capture → merge → refs → format
    format-minimal.ts     # Flat interactive elements
    format-standard.ts    # Indented tree with boxes
    format-detailed.ts    # Tree with full visual props
    format-inspect.ts     # Single element deep dump
  figma/                  # Figma design integration
    url-parser.ts         # Parse Figma URLs
    transform.ts          # Figma nodes → UINode tree
    mcp-client.ts         # MCP protocol client (stub)
  encode/                 # CV pipeline for image → text
    pipeline.ts           # Detection → format orchestration
    omniparser.ts         # YOLOv8 + Florence-2 inference (stub)
    ocr.ts                # tesseract.js OCR (stub)
    color-sampler.ts      # Pixel color analysis
    models.ts             # ONNX model download/management
  shared/                 # Types, config, constants, errors
```

## Not Done Yet

Two features are stubbed out and will throw if you try to use them:

**1. Figma MCP Integration** (`src/figma/mcp-client.ts`)

The URL parser and node transformer work. What's missing is the actual MCP stdio protocol client that talks to the Figma MCP server to fetch design data. Right now `uitxt figma <url>` will throw "Figma MCP integration not yet implemented".

**2. CV Pipeline — OmniParser + OCR** (`src/encode/omniparser.ts`, `src/encode/ocr.ts`)

The encode command, color sampler, and model management are all wired up. What's missing is the actual ONNX runtime inference for YOLOv8 (element detection) and Florence-2 (captioning), plus tesseract.js for OCR. Right now `uitxt encode <image>` will throw "OmniParser models not found" or "inference not yet implemented".

Both are self-contained — the interfaces are defined, the plumbing exists, just need the actual implementation dropped in.

## Tests

```bash
npm test              # run all 95 tests
npm run test:watch    # watch mode
```

14 test files covering unit tests, integration tests, and E2E tests with a real headless browser.

## Tech Stack

TypeScript, Playwright, Fastify, Commander, Vitest. Runs via `tsx` — no build step needed.

## License

MIT
