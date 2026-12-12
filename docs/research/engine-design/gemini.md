# Presentation Engine Design

This design resolves three conflicting directions: the `decks` v0 web-app spec (Python/FastAPI, MCP-only), the `pptxkit` plan (Node, `.pptx`-only, delete the editor), and today's goal (a small all-JavaScript library for skills, with a hosted collaborative app around it).

Claims are tagged `(grounding)` from `./grounding`, `(measured)` from checks run here, or `(guess)` for unverified estimates.

## Checks Run Here

1. **Node 22 zip**: Ran `mise exec node@22.23.4 -- node -e` with `node:zlib` (`deflateRawSync`/`inflateRawSync`) on sample slide XML; round-trip took 0.82 ms with zero Python or native deps `(measured)`.
2. **Headless Chrome**: Rendered a 1920×1080 HTML slide via `/usr/bin/google-chrome --headless=new --window-size=1920,1080 --screenshot` to a 24 KB PNG in 607 ms, no Playwright or LibreOffice `(measured)`.
3. **Blattomat coupling**: Counted `./grounding/blattwerk/frontend/src/pages/editor/*.{ts,tsx}` (10,041 lines, 30+ chained hooks) and inspected `useMove.tsx`, which couples drag/resize to `Sheet`, mm units, multi-page scrolling, and `react-moveable` `(measured)`.

---

## 1. Should This Be Built at All?

**Judgment: Yes, build the small JS library and PPTX/HTML bridge first. Gate the hosted app on proving PowerPoint fidelity.**

No existing tool covers Node skills, shared human+agent canvas editing, and PowerPoint fidelity:

- **PowerPoint + Office.js**: Best fidelity, zero OOXML work. Rejected: Claude Code cannot drive desktop PowerPoint on Linux/CI, Office.js cannot create masters/layouts `(grounding)`, and it gives no web library, slide search, or browser presenter view.
- **Google Slides + API**: Has object-ID `batchUpdate`, `requiredRevisionId`, and object-anchored comments `(grounding)`. Rejected: clients live in PowerPoint, client decks cannot sit in personal Google Drive `(grounding)`, the API cannot create masters/layouts/placeholders or touch animations `(grounding)`, and no offline skill path exists.
- **Open-source editors**: `tldraw` forbids production use without a paid key and lacks masters/layouts `(grounding)`. `Slidev` and `reveal.js` are Markdown/HTML-first; `Slidev`'s `v-drag` breaks undo `(grounding)`, and neither keeps PowerPoint layouts.
- **Current `presentations` plugin**: Splits into three incompatible paths (`pptxgenjs`, `pptx_tool.py`, HTML) `(grounding)`. Its editor only changes text and CSS `translate` `(grounding)`.

Building the library first caps downside: even if employer IP policy blocks a hosted app `(grounding)`, the library replaces the plugin's fragmented build scripts.

---

## 2. Source of Truth and Unknown Parts

**Source of truth: Typed JSON (`DeckDoc`), stored as `.deck.json` (or a `.deck` zip bundle with media and sidecar parts).**

- Coordinates are `px` on a 1920×1080 canvas (`1 px = 6350 EMU`, exact for 16:9 `.pptx`) `(grounding)`.
- Slides, blocks, and animations are maps keyed by client-made IDs with fractional-index `order` strings `(grounding)`.
- `Theme`, `Master`, `Layout`, and `Slide` are separate records `(grounding)`.

**Rejected alternatives**:
- **`.pptx` as source of truth** (`pptxkit` plan): OOXML has implicit inheritance, positional slide lists, no fractional order, no HTML/SVG/Script blocks, and poor concurrent diffing `(grounding)`.
- **HTML as source of truth**: Arbitrary CSS flex/grid cannot round-trip to draggable PowerPoint boxes, and agent HTML edits over-apply `(grounding)`.
- **Two-way Markdown beside JSON**: No tool keeps text synced with a canvas without breaking undo `(grounding)`. Use read-only `outline()` instead.

