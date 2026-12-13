# Presentation engine: design

Labels: **[ran]** I ran a small script, kept in `probe/`. **[read]** I read the primary source. **[G]** from the grounding. **[guess]** not checked. Unmarked facts about existing plans and code are [G]. Nothing here was opened in PowerPoint; this machine has none.

## The decision

Build a small JavaScript library, not yet an app. A deck is typed JSON. An imported .pptx is kept whole beside it, and export patches that original. One commit function takes every change: by hand, file edit or MCP. The hosted app waits for two real talks made in the local editor.

||Spec v0|pptxkit plan|This design|
|---|---|---|---|
|Skills work with no app|Fails: server and Python|Yes|Yes|
|Hand and agent on one canvas|Yes|Fails: no canvas|Yes|
|Client file returns intact|Template only; slides are rebuilt|Yes|Yes|
|HTML in and out, raw SVG|Yes|Fails: no HTML|Yes|

## 1. Should this be built?

The library: yes. The full app: not yet. An app for the employer: no.

|Alternative|Why not|
|---|---|
|PowerPoint add-in|Right for the employer. Gives no HTML and no own library. Office.js can insert slides from a Base64 .pptx [read], so a later add-in can use this library.|
|Google Slides and its API|Good live editing. The API cannot create layouts or placeholders, change a slide's layout or set animation; charts come only from Sheets [G].|
|Open source editor|PPTist is AGPL [read]. ONLYOFFICE is AGPL [guess]. Univer is Apache-2.0 [read], but I did not test its slides. tldraw needs a paid key and has no masters [G].|
|Current plugin only|It already makes native PowerPoint by default [G]. The person cannot drag on the result.|
|pptxkit alone, edited by hand in PowerPoint|The strongest rival, and the fallback if slice 1 fails.|

## 2. Source of truth

**Typed JSON, plus the untouched original package.** A .pptx has no home for raw HTML and cannot drive a canvas directly. HTML has no masters. JSON alone loses what it does not understand.

```
talk.deck/
  deck.json            all records, by id; written only by the library
  assets/<sha>.png
  origin/<sha>.pptx    each imported file, whole
  .state/              commit log, server address
```

On import, each shape becomes a typed record with a pointer to its original XML. A shape we do not understand, such as SmartArt, becomes an `opaque` element. It can be moved, resized, copied and deleted, and shows its stored fallback picture, else a labelled grey box.

On export, the library compares the deck with the original and writes only the properties that differ. Unchanged parts are copied as bytes. Changed parts are spliced as source text, as `pptx_tool.py` does.

**[ran]** A probe imported a generated two-slide file with a chart, table, notes, timing block, vendor extension and stand-in SmartArt frame. It changed one word and moved the SmartArt. One of 50 parts changed, by exactly two lines, and `pptx_check.py` passed before and after. Re-saving parsed XML altered 5 of 46 XML parts, first at a line ending, so the product must splice. No slide saved by PowerPoint was tested.

Limits: deleting a shape removes its effects, and the report says so. A slide moved to another theme is written fresh from its records; opaque parts carry over.

## 3. The library boundary

One npm package in the existing `pptxkit` repo (MIT; name free on npm **[ran]**). Subpaths keep git installs working [guess]. Plain JavaScript, JSDoc types, no build step.

|Import|Exports|Runs in|
|---|---|---|
|`pptxkit`|record types, `commit`, `undo`, `diff`, `outline`, `check`|Node, browser|
|`pptxkit/pptx`|`importPptx`, `exportPptx`|Node, browser|
|`pptxkit/html`|`renderSlide`, `exportHtml`, `importHtml`|Node, browser|
|`pptxkit/editor`|`mountEditor`|browser|
|`pptxkit/player`|`mountPlayer`, `mountPresenter`|browser|
|`pptxkit/node`|`openDeck`, `serve`|Node|
|`pptxkit/chromium`|`snapshot`, `measure`, `exportPdf`|Node and installed Chromium|

