# uitxt — LLM-Optimized UI Text Representation Tool

**Date:** 2026-03-12
**Status:** Draft

## Problem

LLMs cannot reliably reason about UI visuals from screenshots. Image comparison is approximate — LLMs can say "this looks off" but cannot tell you "this element is 3px too far left." Current browser automation tools (Playwright MCP, Browser Use, Stagehand) are slow because they ship pixels back and forth or provide accessibility trees that lack visual properties.

There is no tool that gives an LLM a fast, precise, structured text representation of a rendered UI — including layout positions, colors, typography, and spacing — that it can reason about deterministically.

## Solution

`uitxt` is a CLI tool that gives LLMs fast, precise text representations of web UIs. It runs an interactive browser session in the background, lets the LLM issue navigation and interaction commands, and returns structured text snapshots at varying levels of detail — from a flat list of interactive elements (for navigation) to a full tree with computed visual properties (for pixel-perfect inspection).

It also converts Figma designs and raw screenshots into the same text format, enabling precise cross-source comparison.

## Core Use Case

LLM-powered UI inspection: give an LLM a precise text representation of a page so it can reason about layout, styling, structure, and compare against design specs.

## Architecture

```
┌─────────────────────────────────────────────────────┐
│  LLM (Claude, GPT, etc.)                            │
│  Issues CLI commands, receives text responses        │
└──────────────────────┬──────────────────────────────┘
                       │ shell exec
┌──────────────────────▼──────────────────────────────┐
│  CLI  (uitxt)                                        │
│  Thin client — parses args, sends HTTP to daemon,    │
│  formats response to stdout                          │
└──────────────────────┬──────────────────────────────┘
                       │ HTTP (localhost:PORT)
┌──────────────────────▼──────────────────────────────┐
│  Daemon  (uitxt-daemon)                              │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────┐ │
│  │ Session Mgr  │  │ Action Layer │  │  Snapshot   │ │
│  │ (contexts,   │  │ (Playwright) │  │  Engine     │ │
│  │  tabs, refs) │  │              │  │  (raw CDP)  │ │
│  └─────────────┘  └──────────────┘  └────────────┘ │
└──────────────────────┬──────────────────────────────┘
                       │ CDP + Playwright
┌──────────────────────▼──────────────────────────────┐
│  Chrome (launched by Playwright)                     │
└─────────────────────────────────────────────────────┘
```

### Hybrid approach: Playwright for actions, raw CDP for snapshots