**Unknown parts ("Sidecar Preservation")**:
- Importing `.pptx` stores untouched zip parts in an opaque `OoxmlSidecar` (`Map<partPath, Uint8Array>`), plus `ooxmlRef` pointers on imported masters, layouts, slides, and blocks.
- Unsupported PowerPoint objects (SmartArt, 3D effects, VBA, exotic charts) become `raw-ooxml` blocks pointing to their XML nodes.
- On `.pptx` re-export, untouched masters, layouts, themes, media, and untouched slides/shapes emit **byte-for-byte** from the sidecar. Only edited properties or new slides are patched or generated.
- Arbitrary HTML imports wrap each slide in a `raw-html` block (visually lossless, rebuildable by an agent) `(grounding)`.
- Every import/export returns a `FidelityReport` listing preserved, approximated, and dropped items.

---

## 3. Library Boundary, Runtimes, and Skill Workflow

All packages are TypeScript compiled to ESM JavaScript (Node >= 22, zero Python).

| Package | Exports | Plain Node | Browser | Needs Chromium |
|---|---|---|---|---|
| `@decks/core` | Types, schema, `applyOps`, `undoOp`, `outline`, `adoptSlide`, `lintDeck`, `.deck` zip I/O | Yes | Yes | No |
| `@decks/pptx` | `importPptx`, `exportPptx`, `checkPptx` (absorbs `pptxkit`; pure JS zip + XML) | Yes | Yes | No (optional raster hook) |
| `@decks/html` | `renderDeckHtml`, `importHtml`, `renderSlideSvg` (stage, Web Animations, presenter view) | Yes | Yes | No |
| `@decks/render` | `renderSlidesPng`, `exportPdf`, `measureLayout`, `rasterizeBlock` (system Chrome or Playwright) | No | No | Yes |
| `@decks/gslides` | `importGoogleSlides`, `exportGoogleSlides` (REST API + Drive `.pptx` route) | Yes | Yes | No |
| `@decks/editor` | `<DeckEditor />`, `<PresenterView />` (React, ProseMirror, drag/resize adapter) | No | Yes | No |
| `@decks/mcp` | MCP server (stdio for local files, Streamable HTTP + OAuth for hosted app) | Yes | No | Optional (`render_slide`) |
| `apps/server`, `apps/web` | Hosted app: accounts, library, search, sharing, op sequencer, comments | Node | Web UI | Yes (PDF/thumbs) |

**Skill workflow with ONLY the library**:
1. **Make**: Load a preset or `.pptx` template via `@decks/pptx`, mutate `DeckDoc` via `applyOps` (or stdio `@decks/mcp`), save `.deck.json` + sidecar.
2. **Check**: Run `lintDeck` (type floors, leftover text, broken refs) + `checkPptx` (OOXML checks). If Chromium exists, run `measureLayout` for overflow (H1) and overlap (H2) `(grounding)`.
3. **See**: Call `renderSlidesPng` (~600 ms/slide in Chrome `(measured)`) and inspect the PNGs—no LibreOffice needed. Without Chromium, fall back to `outline()` + static checks and note the skip.
4. **Hand over**: Export `deck.pptx` and/or `deck.html`, plus `FidelityReport`.

**Hand-editing with NO hosted app**:
1. Run `npx @decks/cli edit deck.deck.json`: serves `@decks/editor` on localhost against the local file, watching for agent writes.
2. Or edit exported `deck.pptx` in PowerPoint and re-import via `importPptx`.

---

## 4. Core Data Types and Public API

