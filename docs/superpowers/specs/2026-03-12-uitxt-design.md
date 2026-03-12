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
- **Snapshot Engine (raw CDP):** Bypasses Playwright and talks directly to Chrome DevTools Protocol via `chrome-remote-interface`. Uses `DOMSnapshot.captureSnapshot` for layout positions + computed styles and `Accessibility.getFullAXTree` for semantic roles. This is the performance-critical path and the core differentiator.
- **Daemon (Fastify):** HTTP server on localhost managing browser sessions, tab state, and element reference maps. CLI commands are thin HTTP calls.

### Why this split

Playwright saves weeks of work on interaction reliability but adds overhead for data extraction. The snapshot engine — where speed matters most — goes straight to CDP for maximum performance and control over what data flows.

## Snapshot Engine

Three verbosity levels, all using the same CDP capture underneath but filtering and formatting differently.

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

### Computed style whitelist (~25 properties)

`color`, `background-color`, `font-size`, `font-weight`, `font-family`, `line-height`, `padding`, `margin`, `border`, `border-radius`, `display`, `flex-direction`, `gap`, `align-items`, `justify-content`, `position`, `width`, `height`, `opacity`, `overflow`, `box-shadow`, `text-align`, `text-decoration`, `z-index`, `visibility`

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
uitxt inspect <ref>            # deep dive on single element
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
uitxt scroll [ref|up|down]     # scroll viewport or element into view
uitxt wait <ref>               # wait for element to appear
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
uitxt s          # snap (standard)
uitxt s -m       # snap --minimal
uitxt s -d       # snap --detailed
uitxt c <ref>    # click
uitxt t <ref>    # type
uitxt i <ref>    # inspect
```

All commands output to stdout. Errors go to stderr.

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

**Prerequisite:** User has Figma MCP configured. `uitxt` checks for it on `figma` commands and gives a clear error if not found.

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

**Example output:**

```
frame "Login Card" box:0,0,400x500 bg:#FFFFFF radius:12px shadow:0,4,12/#0000001A
  text "Welcome back" box:32,32,336x36 color:#111827 font:24px/700 family:Inter
  container box:32,92,336x160 direction:column gap:16px
    container "Email field" box:0,0,336x68 direction:column gap:4px
      text "Email" box:0,0,336x20 color:#374151 font:14px/500
      rect box:0,24,336x44 border:1px/#D1D5DB radius:8px bg:#FFFFFF
    container "Password field" box:0,84,336x68 direction:column gap:4px
      text "Password" box:0,0,336x20 color:#374151 font:14px/500
      rect box:0,24,336x44 border:1px/#D1D5DB radius:8px bg:#FFFFFF
  button "Sign In" box:32,276,336x44 bg:#2563EB radius:8px
    text "Sign In" box:0,0,336x20 color:#FFFFFF font:16px/600 align:center
```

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

**Step 1 — Element detection:** OmniParser (YOLOv8 + Florence-2) detects UI elements, returns bounding boxes + element type classification (button, input, text, image, icon, nav, heading).

**Step 2 — Property extraction per detected element:**
- Colors: sample dominant color within each bounding box (background), text color via contrast analysis
- Text: OCR via tesseract.js to extract text content
- Font size: estimate from text bounding box height + character count
- Spacing/gaps: compute from distances between adjacent element boxes
- Border radius: edge detection on element corners (heuristic)

**Step 3 — Format to our text representation:**

```
container box:0,0,400x500 bg:#FFFFFF
  text "Welcome back" box:32,32,336x36 color:#111827 font:~24px
  input "Email" box:32,100,336x44 border:~1px/#D1D5DB radius:~8px
  input "Password" box:32,168,336x44 border:~1px/#D1D5DB radius:~8px
  button "Sign In" box:32,236,336x44 bg:#2563EB color:#FFFFFF font:~16px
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

- GPU available: ~0.6s per image
- CPU only: ~3s per image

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
| `chrome-remote-interface` | Direct CDP for snapshot engine |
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
  "computedStyles": [
    "color", "background-color", "font-size", "font-weight", "font-family",
    "line-height", "padding", "margin", "border", "border-radius", "display",
    "flex-direction", "gap", "align-items", "justify-content", "position",
    "width", "height", "opacity", "overflow", "box-shadow", "text-align",
    "text-decoration", "z-index", "visibility"
  ],
  "modelsPath": "~/.uitxt/models"
}
```

## Deferred Features

- `upload` — file input interaction
- `eval` — arbitrary JavaScript execution
- LLM vision API as alternative encode backend
- Structured semantic diffing layer ("button moved 5px right")
- MCP server wrapper (expose uitxt as an MCP tool)
