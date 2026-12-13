Labels: design A is codex.md, B is fable.md, C is gemini.md, D is opus.md. The judge (gemini-4-neon-medium) did not know this.

# Verdict

## Scores (1–5)

### 1. Resolves contradictions
- **A (4/5):** "What changes first" keeps spec v0's canvas/test, drops FastAPI/python-pptx/MCP-only, and scopes P1–P8, compressing Blattomat's backend.
- **B (5/5):** Section 8 tabulates spec v0, `pptxkit` (`deckkit`), P2–P8, plugin, and Blattomat, separating personal app from employer use.
- **C (4/5):** Section 9 resolves all four sources, but compiled TypeScript drops `pptxkit`'s plain-JS git-URL install rule.
- **D (5/5):** Opening matrix and section 8 settle every contradiction across spec v0, `pptxkit` P2–P8, plugin, and Blattomat, noting doc-vs-code drift.

### 2. Source of truth and round trips
- **A (4/5):** Typed JSON (`box?: Box`), private originals, byte-for-byte untouched parts, and refusing patches breaking opaque dependencies ("Conversion contracts") are honest across all formats.
- **B (4/5):** JSON + `origin.pptx`, XML splicing, and duplicate-ID pointers (`Src`) excel at preservation, but mandatory `x, y, w, h` on `Block` breaks inherited-vs-overridden geometry.
- **C (4/5):** `DeckDoc` + `OoxmlSidecar` + `FidelityReport` is honest, though `ooxmlRef: { spid }` misses duplicate IDs and section 6 blurs v0/v1 PPTX export.
- **D (4/5):** JSON + `origin/<sha>.pptx` backed by a splicing probe (re-serialization altered 5/46 parts) is honest, though `Origin` ignores duplicate IDs.

### 3. Real library boundary
- **A (4/5):** Clean `@decks/*` + `pptxkit` split; offline HTML editor works serverless, though download-and-commit is clunky.
- **B (5/5):** Plain-JS/JSDoc subpath package (`deckkit`, `/pptx`, `/html`, `/shot`, `/serve`) keeps git-URL installs (tested Node 22), gives a `deck` CLI, and adds `deck pull`.
- **C (4/5):** Clear runtime matrix and 607 ms Chrome render, but seven compiled-TS packages plus two apps is heavy and breaks git-URL installs.
- **D (4/5):** Clean `pptxkit` subpaths, CI blocking Node built-ins, 0.4 s Chrome snapshots, and `pptxkit edit`, though unbundled browser ProseMirror needs an unmentioned import map.

### 4. Concurrent human and agent editing
- **A (4/5):** One `apply` covers file locks, SQLite, MCP, and `diff` edits with dependency checks, locks, and guarded undo, lacking a typing lease.
- **B (5/5):** One `apply` covers CLI, `deck serve`, MCP, and app; `deck sync` rebases file edits (`exp/ops.mjs`) with caret leases, `add`/`del` ops, locks, and agent undo.
- **C (3/5):** Shared `applyOps` covers locks, per-property rebase, and re-locking undo, omitting a typing lease and `diff`/rebase for native `.deck.json` edits.
- **D (5/5):** One `commit` behind `Host` (2,000 fuzz runs) unifies local server, file lock, and app with LWW, agent staleness, 30 s holds, `unlock`, and `apply` diffing.

### 5. Owner's scope without overbuilding
- **A (4/5):** Covers library, FTS search, sharing, cross-theme copy, co-editing, and native features while deferring the app, though deferring tables misses 13/43 real decks.
- **B (5/5):** Covers SQLite library, FTS5 + CLI `find`, `copySlide`, ACLs/OAuth, co-editing, and Day-1 schema (including tables) while deferring charts, builds XML, and app.
- **C (3/5):** Covers every feature, but front-loads four packages (HTML render, presenter view, Chrome probes, tables) into slice 1.
- **D (5/5):** Covers every feature and gates delivery strictly (1a → 1b → slice 2 → slice 3 → app after two real talks).

### 6. First slice and stop condition
- **A (4/5):** Tests PowerPoint Reset/Change Layout and concurrent edits with a stop rule, but uses a synthetic template and bundles HTML reopen.
- **B (5/5):** Builds only core + `deckkit/pptx`, tests real PowerPoint and `deck pull` on real decks, with quantified stop gates (repair >1 week, `<95%` pull, `>30%` foreign).
- **C (3/5):** Sensible stop rules, but slice 1 is bloated (core + PPTX P2–P5 + HTML/presenter + Chrome).
- **D (5/5):** Splits 1a (no editor/renderer, 3 real decks in PowerPoint) from 1b (editor vs. PowerPoint preference test), with crisp stop rules.

## Recommended Base: Design B (29/30; D: 28, A: 24, C: 21)

Design B empirically tested the hardest constraints—duplicate `pptxgenjs` shape IDs, Node 22 refusing TS in `node_modules`, XML splicing, and rebase/undo bugs—pairing a minimal plain-JS package with the sharpest slice 1 (`deck stats`, real PowerPoint, `deck pull`). Fix one flaw first: make `box?: Box` optional on slotted blocks to distinguish inherited geometry from overrides.

## Ideas Worth Taking
- **A:** Refuse OOXML patches breaking opaque dependencies (timing on deleted shapes) unless rebuilt; `box?: Box` inheritance.
- **C:** Hybrid Google Slides route (REST API for existing layouts, Drive `.pptx` for new masters) and `FidelityReport`.
- **D:** `Host` interface decoupling editor from storage, and slice 1b's editor-vs-PowerPoint test before the app.

## Wrong Factual Claims
- **C (§1):** Attributes "Office.js cannot create masters/layouts" to `(grounding)`; `report.md` says that of Google Slides API.
- **C (Checks):** Counts `10,041 lines` in `blattwerk/frontend/src/pages/editor/*.{ts,tsx}`; actual `wc -l` is **9,466**.
- **C (§1):** Says "Slidev's `v-drag` breaks undo" `(grounding)`; `report.md` §3 says *Slidev Studio* breaks undo on renumbering.
- **C (§1):** Lists three plugin paths (`pptxgenjs`, `pptx_tool.py`, HTML); `plan-issue-399.md` lists three *PowerPoint* paths (`pptx_tool.py`, hand XML, `pptxgenjs`), HTML separate.
- **B (§1):** Overstates "pptx libraries cannot write layouts"; `report.md` §2 notes `PptxGenJS` writes broken layouts via `defineSlideMaster`.
- **D (§3):** Cites unbundled Node ProseMirror for a browser editor; browsers cannot resolve bare ESM specifiers without an import map.
- **A:** Checked grounding claims held.

## Biggest Thing All Four Missed

None defines **how decks move between local skill folders and the hosted app**. All four share `apply`/`commit` across `.deck/` folders and the server yet leave them disconnected: no push/pull sync, no cross-boundary conflict resolution when a Claude Code deck enters the app, and no policy for stripping confidential `origin.pptx` files on upload or share.