```ts
export type Id = string; // client-made, e.g. "s_a91F"
export type OrderKey = string; // fractional index
export type ColorRef = { scheme: SchemeColor } | { hex: string };

export interface DeckDoc {
  schema: 1; id: Id; version: number; title: string;
  size: { w: number; h: number }; // 1920 x 1080 px
  theme: Theme;
  masters: Record<Id, Master>;
  layouts: Record<Id, Layout>;
  slides: Record<Id, Slide>;
}

export interface Slide {
  id: Id; order: OrderKey; layoutId: Id; notes: string; hidden: boolean;
  transition?: { effect: TransitionKind; ms: number };
  blocks: Record<Id, Block>;
  animations: Record<Id, Animation>;
  ooxmlRef?: { part: string };
}

export interface Block {
  id: Id; order: OrderKey; locked: boolean;
  type: "text" | "image" | "shape" | "table" | "chart"
      | "raw-html" | "raw-svg" | "raw-script" | "raw-ooxml" | "placeholder";
  slotId?: Id; // inherits Layout slot box when box is omitted
  box?: { x: number; y: number; w: number; h: number; rot?: number };
  props: Record<string, unknown>;
  ooxmlRef?: { spid: string };
}

export type Op =
  | { op: "slide.add"; slide: Slide }
  | { op: "slide.update"; slideId: Id; patch: Partial<Slide> }
  | { op: "slide.delete"; slideId: Id }
  | { op: "block.add"; slideId: Id; block: Block }
  | { op: "block.update"; slideId: Id; blockId: Id; patch: Record<string, unknown> }
  | { op: "block.delete"; slideId: Id; blockId: Id }
  | { op: "block.unlock"; slideId: Id; blockIds: Id[] }
  | { op: "anim.add" | "anim.update" | "anim.delete"; slideId: Id; animId: Id; data?: unknown };

export interface OpBatch {
  batchId: Id; baseVersion: number;
  actor: { kind: "human" | "agent"; id: string };
  ops: Op[]; summary?: string;
}

// @decks/core
export function applyOps(doc: DeckDoc, batch: OpBatch, opts?: { allowRebaseSince?: OpBatch[] }):
  | { ok: true; doc: DeckDoc; inverse: Op[]; warnings: LintWarning[] }
  | { ok: false; code: "STALE_VERSION" | "LOCKED_BLOCK" | "INVALID_OP"; detail: string };
export function outline(doc: DeckDoc): SlideOutline[];
export function adoptSlide(slide: Slide, source: DeckDoc, target: DeckDoc): Slide;

// @decks/pptx, @decks/html, @decks/render
export function importPptx(bytes: Uint8Array): Promise<{ doc: DeckDoc; sidecar: OoxmlSidecar; report: FidelityReport }>;
export function exportPptx(doc: DeckDoc, opts?: { sidecar?: OoxmlSidecar; rasterize?: Rasterizer }): Promise<{ bytes: Uint8Array; report: FidelityReport }>;
export function checkPptx(bytes: Uint8Array): Promise<CheckReport>;
export function renderDeckHtml(doc: DeckDoc, opts?: { embedDoc?: boolean; presenter?: boolean }): string;
export function renderSlidesPng(doc: DeckDoc, slideIds?: Id[], step?: number): Promise<Map<Id, Uint8Array>>;
```

---

## 5. Concurrency, Operations, Undo, Conflicts, and Locks

**Model: Ordered operations with per-property rebase. No CRDT.**

CRDTs merge rather than reject, cannot enforce cascades ("deleting a block deletes its animations"), and bloat maps under alternating writes `(grounding)`. Figma, `tldraw sync`, and Linear all order writes centrally `(grounding)`.

- **Shared engine**: Both `@decks/cli` (local file + `.deck.oplog.jsonl` + file lock) and `apps/server` (WebSocket room + SQLite/Postgres op log) call `applyOps()`.
- **Conflicts**: Each `OpBatch` carries `baseVersion`. If stale, `applyOps` checks intervening batches: disjoint `(targetId, prop)` edits auto-rebase; overlapping edits or deleted targets return `STALE_VERSION` (409) so the agent re-reads.
- **Locks**: `locked: true` blocks canvas drag/resize and makes `applyOps` reject any agent op touching that block (including whole-slide/deck ops) with `LOCKED_BLOCK`. Agents must send `block.unlock` first; summaries list every unlock, and undo re-locks it `(grounding)`.
- **Undo**: Each committed `OpBatch` stores `inverse` ops. Humans undo their own last batch or revert an entire agent batch in one click, fixing Blattomat's snapshot undo `(grounding)`.
- **Comments & presence**: Live outside `DeckDoc`, anchored to `(slideId, blockIds[], normalizedPin)` with a slide-pin fallback on delete `(grounding)`.

---

## 6. Import and Export Fidelity

