# Build the shared editing library first

**Decision.** Extend the presentations plugin with a small JavaScript document engine and an optional browser canvas. Keep its player. Make pptxkit the PowerPoint adapter. Spend the first slice on one question. Can a person move a title, an agent rewrite it, and a colleague still use Reset in PowerPoint? Defer the hosted app until that works.

**Evidence key.** G marks facts from the supplied brief and files under `grounding/`. Scan means `decks/docs/research/report.md`. Run marks local observations. Everything else is a proposal or a guess, including expected fidelity.

## Why build this much?

G (`decks/docs/idea.md`, `spec-v0.md`). The owner wants to sketch boxes before writing, fix an agent's work by hand and give talks from the result. The brief adds standalone skills and makes consultancy deployment optional. Optimize for that order.

* A PowerPoint add-in is my choice if colleagues must keep editing the original Office file throughout. It puts the best fidelity where it matters. It leaves the standalone skill needing another editor and a way to present HTML.
* Google Slides would buy collaboration immediately. It would put the working copy behind a service. G (scan §2). Its API cannot create masters, layouts or placeholders or change an existing slide's layout.
* Forking an open source office editor such as Impress would mean owning an integration with a second document engine to get a small JS API. G (scan §§1, 6 and Limitations). LibreOffice differs on inheritance and motion. The lighter tldraw option still needs slide semantics and a commercial production licence for this use.
* Keep HTML for playback. Arbitrary CSS makes “move this one box” ambiguous when siblings reflow. A PPTX package makes excellent preservation storage, but every browser gesture and Google import would need Office semantics. Choose typed JSON for edits. Accept a narrower editable vocabulary.

**Run.** I called the plugin's `editing-presentations/assets/deck_source.py:splice` with `python3 -B` on two paragraphs, AAA then BBB. I swapped them and repeated the same text edit at offset 21. It changed BBB instead of AAA. G (`server.py`, edit handler). The server checks the whole source revision first, so it would refuse this stale edit. Stable IDs let the edit follow AAA even after a reorder.

## One portable document

A local deck directory contains `state.json` (current Deck and commit journal), assets by hash and optional private import originals plus a map from IDs to source objects. Bundle these for transfer. Pin theme, master and layout definitions inside each deck. Only the current Deck defines editable state. Export it as `deck.json` for direct editing alongside a saved base revision. Keep previews, history and presence outside it. Migrate by schema before editing. Reject newer schemas. Abbreviated types follow.

```ts
type Id = string
type ById<T> = Record<Id,T>
type Box = { x:number, y:number, w:number, h:number }
type Slot = { type:string, idx:number, box:Box }
type Block = { order:string, slot?:Id, box?:Box, locked:boolean } & (
  | { kind:"text", paragraphs:Paragraph[] }
  | { kind:"rect", fill:string } | { kind:"image", hash:string }
  | { kind:"opaque", source:Id, preview?:string })
type Slide = { order:string, layout:Id, notes:string, hidden:boolean,
  blocks:ById<Block>, transition:"none"|"fade", clicks:Id[][] }
type Deck = { schema:1, id:Id, rev:number, title:string, size:[number,number],
  themes:ById<Theme>, masters:ById<Master>,
  layouts:ById<{master:Id, kind:string, slots:ById<Slot>}>,
  slides:ById<Slide> }
type Tx = { id:Id, base:number, ops:Op[] }
```

Use 1920 × 1080 design pixels by default. Preserve imported aspect ratios and physical dimensions for conversion. G (spec v0, Units). At standard widescreen size one design pixel equals 6350 EMU. Paragraphs hold list levels and styled runs. Themes supply twelve colour slots and heading/body fonts. Masters name a theme and supply backgrounds, logos, footers and text styles. Layouts inherit by placeholder type. Slide blocks bind to a layout slot by ID, exported by index. Omitted values inherit. Free blocks require a box. Dragging sets a box override. Reset clears overrides. G (scan §2). Writing resolved geometry onto every placeholder would pin it.

Day one includes that hierarchy, notes, hidden slides, fade and ordered click groups that reveal blocks together. Playback derives visibility from the click count so Back works. Use the plugin's presenter view for notes, next slide and timer. Defer master design tools, timed effects, paths and paragraph builds. Add simple editable tables next, then bar and line charts with categories and series, SVG on screen and an embedded workbook for Office. Until then treat imported tables and charts as opaque. G (spec v0, The test). Tables matter in existing talks. Native charts and builds are rare there.