CI blocks Node's built-ins in the first three. Dependencies: `fflate`, `@xmldom/xmldom`, ProseMirror (MIT) and `fractional-indexing` (CC0), licence files read.

**A skill with only the library** runs:

1. Make: `pptxkit new talk.deck --from template.pptx`, or `pptxkit import`.
2. Change: copy `deck.json`, edit the copy as text, then `pptxkit apply talk.deck copy.json`. Or send operations.
3. Check: `pptxkit check`. In plain Node: broken links, duplicate ids, small type, leftover text, boxes off the slide. With Chromium: real overflow and overlap, today's gates H1, H2 and H7.
4. See: `pptxkit snapshot` gives one PNG per slide. Without Chromium the skill must say it has not seen the deck.
5. Hand over: `pptxkit export talk.pptx`, `.html` or `.pdf`, with a list of everything lost.

**A person with no app** runs `pptxkit edit talk.deck`. It serves the editor on localhost, as today. **[ran]** ProseMirror ran unbundled from plain Node. Chromium took a slide PNG in 0.4 s.

### Core type and API

```ts
type Id = string;
type Box = { x: number; y: number; w: number; h: number; rot?: number }; // px; 1 px = 6350 EMU
type Para = { level?: number; list?: "bullet" | "number"; runs: Run[] };
type Run = { text: string; bold?: boolean; italic?: boolean; size?: number;
             color?: { scheme: SchemeSlot } | { rgb: string } };
type Slot = { type: PhType; idx: number };
type Origin = { pkg: string; part: string; shape?: string };

type Deck = { schema: 1; version: number; size: { w: number; h: number };
              records: Record<Id, Rec> };
type Rec =
  | { kind: "theme"; colors: Record<SchemeSlot, string>; fonts: Fonts; origin?: Origin }
  | { kind: "master"; theme: Id; styles: TextStyles; origin?: Origin }
  | { kind: "layout"; master: Id; name: string; type: LayoutType; origin?: Origin }
  | { kind: "slide"; layout: Id; order: string; notes: Para[]; hidden?: boolean;
      transition?: { effect: "fade" | "push" | "wipe"; ms: number }; origin?: Origin }
  | { kind: "element"; parent: Id;       // a slide, layout, master or group
      order: string; slot?: Slot; box: Box | null;   // null: inherit from the layout
      locked?: boolean; content: Content; style?: Style; origin?: Origin }
  | { kind: "effect"; slide: Id; element: Id; order: string; effect: "appear" | "fade";
      start: "click" | "with" | "after"; ms: number; by?: "paragraph" };
type Content =
  | { type: "text"; body: Para[] }
  | { type: "shape"; geom: string; body?: Para[] }
  | { type: "image"; asset: string; crop?: Crop; alt: string }
  | { type: "table"; cols: number[]; rows: Row[] }
  | { type: "chart"; chart: "bar" | "line" | "pie"; data: Table }
  | { type: "svg" | "html"; source: string }
  | { type: "group" }
  | { type: "opaque"; label: string; preview?: string };

type Op = { id: Id; prop: string; value: unknown }       // one top-level property
        | { id: Id; record: Rec | null };                // create or delete
type Commit = { actor: string; as: "person" | "agent"; base: number;
                ops: Op[]; unlock?: Id[]; note?: string };
type Result = { ok: true; version: number; warnings: Problem[] }
            | { ok: false; refused: { id: Id; why: "stale"|"locked"|"held"|"gone" }[] };

type State = { deck: Deck; log: Commit[] };
function commit(s: State, c: Commit): { state: State; result: Result };
function undo(s: State, version: number, actor: string): { state: State; skipped: Op[] };
function diff(before: Deck, after: Deck): Op[];
function check(d: Deck): Problem[];
function importPptx(b: Uint8Array): { deck: Deck; files: Files; report: Loss[] };
function exportPptx(d: Deck, f: Files, raster?: Raster): Promise<{ bytes: Uint8Array; report: Loss[] }>;
function renderSlide(d: Deck, slide: Id, step?: number): string;
interface Host { read(): Promise<Deck>; commit(c: Commit): Promise<Result>;
                 watch(cb: (c: Commit) => void): () => void }
function openDeck(dir: string): Promise<Host>;
function mountEditor(el: HTMLElement, host: Host): void;
```

