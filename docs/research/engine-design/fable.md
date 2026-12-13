# Deck engine: design decision and first slice

Tags: **[G]** grounding, **[R]** I ran it (`./exp/run.sh`), **[?]** my guess.

## 1. Build it at all?

**Library: yes**, one small one, `deckkit`. Nothing existing gives an id-addressed deck with operations that returns a client `.pptx` intact [?]. The pptx libraries cannot write layouts, theme colours or animations [G].

**Hosted app: yes, small and second**, for the owner's decks.

**For the employer: no app.** A consultancy will not move client decks into a personal web app [?]. There the product is the library plus PowerPoint, treated as a peer editor.

Alternatives rejected:

- **PowerPoint add-in.** Best fit for the employer: people stay in PowerPoint [?]. It cannot run headless for a skill, and its API reaches less than the file [?]. Later it could speak the same operations.
- **Google Slides API.** No animation or transition field, charts only from Sheets [G]. Client decks would go to Google.
- **Open source office editors.** Co-editing exists [?, licences not read]. No typed document for agents, no library-only path.
- **Current plugin.** Its HTML cannot be dragged and its pptx route needs Python [G]. Keep stage, presenter view and gates.

## 2. Source of truth

Typed JSON, as spec v0 has it: maps keyed by id, fractional `order`, text as runs, nothing derived, px with 1 px = 6350 EMU [G]. An imported `.pptx` stays beside it untouched, as the **origin**. Export patches the origin.

On disk a deck is a folder: `deck.json`, `assets/`, `origin.pptx`, and `.deck/` with the log and each export.

What the model does not understand:

- **Unknown parts** (custom XML, workbooks, fonts, comments, tags) stay in `origin.pptx`.
- **Unknown shapes** (SmartArt, OLE, media, other charts, groups at first) become a `foreign` block. It can be moved, resized, copied and deleted, not edited inside. Export writes its original XML with only the frame patched.
- **Unknown details of known shapes** (effects, 3D, custom geometry) stay in the shape's original XML. Export splices only the changed properties. The block is flagged `partial`: the picture is approximate.

A deck born in JSON has no origin; export starts from a bundled base.

What I ran [R], `exp/carry.mjs`: a zip reader and writer on `node:zlib` alone, on a pptxgenjs file with text, table, chart and notes. A no-op export kept all 50 parts identical. One text change and one move changed one part, and no byte outside that shape's span. **Nothing was opened in PowerPoint**, here or in the scan [G].

Also [R]: pptxgenjs wrote two shapes with id 3 on one slide. Shape ids are not unique, so a block's source pointer is part, shape id, occurrence and a hash.

Why not the `.pptx` itself (pptxkit plan)? It has no place for HTML blocks or locks, its shape ids repeat [R], and its order is list position, which breaks concurrent writes [G]. Why not HTML? No masters or placeholders, and today's editor cannot drag it [G].

## 3. Library boundary

One npm package with subpaths, plain JavaScript with JSDoc types. Node refuses to strip types under `node_modules` [R], so TypeScript source would break the git-URL install the pptxkit plan wants [G].

| Export | Holds | Runs in |
|---|---|---|
| `deckkit` | types, `apply`, `diff`, `outline`, `check`, `find`, `copySlide` | Node, browser (`find`: Node) |
| `deckkit/pptx` | `importPptx`, `exportPptx`, `pull` | Node, browser; Chromium to export HTML and SVG blocks |
| `deckkit/html` | slide to HTML string, player with presenter view, `exportHtml`, `importHtml` | Node, browser |
| `deckkit/shot` | PNG, PDF, measured checks | Chromium only |
| `deckkit/serve` | local process: orders transactions, stdio MCP, serves the editor | Node |
| `deckkit-editor` (second package) | the canvas, a built browser bundle | browser |

The hosted app sits around these: users, deck library, search, sharing, remote MCP with OAuth. All JavaScript: a Python server would need a second `apply`.