## Public surface

Ship plain JS modules with declarations. The signatures show the main calls.

```ts
// @decks/core
declare function create(preset:Preset): Deck
declare function diff(base:Deck, edited:Deck): Tx
declare function apply(head:Deck, tx:Tx, context:Context): Result
declare function check(deck:Deck, assets:Assets): Finding[]
// @decks/files
declare function open(path:string): Promise<Session>
// @decks/canvas
declare function mount(root:HTMLElement, session:Session): Editor
// pptxkit
declare function read(bytes:Uint8Array): Package
declare function write(pkg:Package): Uint8Array
// @decks/powerpoint, @decks/html, @decks/google
interface Adapter<T> {
  import(input:T): Promise<Report<Bundle>>
  export(bundle:Bundle): Promise<Report<T>>
}
// @decks/proof
declare function inspect(bundle:Bundle): Promise<Proof>
```

* Plain Node and browser share core, including layout resolution, validation and undo generation. No DOM or network there. pptxkit owns ZIP parts, relationships and XML. The PowerPoint adapter maps bytes to decks. HTML reads and writes self-contained markup. Google takes a presentation ID and an authorized client, with explicit network access. Keep each adapter optional.
* Node files exposes create/open, commit, undo and bundle. A skill starts from a preset, edits a checkout, calls diff and commits. Check IDs, references, assets, bounds and potential overlaps. Export HTML, open it locally to see it, then deliver the bundle plus HTML or editable PPTX and the loss report. No account, Python or Office needed to generate files.
* Browser canvas exports mount, play and present. Render positioned DOM blocks and SVG. React controls and a ProseMirror field write through the session. Ship a standalone editor HTML file with bundled scripts. Open it from disk, choose the bundle, drag, resize or type, then download a new revision or a transaction for the skill to commit. No running service. A downloaded copy stays separate until committed.
* Only optional proof uses Node with Playwright and Chromium for automated screenshots, font and overflow checks, PDF and raster fallbacks. Inspect slide PNGs after fonts load. Browser output cannot certify Office wrapping. Test actual exports in desktop PowerPoint.

## One commit path

Use ID-based insert, delete, move-after, set-field, reset and lock operations. Assign fractional order keys at commit. A drag, a typing burst or one agent request is one atomic transaction. A native file edit is a diff against its exact checkout. Reject changes to revision, identity or lock metadata through diff. Never replace the live document wholesale.

For local files serialize commits under a short exclusive file lock. Reload head, validate, then atomically replace a single state file containing snapshot and journal. Hosted Node uses a SQLite transaction per commit and streams accepted revisions over WebSocket. Both call apply with actor rights and history. MCP translates tools into the same transactions. Deduplicate transaction IDs. Offline editors keep their base and submit pending changes on return. For live local editing, files can serve the same canvas on loopback and stream commits. Detached copies have no live updates.

Compare fields touched since base, including dependencies such as layout changes during a drag. Merge text with a concurrent move. Treat one text body as a unit. Refuse competing text edits, missing anchors, deleted targets and stale deletes of changed subtrees. Return current values and preserve the draft for retry. Require a fresh diff if history expired. Show active typists. Defer character collaboration and CRDTs until contention warrants them.

A human editor can pin a block against changes by anyone until a human explicitly unlocks it. Check indirect changes too, including parent deletion and inherited geometry. Local locks coordinate trusted writers only. Remove build references with deleted blocks. Journal before values and affected IDs. Undo submits a guarded inverse of one's own transaction or a selected agent batch. Refuse if later work would be overwritten. Redo uses the same rule.

## Conversion contracts

Report each approximation, preserved-only item, image and omission by slide and object. Keep originals private. For opaque objects show a supplied preview or a labelled box. Cross-format export can carry the preview only. Offer the unchanged original on request. Block destructive conversion until the caller chooses a listed fallback. Never execute imported scripts or fetch external assets automatically.