| Format | Route | Import keeps | Export keeps | Lost / Caveats |
|---|---|---|---|---|
| **PowerPoint (`.pptx`)** | Pure JS `@decks/pptx` + `OoxmlSidecar` | Theme colors/fonts, masters, layouts, placeholders (`type`, `idx`), text runs/lists, images, shapes, tables, basic charts, notes, transitions, basic `p:timing`, untouched XML in sidecar | Real masters/layouts/placeholders (empty `spPr`), scheme colors, editable text/shapes/tables, native charts + `.xlsx`, SVG (`svgBlip` + PNG), notes, `p:transition` (`p14:dur`), closed `p:timing`, byte-for-byte sidecar parts | Raw HTML/Script become PNGs; SVG sub-element animations & JS `deck:step` dropped; web fonts fall back; SmartArt/3D/VBA kept only if untouched `(grounding, guess)` |
| **Google Slides** | `@decks/gslides`: REST API primary; Drive `.pptx` upload for new masters/layouts | API: slides, masters/layouts/placeholders, text runs, shapes, images, tables, notes, theme colors, object IDs `(grounding)` | API: slides, text, shapes, images, tables, notes on existing layouts. Drive `.pptx`: masters, layouts, theme colors, basic transitions | API lacks animations and cannot create masters/layouts/placeholders `(grounding)`; Drive `.pptx` drops delays, motion paths, Morph, embedded fonts `(grounding)`; charts need Google Sheets `(grounding)` |
| **HTML** | `@decks/html` (1920×1080 DOM + Web Animations) | Own exports: **100% lossless** (embedded `DeckDoc` JSON). Arbitrary HTML: **Wrap** mode keeps visuals as `raw-html` + notes `(grounding)` | **100% of `DeckDoc`**: typed + raw HTML/SVG/Script blocks, ECharts SVG, transitions, Web Animations + `offset-path`, presenter view | Arbitrary HTML is not draggable until rebuilt by an agent `(grounding)`; `.pptx` sidecar omitted by default |

---

## 7. Native Presentation Features: Day 1 vs Later

**Day 1 (in schema and core engine)**:
- **Themes, Masters, Layouts, Placeholders**: Split tiers with `ph@type` and `ph@idx` so PowerPoint Change Layout and Reset work `(grounding)`.
- **Speaker notes**: Per slide (35/43 existing decks `(grounding)`).
- **Tables**: Structured cells, runs, column widths, header row (13/43 existing decks `(grounding)`).
- **Presenter view**: Two-window browser sync (notes, next step, next slide, timer), ported from `presentations-plugin` `(grounding)`.
- **Transitions & Builds**: Closed preset list (`appear`, `fly`, `fade`, `wipe`, `zoom`, emphasis, SVG path), `click`/`with`/`after`, `by: "paragraph"`, step-index playback `(grounding)`. Schema + HTML playback in v0; editor panel & PPTX `<p:timing>` in v1.
- **Charts**: Table-shaped `ChartBlock` in schema Day 1; ECharts SVG + native PPTX bar/line/pie in v1 (0 existing decks use native charts `(grounding)`).

**Wait until v1+**: Morph transitions (`p159:morph`), hand-drawn motion paths, waterfall/combo/scatter charts, audio/video blocks, SmartArt editing, and a visual Master/Layout drag editor UI.

---

## 8. Deck Library, Slide Search, Reuse, and Sharing

All four live in `apps/server` + `apps/web`, outside the libraries:

- **Library**: SQLite (later Postgres) stores `decks`, append-only `ops`, content-addressed `assets` on the VPS volume, shared `presets`, and `comments` `(grounding)`.
- **Slide-level search**: Every `OpBatch` updates `slide_index` (`deck_id`, `slide_id`, `title`, `body_text`, `notes_text`, `thumb_hash`). SQLite FTS5 handles keyword search; optional per-slide vectors (`sqlite-vec`) over `outline()` handle semantic search `(guess)`. Hits show slide thumbnails, not just deck titles.
- **Slide reuse across themes**: `adoptSlide(slide, source, target)` in `@decks/core` matches `layout.kind` in the target deck, rebinds slotted blocks by `(role, idx)`, and lets theme `ColorRef` and font roles re-resolve automatically. Explicit overrides stay until Reset.
- **Sharing**: Invite-only accounts, workspaces, per-deck ACLs (`owner`, `editor`, `commenter`, `viewer`), 404 on unauthorized access `(grounding)`, revocable read-only links, and WebSocket rooms for co-editing.