The local server and the app each supply a `Host`.

## 4. Changing one deck at once

- **One writer orders commits.** Locally that is `pptxkit edit`, and the command line sends its commits there. With no editor running, the command takes a file lock. In the app it is the server.
- **Commits are atomic**, logged, then sent to all viewers.
- **Two people:** the last write to a property wins.
- **An agent** names the version it read. It is refused only if someone else has since changed the same property, not on any change as in Blattomat.
- **Text:** a person typing in a box holds it until they leave, or for 30 idle seconds. Others get `held`.
- **Locks** stop agents on every path. To pass one, the agent names the id in `unlock`, and the log shows it.
- **Undo** reverses one commit. It skips any property someone changed later and says so.
- **File edits:** `apply` finds the version the copy came from, runs `diff` and commits the result.
- **No CRDT**: it merges where a deck must refuse [G].

**[ran]** In a toy version, a person moved a box while an agent edited an old copy of the file. Both survived. A stale move and a locked move were refused. In 2,000 random runs, log replay and `diff` always rebuilt the same deck.

## 5. Import and export

|Format|Import keeps|Export keeps|Lost|Route|
|---|---|---|---|---|
|PowerPoint, imported deck|Text, shapes, pictures, tables, notes, layouts, simple charts; the rest opaque|All of the original except what was changed|By design nothing in the file, except what a deleted shape takes along; on the canvas, exact line breaks and rare shapes|Patch the original|
|PowerPoint, new deck|n/a|Native text, shapes, tables, pictures, layouts, notes; charts from slice 3|HTML becomes a picture. SVG is a picture with the vector beside it. Both need Chromium|Write fresh|
|Google Slides|What Google's .pptx download holds|What Google's .pptx upload accepts|Delays, motion paths, Morph, embedded fonts [G]. Linked charts, probably [guess]|Drive conversion; with no app, the person downloads or uploads|
|HTML, our own|Everything|Everything, in one file with the deck inside|Opaque parts show as pictures or grey boxes|Embedded JSON|
|HTML, foreign|The look: one `html` element per slide|As above|Dragging the pieces. Scripts run sandboxed|Wrap; an agent rebuilds typed boxes when needed|

The API limits in section 1 are why I chose Drive conversion [guess: route not run]. Every Google import is a new deck. What Google's download keeps is untested.

Without Chromium, such exports stop and name the slides.

**Edits made in PowerPoint can return.** Re-import matches slides and shapes on the ids already in the file, runs `diff` against the exported version and commits. That PowerPoint keeps the ids is a [guess]; slice 1 tests it.

## 6. Native features

|Feature|In the model from day one|Later|
|---|---|---|
|Masters, layouts, theme|Read, inherit, pick, preserve|Edit by hand; create from nothing|
|Notes|Full||
|Presenter view|Ported from the plugin (slice 2)||
|Transitions|Fade, push, wipe|Morph|
|Builds|Appear, fade, by paragraph; state is a function of the step|Exit, emphasis, motion paths|
|Tables|Text, widths, head row|Merged cells; until then opaque|
|Charts|Bar, line, pie as data|Create and edit natively (slice 3); waterfall, combined|

Later items in an imported .pptx are preserved and listed. The spec's longer effect list is cut: no existing deck uses builds.

## 7. Library, search, reuse, sharing

This lives in the app, repo `decks`: Node, SQLite and the same package. FastAPI would need a second copy of `commit`.