```ts
type Id = string;                        // client-made, never reused
type Deck = { schema: 1; id: Id; version: number; title: string;
  size: { w: number; h: number }; theme: Theme;
  masters: Record<Id, Master>; layouts: Record<Id, Layout>;
  slides: Record<Id, Slide>; origin?: { file: string; sha256: string } };
type Slide = { order: string; layout: Id; notes?: Para[]; hidden?: boolean;
  transition?: Transition; blocks: Record<Id, Block>; builds: Record<Id, Build> };
type Block = { order: string; x: number; y: number; w: number; h: number;
  slot?: { type: PhType; idx: number }; locked?: boolean; partial?: boolean;
  src?: Src } & (
  | { type: 'text' | 'shape'; props: { geom?: string; fill?: Paint; paras: Para[] } }
  | { type: 'image'; props: { asset: string } }
  | { type: 'table'; props: { cols: number[]; rows: Para[][][] } }
  | { type: 'chart'; props: { kind: 'bar' | 'line' | 'pie'; table: Cell[][] } }
  | { type: 'html' | 'svg'; props: { code: string } }
  | { type: 'foreign'; props: { what: string } });

type Src = { part: string; shape: number; nth: number; sha: string };
type Op = { t: 'set'; id: Id; path: string; value: Json }
        | { t: 'add'; parent: Id; id: Id; node: Slide | Block | Build }
        | { t: 'del'; id: Id };
type Tx = { id: Id; actor: string; base: number; ops: Op[]; onStale: 'refuse' | 'skip' };
type Result = { deck: Deck; inverse: Op[]; warnings: Warning[];
  refused: { op: Op; why: 'stale' | 'locked' | 'leased' | 'invalid' }[] };

apply(deck: Deck, tx: Tx, since?: Tx[]): Result
diff(base: Deck, next: Deck): Op[]
copySlide(from: Deck, slide: Id, into: Deck, look: 'target' | 'source'): Tx
importPptx(file: Uint8Array): { deck: Deck; stats: Stats }
type Export = { file: Uint8Array; version: number; shapes: Record<Id, Src>; dropped: string[] };
exportPptx(deck: Deck, origin?: Uint8Array): Export
pull(exported: Export, edited: Uint8Array): Tx   // base = exported.version
```

**A skill with only the library**, through the `deck` command:

- Make: `deck new`, `deck import client.pptx`.
- Change: `deck apply tx.json`, or edit `deck.json`, then `deck sync`.
- Check: `deck check`. In Node: schema, sample text, type floors, boxes off the slide. With Chromium: measured overflow and overlap, gates H1 and H2 [G].
- See: `deck shot`. Headless Chrome wrote a 1920 by 1080 PNG here [R]. This box has no LibreOffice [R], so the pptxkit plan's render route would show a skill nothing.
- Hand over: `deck export` to pptx, HTML or PDF.

**A person with no app running** has three ways:

1. Edit the exported `.pptx` in PowerPoint. `deck pull edited.pptx` turns the edits into one transaction. Export keeps a copy and a map from each shape to its block id; pull diffs against that copy. It rests on PowerPoint keeping shape ids on save [?].
2. `deck serve` opens the editor on localhost, as today's `server.py` does for HTML decks [G].
3. Edit `deck.json`.

With nothing running, only PowerPoint can drag a box.

## 4. Many writers

One rule everywhere: a transaction names the version it read. An operation is `stale` only if someone else changed **the same property of the same node** since.

- **Native edits.** `deck sync` reads `version` from `deck.json`, rebuilds that state from the log, diffs the file against it and rebases the result onto head. This closes Blattomat's `replace_doc` gap [G] and lifts the spec's "MCP is the only write path". Ran [R], `exp/ops.mjs`: an agent edited the file while a person dragged and retitled. 7 of 8 agent operations landed, the title clash was refused, the drag survived.
- **Add and delete are operations of their own.** My first run failed without them: undoing an add left an empty block [R].
- **Locks.** A write to a `locked` block is refused unless its transaction unlocks it first [G].
- **Text.** A block's `paras` is one property. While a person's caret is in it, a lease beside the document refuses other writers. No CRDT [G].
- **Who waits.** MCP and API writers send `'refuse'`: all or nothing, clashes named. The editor, `sync` and `pull` send `'skip'`: the rest lands, clashes are reported.
- **Undo.** `apply` returns the inverse. Each actor has a stack; undo is a new transaction. An agent's transaction is one step any editor may undo. The log is `.deck/log.jsonl` on disk, a table in the app.
- **Several of each.** The app orders transactions per deck and pushes them over a websocket; `deck serve` is the same code over a folder. Presence and comments live beside the deck [G].

## 5. Formats

| | Route | Keeps | Lost |
|---|---|---|---|
| **pptx in** | `deckkit/pptx`, Node or browser | Everything, in the origin. Typed: text, preset shapes, pictures, tables, notes, theme, masters, layouts, placeholders | Nothing from the file. From the picture: effects, 3D, autofit, missing fonts |
| **pptx out, with origin** | splice into the origin | Untouched parts and shapes byte for byte; changed shapes keep unknown details | HTML block becomes a PNG, SVG a picture; a build aimed inside an SVG. Each drop is listed [G] |
| **pptx out, no origin** | bundled base | Native text, shapes, tables, layouts, notes | As above, plus fonts and, at first, native charts |
| **Google Slides in and out** | through pptx, converted by Google Drive: by hand, or by Drive API in the app | What Google's converter keeps; untested [G] | Delays, motion paths, Morph, embedded fonts [G]; foreign blocks [?]. Coming back is a best-effort pull [?] |
| **HTML out** | `exportHtml`, one file | All typed and raw blocks, builds, notes. `deck.json` is embedded | Foreign blocks show as labelled boxes. The origin is not inside |
| **HTML in** | `importHtml` | Our own export: exact. Plugin decks and other HTML: each slide wrapped as one HTML block with notes, same look [G] | A wrapped slide cannot be dragged and exports to pptx as a picture. No converter [G] |