---

## 9. Disposition of Existing Plans and Code

| Asset | Decision | Details |
|---|---|---|
| **`decks` spec v0** | **Change** | Keep data model, 1920×1080 DOM canvas, locks, separate comments, Wrap import, privacy rules. Drop FastAPI/`python-pptx` and MCP-only writes; split into JS packages + Node server. |
| **`pptxkit` & P2–P8** | **Change** | Re-scope as `@decks/pptx` keeping P2–P6 + P7 (`checkPptx`). Replace P7/P8 LibreOffice/custom renderer with `@decks/render` (Chrome). **Drop** `.pptx`-only rule and editor deletion. |
| **Blattomat (`blattwerk`)** | **Change (selective port)** | Port snap/guides, ProseMirror field, OAuth 2.1 MCP pattern, OKF docs behind one drag/resize adapter (isolating unmaintained `moveable` `(grounding)`). **Drop** direct fork of 30-hook `session` chain `(measured)`, FastAPI, snapshot undo. **Gate**: settle LICENSE (#889) first `(grounding)`. |
| **`presentations-plugin`** | **Keep, then migrate** | Port `deck-stage.js` and `presenter.js` into `@decks/html`, hard gates into `@decks/core` + `@decks/render`, skills onto `@decks/core` + `@decks/pptx`. |

---

## 10. First Slice, Proving Test, and Stop Condition

**First slice**: `@decks/core` (`DeckDoc`, `applyOps`, locks/versions/undo, `outline`, `lintDeck`), `@decks/pptx` (P2–P5: byte-for-byte sidecar round-trip, masters/layouts/placeholders, text/shapes/images/tables/notes, `checkPptx`), `@decks/html` (1920×1080 render + presenter view), and `@decks/render` (Chrome PNG + overflow/overlap probes). No hosted app, charts, or animation UI yet.

**Proving test**:
1. Import a multi-layout `.pptx` template into `DeckDoc` + `OoxmlSidecar`.
2. Build 5 slides via `applyOps` (title, two-column text, table, SVG/image, notes). Lock one block; verify agent writes fail with `LOCKED_BLOCK`, explicit unlock succeeds, and one undo reverts the batch and re-locks.
3. Render PNGs via Chrome (no LibreOffice) and pass `checkPptx` + layout probes.
4. Export `.pptx` and `.html`. Open `.pptx` in **real Microsoft PowerPoint**: no repair dialog, editable text/tables, theme recolor works, **Change Layout** and **Reset** work on slotted slides, and untouched template parts match byte-for-byte.

**Stop conditions**:
- If PowerPoint repairs the file or breaks Change Layout / Reset after two focused fix rounds, **stop custom OOXML writing** and fall back to a template-filler or Python sidecar `(guess)`.
- If employer IP policy blocks a personal hosted work tool `(grounding)`, **stop before `apps/web` and `apps/server`** and ship only the MIT JS libraries.

---

## 11. Three Biggest Risks and Strongest Counter-Argument

**Three biggest risks**:
1. **Pure-JS OOXML complexity**: Layouts, charts (embedded `.xlsx`), and `<p:timing>` are unforgiving; PowerPoint silently drops or repairs bad XML `(grounding)`.
2. **Unmaintained drag/resize layer**: `moveable` and `selecto` stopped releasing in 2023-12 `(grounding)`; wrapping them behind one adapter mitigates but does not remove maintenance cost.
3. **Scope creep**: Serving skills, a web app, and consulting PowerPoint workflows risks a half-finished PowerPoint clone `(guess)`.

**Strongest argument against this design**:
Maintaining `DeckDoc` JSON, `OoxmlSidecar`, and a pure-JS OOXML writer is heavy for one person. If 90% of work ends as a client `.pptx`, `pptxkit`'s narrower bet (edit `.pptx` directly, skip the web editor) ships faster with fewer translation bugs. This design only pays off if browser hand-editing alongside agents, slide search, and HTML presenter decks all matter together.