- **Search:** one SQLite full-text row per slide: title, text, notes, layout. Semantic search waits. With only files, search the `outline` output.
- **Reuse:** a copied slide takes the target's layout with the same type and slots, else the nearest, else blank with fixed boxes. Theme colours and fonts follow the target; fixed colours stay. `check` then lists overflow.
- **Sharing:** owner, editor, commenter or viewer, per deck. View links can be revoked. Search shows only decks the person may open.
- **Agents** get MCP tools over `outline`, `commit`, `snapshot` and `check`, with their user's rights.
- **Comments** sit beside the deck, tied to ids, as in the spec.

## 8. What happens to what exists

|Item|Verdict|
|---|---|
|Spec v0: ids, `order` strings, text runs, masters, px units, locks, privacy|Keep|
|Spec v0: FastAPI, python-pptx, app first, "MCP is the only agent write path"|Drop|
|Spec v0: moveable, React|Drop: moveable has had no release since 2023; the library should fit any page|
|`decks` repo|Keep for the app. The owner must add a licence|
|pptxkit: Node, no Python, no build step, untouched bytes|Keep|
|pptxkit: PowerPoint only, no HTML, .pptx as working document, editor deleted|Drop|
|P2 open and save|Keep; build first|
|P3 slides, P4 theme, P5 text and tables|Change: work on records; read before create|
|P6 charts|Change: preserve, then edit data, then create|
|P7 check, render|Change: render through Chromium; PowerPoint is the last check|
|P8 own renderer|Change: pull forward, as HTML|
|Plugin's HTML engine, presenter, gates|Keep until slice 2; port presenter and gates (MIT)|
|Plugin's local and hosted editor|Keep until `pptxkit edit` covers it|
|Blattomat's editor hooks and panels|Drop: 42 of 49 files mention one shared `session` object **[ran]**|
|Blattomat's snapping, guides, text field|Change: rewrite|
|Blattomat's login, OAuth, MCP and agent docs|Keep as patterns for the app; rewrite in Node|

Copy no Blattomat code until licence issue #889 closes.

## 9. First slice

- **1a.** P2, import, patch export, `commit`, `diff`, `apply`, `outline`. Text, boxes, pictures and notes are typed; the rest is opaque.
- **1b.** Starts after 1a passes: `renderSlide`, `snapshot`, and `pptxkit edit` with select, move, resize, type, undo.

Automated test, on made-up files: import and export unchanged gives identical parts. One text edit changes one part.

**The owner's test for 1a.** Open in PowerPoint the files a script writes from three real decks, one on a client template. In each, the script changed one title and moved one box. Try Change Layout and Reset, save, and run the script on the saved file. Answer per deck: "repair prompt yes or no; slides that look wrong: numbers". The script reports whether the ids survived.

**Test for 1b:** on one real deck, fix five slides by hand, then let the agent continue; repeat through PowerPoint and re-import. Answer: which loop you prefer.

**Stop if** a slide nobody touched comes back damaged, or PowerPoint asks for repair, and one week of fixes does not cure it. Then build pptxkit alone and edit in PowerPoint. If only the ids vanish, drop the return trip. If PowerPoint wins 1b, do not build the app.

**Then:** slice 2 is new decks and slides (P3, P4) with their own PowerPoint check, presenter, HTML export and the plugin switch. Slice 3 is tables and charts. Slice 4 is the app, after two real talks.

## Three biggest risks

1. **The canvas lies.** Browser and PowerPoint break lines differently, so a good slide may overflow. Answer: 10% slack in `check` [guess], and real files.
2. **The editor never ends.** "Like PowerPoint" never finishes. Answer: the gates above.
3. **Patching gets tangled.** Groups, copied slides and theme changes mix old XML with new. Answer: export refuses, by name, a change it cannot patch safely.

## Strongest argument against this design

PowerPoint already is the hand editor, with perfect fidelity, and the employer will not leave it. A plain .pptx tool, with the person editing in PowerPoint, may give most of the value for far less work. My answer: that loop gives neither HTML nor a shared canvas. If it wins, 1a still pays.

## Where docs and reality differ

- The decks idea and spec say agents build decks as HTML today. The plugin's README makes PowerPoint the default.
- The scan cites one `Editor.tsx` of 5,874 lines. The grounding holds 49 files.