- **Action Layer (Playwright):** Handles all browser interactions — click, type, hover, navigate, tab management. These are solved problems; Playwright handles edge cases like iframes, shadow DOM, and timing.
- **Snapshot Engine (CDP via Playwright's CDPSession):** Uses `page.context().newCDPSession(page)` to get a CDP session from Playwright itself — avoids dual-connection conflicts that arise from opening a separate `chrome-remote-interface` connection. Calls `DOMSnapshot.captureSnapshot` for layout positions + computed styles and `Accessibility.getFullAXTree` for semantic roles. This is the performance-critical path and the core differentiator.
- **Daemon (Fastify):** HTTP server on localhost managing browser sessions, tab state, and element reference maps. CLI commands are thin HTTP calls.

### Why this split

Playwright saves weeks of work on interaction reliability but adds overhead for data extraction. The snapshot engine — where speed matters most — uses raw CDP calls for maximum performance and control over what data flows. Using Playwright's own `CDPSession` API (rather than a separate CDP library) avoids session conflicts while still giving direct protocol access.

### Iframe and shadow DOM handling

`DOMSnapshot.captureSnapshot` captures the main document and same-origin iframes automatically (each iframe appears as a separate document in the response). Cross-origin iframes are captured as opaque placeholder nodes with their URL. Shadow DOM is captured via `includeShadowRoots: true` in the CDP call. The merge step flattens iframe documents into the parent tree with their positions offset by the iframe's bounding box.

## Session Lifecycle

### Daemon discovery

The daemon writes its PID and port to `~/.uitxt/daemon.json` on startup:

```json
{ "pid": 12345, "port": 7600, "startedAt": "2026-03-12T10:00:00Z" }
```

The CLI reads this file to find the daemon. If the file exists but the process is dead, the CLI cleans up and reports "no daemon running."

### Startup

`uitxt start` launches the daemon as a detached background process, waits for the daemon to write `daemon.json` (max 5s), then returns. If a daemon is already running, it reports the existing session instead of starting a new one. The optional `[url]` argument navigates the first tab after launch.

### Shutdown

`uitxt stop` sends a shutdown request to the daemon, which closes all browser contexts and exits. The daemon also auto-exits after 30 minutes of idle (no CLI commands received). The idle timeout is configurable.

### Concurrency

The daemon is **single-client** — it processes one command at a time via a request queue. If a second CLI call arrives while one is in progress, it waits. This avoids race conditions between actions and snapshots. Multi-client support is deferred.

### Authentication for target sites

The browser launched by Playwright is a fresh Chromium instance by default. For sites requiring authentication:

- `uitxt start --user-data-dir=<path>` — reuse an existing Chrome profile with saved cookies/sessions
- `uitxt start --storage-state=<path>` — load Playwright storage state (cookies + localStorage) from a JSON file saved via `uitxt save-auth <path>`

## Snapshot Engine

Three verbosity levels, all using the same CDP capture underneath but filtering and formatting differently.

### Viewport and scroll behavior

Snapshots capture **only the visible viewport** by default. Use `--full-page` to capture the entire scrollable document. For large pages, use `--limit=N` to cap output at N elements, or `--region=<ref>` to scope the snapshot to a subtree rooted at the referenced element.

### `--minimal` (navigation mode)

Only interactive and landmark elements. Flat list, no nesting. Minimal tokens.

```
[s1] link "Home" [s2] link "Products" [s3] link "About"
[s4] input "Search..." [s5] button "Search"
[s6] button "Sign In" [s7] link "Sign Up"
```

Inclusion rules: only elements that are clickable, typeable, or semantic landmarks (nav, main, headings). No divs, no spans, no layout wrappers.

### `--standard` (default)

Accessibility tree with hierarchy plus bounding boxes. Good balance of context and token efficiency.

```
navigation "Main Nav"
  link "Home" [s1] box:0,0,80x40
  link "Products" [s2] box:80,0,120x40
main
  heading "Welcome" [s3] level:1 box:20,100,760x48
  form "Search"
    input "Search..." [s4] box:20,160,600x36
    button "Search" [s5] box:620,160,80x36
  list "Product Grid"
    item "Widget A" [s6] box:20,220,240x300
    item "Widget B" [s7] box:280,220,240x300
```

### `--detailed` (pixel-perfect inspection)

Full tree with computed visual properties. Used for visual comparison and debugging.

```
navigation "Main Nav" box:0,0,800x40 bg:#FFFFFF border-b:1px/#E5E7EB
  link "Home" [s1] box:0,0,80x40 color:#1F2937 font:14px/500 padding:8px,16px
  link "Products" [s2] box:80,0,120x40 color:#1F2937 font:14px/500 padding:8px,16px
main box:0,40,800x760 bg:#F9FAFB padding:20px
  heading "Welcome" [s3] level:1 box:20,100,760x48 color:#111827 font:36px/700
  form "Search" box:20,160,680x36
    input "Search..." [s4] box:20,160,600x36 border:1px/#D1D5DB radius:6px bg:#FFF
    button "Search" [s5] box:620,160,80x36 bg:#2563EB color:#FFF radius:6px font:14px/500
```

### `inspect <ref>` (single element deep dive)

Everything about one element — all computed styles, full box model, accessibility properties.

```
link "Home" [s1]
  role: link
  name: "Home"
  href: /home
  box: 0,0,80x40
  margin: 0,0,0,0
  padding: 8px,16px,8px,16px
  border: none
  bg: #FFFFFF
  color: #1F2937
  font: Inter 14px/500 1.5
  states: focusable
  parent: navigation "Main Nav"
  children: text "Home"
```

### Computed style whitelist (fixed, ~25 properties)

`color`, `background-color`, `font-size`, `font-weight`, `font-family`, `line-height`, `padding`, `margin`, `border`, `border-radius`, `display`, `flex-direction`, `gap`, `align-items`, `justify-content`, `position`, `width`, `height`, `opacity`, `overflow`, `box-shadow`, `text-align`, `text-decoration`, `z-index`, `visibility`

This whitelist is fixed in the codebase, not user-configurable. It covers the properties that matter for visual comparison. Additional properties can be seen via `inspect <ref>` which returns all computed styles for a single element.

### Snapshot merge algorithm

The snapshot engine merges two data sources into one tree:

1. **Capture** both `DOMSnapshot.captureSnapshot` (layout + styles) and `Accessibility.getFullAXTree` (roles + names) via CDP
2. **Build DOM tree** from DOMSnapshot's flattened arrays — reconstruct parent/child relationships, attach bounding boxes and computed styles to each node
3. **Match AX nodes to DOM nodes** using the `backendDOMNodeId` field present in both AX tree nodes and DOM snapshot nodes — this is the canonical join key
4. **Merge** by walking the AX tree as the primary structure (since it represents the semantic hierarchy) and attaching layout/style data from the matched DOM nodes
5. **Prune** invisible nodes (zero-size bounding box, `visibility: hidden`, `display: none`) unless `--show-hidden` is passed
6. **Assign refs** according to priority rules

When a DOM node has no AX tree match (purely decorative), it appears in `--detailed` mode only with its DOM tag as the role. When an AX node has no DOM match (virtual/generated), it appears with role and name but no visual properties.

## Element Reference System

Every snapshot assigns short refs (`s1`, `s2`, `s3`...) to elements. Refs map to Playwright locators internally in the daemon's ref map.

**Lifecycle:** Refs are stable within a snapshot. A new snapshot invalidates old refs and assigns new ones.

**Assignment priority** (lower number = assigned first):
1. Interactive elements (buttons, links, inputs, selects)
2. Headings and landmarks
3. Text content blocks
4. All other visible elements (only in `--detailed`)

In `--minimal` mode, refs cover only actionable elements — no wasted refs on decorative nodes.

```bash
$ uitxt snap --minimal
[s1] link "Home" [s2] link "Products" [s3] button "Sign In"

$ uitxt click s3
# clicked "Sign In" — page navigates

$ uitxt snap --minimal
# new snapshot, new refs
[s1] input "Email" [s2] input "Password" [s3] button "Log In" [s4] link "Forgot?"
```

## CLI Command API

Tool name: **`uitxt`**

### Session management

```bash
uitxt start [url]              # start daemon + browser, optionally navigate
uitxt stop                     # kill daemon + browser
uitxt status                   # is daemon running? which sessions/tabs?
uitxt save-auth <path>         # export cookies + localStorage to Playwright storage-state JSON
```

### Navigation

```bash
uitxt go <url>                 # navigate to URL
uitxt back                     # browser back
uitxt forward                  # browser forward
```

### Snapshots

```bash
uitxt snap                     # default (--standard)
uitxt snap --minimal           # flat interactive elements only
uitxt snap --detailed          # full tree + visual props
uitxt snap --full-page         # capture entire scrollable document (not just viewport)
uitxt snap --limit=N           # cap output at N elements
uitxt snap --region=<ref>      # scope to subtree rooted at ref
uitxt snap --show-hidden       # include invisible elements
uitxt inspect <ref>            # deep dive on single element (all computed styles)
```

### Actions

```bash
uitxt click <ref>              # click element
uitxt type <ref> "text"        # type into input
uitxt clear <ref>              # clear input value
uitxt select <ref> "option"    # select dropdown value
uitxt check <ref>              # check checkbox/radio
uitxt uncheck <ref>            # uncheck checkbox
uitxt hover <ref>              # hover element
uitxt press <key>              # keyboard: Enter, Escape, Tab, etc.
uitxt scroll [ref|up|down]     # scroll viewport (one viewport height) or element into view
uitxt wait <ref>               # wait for element to appear (default 5s timeout, --timeout=N to override)
uitxt resize <width>x<height>  # change viewport
```

### Tabs

```bash
uitxt tabs                     # list open tabs
uitxt tab <id>                 # switch to tab
uitxt tab new [url]            # open new tab
```

### Visual capture

```bash
uitxt screenshot [path]        # save screenshot to file
```

### Comparison sources

```bash
uitxt figma <file-url> [--node=<id>] [--detailed]   # Figma design to text format
uitxt encode <image-path> [--detailed] [--minimal]   # image to text format (CV pipeline)
```

### Short aliases

```bash
uitxt s            # snap (standard)
uitxt s -m         # snap --minimal
uitxt s -d         # snap --detailed
uitxt c <ref>      # click
uitxt ty <ref>     # type (not `t` to avoid confusion with `tab`)
uitxt i <ref>      # inspect
uitxt w <ref>      # wait
uitxt sc [path]    # screenshot
```

All commands output to stdout. Errors go to stderr.

### Error handling

All errors are written to stderr in a consistent format:

```
ERROR [<code>]: <message>
```

Exit codes:
| Code | Meaning |
|------|---------|
| 0 | Success |
| 1 | General error (invalid args, unknown command) |
| 2 | Daemon not running (run `uitxt start` first) |
| 3 | Stale ref (element no longer exists — take a new snapshot) |
| 4 | Navigation failed (timeout, network error) |
| 5 | Element not found (wait timeout, selector miss) |
| 6 | External dependency missing (Figma MCP not configured, models not downloaded) |

Examples:
```
ERROR [3]: Ref s4 is stale — snapshot has changed. Run `uitxt snap` to get fresh refs.
ERROR [2]: Daemon not running. Run `uitxt start` to launch a browser session.
ERROR [6]: Figma MCP not found. See https://github.com/anthropics/uitxt#figma-setup
```

## Figma Integration

`uitxt figma` calls the Figma MCP server under the hood and transforms its output into our text format.

```
┌──────────────┐         ┌──────────────┐         ┌────────────┐
│  uitxt figma │ ──MCP── │  Figma MCP   │ ──API── │  Figma API │
│  (transform) │         │  (fetches    │         │            │
│              │ ◄─JSON─ │   node tree) │ ◄─JSON─ │            │
└──────────────┘         └──────────────┘         └────────────┘
```

**What we build:** Only the transformation layer — Figma MCP response to our text format. Map MCP node types to our roles, extract positions/colors/fonts/spacing, normalize coordinates to frame origin.

**What we don't build:** No Figma API client, no authentication handling, no node traversal logic.

**Prerequisite:** User has Figma MCP configured and running (spawned via MCP stdio protocol). `uitxt` discovers the MCP server by reading the user's MCP config (e.g., `~/.config/claude/claude_desktop_config.json` or equivalent). If not found, returns exit code 6 with setup instructions.

**Input formats — flexible URL parsing:**

```bash
# Full Figma URL (paste from browser)
uitxt figma "https://www.figma.com/design/AbC123/MyFile?node-id=42-1337"

# Explicit file + node
uitxt figma --file=AbC123 --node=42:1337

# Whole frame/page
uitxt figma "https://www.figma.com/design/AbC123/MyFile"
```

**Coordinate normalization:** Figma uses absolute canvas coordinates. We rebase to the selected frame's origin so coordinates start at 0,0 — same as page snapshots. This makes the two outputs directly comparable.

**Example output (with refs for element addressing):**

```
frame "Login Card" [f1] box:0,0,400x500 bg:#FFFFFF radius:12px shadow:0,4,12/#0000001A
  text "Welcome back" [f2] box:32,32,336x36 color:#111827 font:24px/700 family:Inter
  container [f3] box:32,92,336x160 direction:column gap:16px
    container "Email field" [f4] box:0,0,336x68 direction:column gap:4px
      text "Email" [f5] box:0,0,336x20 color:#374151 font:14px/500
      rect [f6] box:0,24,336x44 border:1px/#D1D5DB radius:8px bg:#FFFFFF
    container "Password field" [f7] box:0,84,336x68 direction:column gap:4px
      text "Password" [f8] box:0,0,336x20 color:#374151 font:14px/500
      rect [f9] box:0,24,336x44 border:1px/#D1D5DB radius:8px bg:#FFFFFF
  button "Sign In" [f10] box:32,276,336x44 bg:#2563EB radius:8px
    text "Sign In" [f11] box:0,0,336x20 color:#FFFFFF font:16px/600 align:center
```

Figma refs use `f` prefix (vs `s` for snapshot, `e` for encode) so the LLM can identify the source when comparing across formats. Figma and encode refs are **read-only** — they cannot be used with action commands (`click`, `type`, etc.). Attempting `uitxt click f1` returns exit code 3 with: `ERROR [3]: Ref f1 is not actionable — only snapshot refs (s*) can be used with actions.`

## CV Pipeline for Image Encoding

Turn any screenshot into our text format using OmniParser. Fully local, no cloud dependencies.

```bash
uitxt encode screenshot.png                    # standard output
uitxt encode screenshot.png --detailed         # with estimated visual props
uitxt encode screenshot.png --minimal          # interactive elements only
```

### Pipeline

```
┌──────────┐     ┌─────────────────┐     ┌───────────┐     ┌──────────┐
│  Image   │ ──► │  OmniParser     │ ──► │  OCR +    │ ──► │  Format  │
│          │     │  (YOLOv8 +      │     │  Color    │     │  (txt)   │
│          │     │   Florence-2)   │     │  Sampling │     │          │
└──────────┘     └─────────────────┘     └───────────┘     └──────────┘
```

**Step 1 — Element detection (YOLOv8):** Detects UI element bounding boxes and classifies types (button, input, text, image, icon, nav, heading).

**Step 2 — Element description (Florence-2):** For each detected element, Florence-2 provides a richer description — confirming type, identifying icons, and generating captions for complex elements.

**Step 3 — Property extraction per detected element:**
- Text: OCR via tesseract.js (Florence-2 provides captions but tesseract.js is more accurate for exact text extraction — they serve different purposes)
- Colors: sample dominant color within each bounding box (background), text color via contrast analysis
- Font size: estimate from text bounding box height + character count
- Spacing/gaps: compute from distances between adjacent element boxes
- Border radius: edge detection on element corners (heuristic — highly approximate, marked with `~`)

**Step 4 — Format to our text representation:**

```
container [e1] box:0,0,400x500 bg:#FFFFFF
  text "Welcome back" [e2] box:32,32,336x36 color:#111827 font:~24px
  input "Email" [e3] box:32,100,336x44 border:~1px/#D1D5DB radius:~8px
  input "Password" [e4] box:32,168,336x44 border:~1px/#D1D5DB radius:~8px
  button "Sign In" [e5] box:32,236,336x44 bg:#2563EB color:#FFFFFF font:~16px
```

The `~` prefix on estimated values signals to the LLM that these are approximate, not pixel-exact. Important for tolerance when comparing against DOM or Figma captures.

### Model management

```bash
uitxt models download       # pre-download models
uitxt models path           # show cache location
uitxt models clean          # remove cached models
```

Models (~500MB) download on first use and cache at `~/.uitxt/models/`.

### Performance

Estimates based on OmniParser benchmarks — to be validated with real benchmarks before committing to SLA:

- GPU available: ~1-2s per image (YOLOv8 + Florence-2 + OCR + color sampling)
- CPU only: ~5-15s per image (Florence-2 is ~0.7B params, CPU inference is slow)

If CPU performance is unacceptable, Florence-2 can be replaced with a lighter captioning model or skipped entirely (use YOLOv8 for detection + tesseract.js for OCR only, losing element-type classification accuracy).

## Project Structure

```
uitxt/
├── package.json
├── tsconfig.json
├── bin/
│   └── uitxt.ts                    # CLI entry point
├── src/
│   ├── cli/
│   │   ├── commands/               # one file per command group
│   │   │   ├── session.ts          # start, stop, status
│   │   │   ├── navigate.ts         # go, back, forward
│   │   │   ├── snap.ts             # snap, inspect
│   │   │   ├── actions.ts          # click, type, clear, select, check, hover, press, scroll, wait
│   │   │   ├── tabs.ts             # tabs, tab, tab new
│   │   │   ├── viewport.ts         # resize, screenshot
│   │   │   ├── figma.ts            # figma command
│   │   │   └── encode.ts           # encode command
│   │   └── client.ts               # HTTP client to daemon
│   ├── daemon/
│   │   ├── server.ts               # HTTP server (Fastify)
│   │   ├── session-manager.ts      # browser contexts, tab tracking
│   │   ├── ref-map.ts              # s1 to locator mapping
│   │   └── routes/                 # route handlers mirror CLI commands
│   ├── snapshot/
│   │   ├── capture.ts              # raw CDP DOMSnapshot + AXTree calls
│   │   ├── merge.ts                # merge DOM snapshot + accessibility tree
│   │   ├── format-minimal.ts       # flat interactive list
│   │   ├── format-standard.ts      # indented tree + boxes
│   │   ├── format-detailed.ts      # full tree + visual props
│   │   └── format-inspect.ts       # single element deep dive
│   ├── figma/
│   │   ├── mcp-client.ts           # talks to Figma MCP
│   │   └── transform.ts            # Figma nodes to our text format
│   ├── encode/
│   │   ├── pipeline.ts             # orchestrates detection, extraction, format
│   │   ├── omniparser.ts           # OmniParser model wrapper
│   │   ├── ocr.ts                  # text extraction from detected regions
│   │   ├── color-sampler.ts        # dominant color per bounding box
│   │   └── models.ts               # model download/cache management
│   └── shared/
│       ├── types.ts                # UINode, Snapshot, Ref types
│       ├── format.ts               # shared formatting utilities
│       └── config.ts               # ~/.uitxt/config management
├── tests/
│   ├── snapshot/
│   ├── figma/
│   ├── encode/
│   └── e2e/
└── models/                         # .gitignored, local model cache fallback
```

## Tech Stack

| Package | Purpose |
|---------|---------|
| `playwright` | Browser launch + actions |
| `fastify` | Daemon HTTP server |
| `commander` | CLI argument parsing |
| ~~`chrome-remote-interface`~~ | ~~Direct CDP~~ — replaced by Playwright's built-in `CDPSession` API |
| `onnxruntime-node` | Run OmniParser YOLOv8 + Florence-2 locally |
| `sharp` | Image preprocessing for CV pipeline |
| `tesseract.js` | OCR (lightweight, no native deps) |

## Distribution

- `npm install -g uitxt`
- Ships as a single npm package
- OmniParser models download on first use (not bundled in npm)
- Playwright browser binary auto-downloads on first `uitxt start`

## Configuration

`~/.uitxt/config.json`:

```json
{
  "port": 7600,
  "defaultFormat": "standard",
  "idleTimeoutMinutes": 30,
  "modelsPath": "~/.uitxt/models"
}
```

## Output Format Specification

### Box notation

`box:x,y,widthxheight` — all values are integers in CSS pixels, relative to the viewport origin (0,0 = top-left of viewport). Example: `box:120,340,200x44` means an element at x=120, y=340, with width=200 and height=44.

For `--full-page` snapshots, coordinates are relative to the document origin (top-left of the full scrollable page).

### Indentation

2 spaces per nesting level. Indentation is significant — it encodes parent/child relationships.

### Property syntax

Properties are space-separated `key:value` pairs after the element role and name. Values never contain unescaped spaces. Multi-value properties use commas: `padding:8px,16px,8px,16px`. Color values use hex: `color:#1F2937`. Shorthand `font:size/weight` combines font-size and font-weight.

### Ref prefixes

- `s` — snapshot refs (live DOM elements)
- `f` — figma refs (design nodes)
- `e` — encode refs (CV-detected elements)

## Deferred Features

- `upload` — file input interaction
- `eval` — arbitrary JavaScript execution
- LLM vision API as alternative encode backend
- Structured semantic diffing layer ("button moved 5px right")
- MCP server wrapper (expose uitxt as an MCP tool)