## 6. Native features

The real decks use no builds, no native charts and one placeholder [G]. So the model holds them from day one; the work waits.

| Feature | In the model | Works at first | Waits |
|---|---|---|---|
| Theme, masters, layouts | yes, with type and idx [G] | carried; pick a layout, reset | editing masters in the editor |
| Tables | yes | plain cells | merged cells (foreign until then) |
| Transitions | fade, push, wipe, zoom [G] | player; carried in pptx | writing new ones to pptx; Morph |
| Builds | in, out, emphasis; click, with, after [G] | player; carried in pptx | writing to pptx until each preset id is checked in PowerPoint [G]; motion paths |
| Notes, presenter view | notes yes | all routes; the plugin's presenter view [G] | |
| Charts | bar, line, pie as a table | imported charts are foreign: move only | native chart writing with a workbook |
| SmartArt, media, comments, fonts | no | carried | |

## 7. Library, search, reuse, sharing

- **Library** (app only): SQLite, a row per deck and per slide.
- **Search**: FTS5 over title, text, notes. A hit is a slide. Vectors later [?]. Without the app, `find(dir, query)` scans deck folders.
- **Reuse**: `copySlide`. With `'target'` the slide takes the target's layout, matched by placeholder kind then name. Theme colours follow; fixed colours stay. With `'source'` its layout and master come along. The copy records its source.
- **Sharing**: owner, editor, commenter, viewer, per deck. Signed view links. Invite-only accounts [G]. An agent is an OAuth grant with a role.

## 8. What happens to what exists

| Item | Verdict |
|---|---|
| decks spec v0 | **Change.** Keep model, locks, versions, comments beside the deck, privacy. Drop FastAPI, python-pptx, "MCP only", "no pptx import", app first. |
| pptxkit repo | **Keep as the home**, renamed `deckkit`: MIT, CI and publish exist [G]. |
| pptxkit plan decisions | "No Python, plain JavaScript" kept. "PowerPoint only" and "editor deleted" dropped: the owner now asks for HTML, Slides and an app. "The .pptx is the working document" becomes "the .pptx is carried". |
| P2 open and save | **Keep.** It is the first slice. |
| P3 slides | **Change**: as operations. |
| P4, P5, P6 theme, layouts, content, charts | **Keep**, as the no-origin export. Charts last. |
| P7 read, check, render | **Change**: render through Chromium, office as a second opinion. |
| P8 own renderer | **Change**: becomes `deckkit/html`, moved up to second. |
| Plugin | **Keep** stage, presenter, gates, presets. `pptx_tool.py` already splices text to keep bytes [G]. |
| Blattomat editor | **Change.** Port snap, guides, the moveable wrapper and the ProseMirror field. Its hooks are bound to the sheet session and whole-document undo [G, `useDocChange.tsx`], so less ports than assumed. Licence first (issue #889) [G]. Python backend: **drop** the code, keep the designs. |

## 9. First slice

**Build:** the core and `deckkit/pptx`, with `deck import`, `apply`, `sync`, `export`, `pull`, `stats`. No renderer, no editor.

**Tests:**

1. No-op: three made-up files, one saved by PowerPoint (owner's machine) with SmartArt, a chart and a build. Import, export: every part identical.
2. One transaction: retitle, move, reorder, duplicate, delete. No byte changes outside touched shapes.
3. **In PowerPoint, on the owner's machine:** the file from test 2 opens with no repair prompt. Change Layout and Reset work. SmartArt and chart stay editable. Then edit one box, add a slide, save. `deck pull` reports exactly those and merges them with an agent's transaction.
4. `deck stats` on the owner's real pptx decks, run locally: share of typed, partial and foreign shapes.

**Stop if:**

- test 3 shows a repair prompt that a week of work does not remove, or
- after a PowerPoint save, `pull` cannot match 95% of untouched shapes. Then fall back to the pptxkit plan as written.
- If over 30% of shapes on employer-style decks are foreign, build no editor for them.

## Three biggest risks

1. **PowerPoint was never in the loop.** Repair prompts and renumbered ids on save are untested; test 3 exists for this.
2. **Two pictures.** Our HTML render is not PowerPoint's, so an agent can pass its checks on the wrong picture. `shot --via office` and the `partial` flag only soften it.
3. **Scope.** One owner, an editor on unmaintained `moveable`, no licence on Blattomat, the employer's IP question open [G].

## Strongest argument against this design

The pptxkit plan may simply be right. JSON beside carried XML is two truths, and each feature is built three times: model, renderer, splicer. The direction changed three times in eight weeks, and the cheapest thing that survives all three is a pptx library with PowerPoint as the only editor. My answer is the order of work: the first slice is that library, and the rest waits on its test.