**PowerPoint.** Read theme, masters, layouts, placeholders, runs, simple shapes, pictures and notes through pptxkit. Preserve native part names, shape IDs, relationships and unknown XML. For same-source export replay supported changes against original parts. Patch individual fields, copy untouched part payloads byte for byte. Preserve unknown siblings even inside edited parts. If an edit might break opaque dependencies such as timing targeting a deleted shape, refuse that patch. Offer a fresh rebuild with explicit losses. A patched file can retain hidden data. Use a fresh rebuild for clean sharing. For new decks start with a tested blank template. Write genuine placeholders, scheme colours, editable text and notes. Flatten unsupported art with a supplied preview or flag it missing. Keep imported motion opaque. Defer timing export pending Office tests. Fonts may reflow.

**Google Slides.** Read via presentations.get, mapping page IDs, parent placeholders, text, transforms, images and speaker notes. Retain the response for inspection. Export with batchUpdate into a new presentation or a copy of a matching Google template. Fill existing layouts and placeholders where possible. Otherwise use free shapes and repeat fixed art. Require approved image hosting or report missing pictures. Expect losses in inheritance, motion, linked charts, comments and exact wraps. Leave the original online deck untouched. No continuous sync.

**HTML.** Embed safe JSON and assets in our stage export for editable reimport. Strip notes from markup and JSON except in presenter copies. Exclude source files and history. Play fades and builds with the stage. External DOM edits do not update embedded JSON. G (plugin `deck-stage.js`). Existing decks expose sections, skip flags and indexed notes. Import these with scoped, sanitized styles and local assets as one frozen block per slide. Extract searchable text. For other HTML require slide boundaries or capture one page. Scripts, remote fonts and dynamic state may disappear. Rebuild selected slides into typed blocks by hand or agent.

## Hosted layer

Only the app owns accounts, OAuth grants, storage, search and sharing. Default private. Give viewers or editors deck access by invitation. Check current grants on reads, commits, search, thumbnails, assets and exports, including MCP. Index titles and per-slide text and notes in SQLite FTS after commits. Filter by access before returning snippets. Group by deck or jump directly to a slide ID. Share a single slide as a clean independent copy without notes by default.

Copy with fresh IDs, remap build targets and copy referenced assets. Match layout kind then role and occurrence, bind destination slots and resolve target tokens. Keep explicit overrides. Preview unmatched slots as free boxes and flag overflow. Offer source styling by copying definitions. Exclude source archives, history and comments.

## What changes first

G (brief, spec v0, pptxkit plan #399). Keep v0's canvas and real-talk acceptance test. Supersede app-first delivery, FastAPI, python-pptx and MCP exclusivity. Keep #399's Node package and real Office tests. Drop PowerPoint exclusivity and plugin retirement. Keep P1 scaffolding. Keep P2 preservation, narrow P3 to one slide and notes, P4 to reading a template, P5 to text and P7 to structural checks first. Resume remaining scope after proof. Defer P6. Replace P8's separate renderer with shared browser proof.

G (Blattwerk `useDocChange.tsx`, scan §1). Gesture grouping is useful but tied to worksheet history. Reuse the interaction patterns, isolate moveable/selecto and replace snapshot saves. Resolve missing licences before copying Blattwerk or publishing decks. Keep client material out of fixtures and check employer IP terms before workplace work.

**Run.** I called `pptx_tool.py:cmd_new` in Python with in-memory parts and registration stubbed. A synthetic title (0), body (1) and footer (2) yielded title and body with unchanged indices and empty shape properties. This tests XML generation only. G (scan Limitations). Reset remains unverified.

**First slice.** Use a made-up two-layout PowerPoint template with an unknown extension. Build one slide in Node. Race an offline title drag against an agent title rewrite. Replay both orders, verify identical content, refuse a locked edit and undo the rewrite without moving the title. Reopen presenter HTML and check notes and placement. Export PPTX, compare untouched part hashes and extension bytes, then open in PowerPoint without repair. Edit text, switch layout, Reset, save and reopen. Both placeholders must follow the new layout and retain content.

**Three risks** are opaque Office dependencies, font drift and repeated text conflicts. **The strongest objection** is paying for two editing environments when the recipient judges only PowerPoint. If this basic handoff still needs manual rebuilding to restore inheritance after a targeted adapter fix, stop the hosted editor investment. Keep the HTML plugin and pursue native pptxkit edits with PowerPoint as the editor.
