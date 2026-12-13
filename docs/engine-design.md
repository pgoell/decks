# The deck engine: library first

Status: accepted, 2026-12-12. It replaces the architecture in [spec-v0.md](spec-v0.md) and the "PowerPoint only" decision in [pgoell-claude-tools#399](https://github.com/pgoell/pgoell-claude-tools/issues/399).

Goal: a person and an agent edit the same deck. Skills need only a JavaScript library. An app around it adds the deck library, search, sharing and live co-editing.

## Decision

1. Build one JavaScript library, in the `pptxkit` repo. Build the app later, in the `decks` repo, on the same library.
2. The deck is typed JSON. An imported `.pptx` stays beside it, unchanged. The PowerPoint export patches that original, so whatever the library does not understand goes back out as it came in.
3. Every change is a transaction that goes through one function, `apply`. A drag on the canvas, an edited JSON file, an MCP call and a file that comes back from PowerPoint all use it.
4. Test the PowerPoint round trip before building any canvas. If it fails, build `pptxkit` as #399 plans it and edit by hand in PowerPoint.

Neither older plan covers the whole request. The spec needs a Python server, so skills cannot run without it. The `pptxkit` plan has no canvas, no HTML, and no place for raw SVG or locks.

## Data and API

A deck on disk is a folder:

```
deck.json          title, theme, masters, layouts
slides/<id>.json   one file per slide
assets/            images, video, fonts, never inside the JSON
origin.pptx        the imported file, unchanged
.deck/             the truth: a snapshot, the log of transactions, and each export
```

In memory it is one `Deck`. The files are split for agents, not for speed: a 100-slide deck is about 170,000 tokens in one file, and one slide is about 1,700 (estimated at 3.5 characters per token, on a generated deck with 10 blocks per slide). Git diffs stay small too. One transaction can touch several files, so the library writes the log first and repairs a half-finished save from it.

`deck.json` and the slides are copies of what `.deck/` holds, and anybody may edit them. Each carries the version it was written from, such as `"8-1f3a9c2b"`, so a save of an old copy is merged and does not revert others. The mark behind the number tells this deck's versions from those of another copy of the folder. `pptxkit/node` checks it and reports a version it does not know; in memory a version is only the number. `"unlock": ["b2"]` in a file names a locked block that the edit may change.

Two rules keep old decks and old library versions working when animations and other features grow:

- `schema` counts the format's version. Each step up has a migration, and the library refuses a newer `schema` than it knows.
- The library keeps every field it does not know, through `apply`, save and load.

```ts
type Id = string
type Box = { x: number; y: number; w: number; h: number; rot?: number } // px on 1920 x 1080, 1 px = 6350 EMU
type Deck = { schema: 1; id: Id; version: number; title: string; size: { w: number; h: number }
	theme: Theme; masters: Record<Id, Master>; layouts: Record<Id, Layout>; slides: Record<Id, Slide>
	origin?: { file: string; sha256: string } }
type Slide = { order: string; layout: Id; notes: Para[]; hidden?: boolean; transition?: Transition
	blocks: Record<Id, Block>; builds: Record<Id, Build> }
type Block = { order: string; slot?: { type: PhType; idx: number }
	box?: Box               // absent: the block takes its box from the layout
	locked?: boolean; src?: Id   // the imported block that this is, or is a copy of
	name?: string; alt?: string; hidden?: boolean; content: Content }
type Content = Text | Shape | Image | Table | Chart | Svg | Html | Media | Script
	| { type: 'foreign'; label: string; preview?: string } // SmartArt: can move, cannot be edited inside
type Text = { type: 'text'; paras: Para[]; fill?: Color }
type Shape = { type: 'shape'; geom: string; paras?: Para[]; fill?: Color }
type Para = { runs: Run[]; level?: number; align?: 'left' | 'center' | 'right' | 'justify' }
type Run = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; size?: number // px: 2 px are 1 pt
	color?: Color; font?: string; link?: string; field?: string }  // link: an address, or `#` and a slide's id
type Color = string             // '#1f3864', 'accent1', 'accent1+lumMod:75000'
type Media = { type: 'video' | 'audio'; asset: string; poster?: string; start?: number; end?: number; loop?: boolean; play: 'click' | 'auto' }
type Script = { type: 'script'; asset: string; settings: Record<string, Json>; poster: string; duration?: number } // seconds; absent: interactive

type Op = { base?: number } & (                          // `base`: what its writer saw, if later than the Tx's
	| { t: 'set'; id: Id; path: string; value?: Json }   // no value: the property goes away
	| { t: 'add'; parent: Id; in: 'slides' | 'layouts' | 'masters' | 'blocks' | 'builds'; id: Id; node: Json }
	| { t: 'del'; id: Id })
type Tx = { id: Id; actor: string | null; base: number; ops: Op[]; unlock?: Id[]; onStale: 'refuse' | 'skip'; undoes?: number }
type Entry = { version: number; tx: Tx; inverse: Op[] }  // one line of the log

apply(deck: Deck, tx: Tx, log?: Entry[]): { deck: Deck; entry?: Entry; refused: Refusal[] }
undo(deck: Deck, log: Entry[], version: number, actor: string | null): { tx: Tx; refused: Refusal[] }
diff(base: Deck, edited: Deck): Op[]
importPptx(file: Uint8Array): Promise<{ deck: Deck; assets: Assets; report: Loss[] }>
exportPptx(deck: Deck, assets: Assets, origin: Uint8Array): Promise<Exported>  // without an origin: slice 3
pull(exported: Exported, edited: Uint8Array): Promise<{ tx: Tx; assets: Assets; report: Loss[]; matched: Matched }>  // a file that comes back from PowerPoint

type Exported = { file: Uint8Array; deck: Id; version: number; map: Record<Id, Placed>; report: Loss[] }
type Placed = { order: string; part: string; shape?: number; nth?: number; src?: Id }
type Matched = { shapes: number; found: number; creationIds: number; kept: number } // went out, came back; with a creation id, with the same one
type Loss = { what: string; why: string; slide?: Id; block?: Id; name?: string }
type Result = { version: number; refused: Refusal[]; problems: Problem[] }   // problems: files that cannot be read

interface Host { read(): Promise<Deck>; apply(tx: Tx): Promise<Result>; watch(cb: (tx: Tx) => void): () => void }
mountEditor(el: HTMLElement, host: Host): void            // the same editor, on a local folder or on the app
```

Import, export and `pull` are async, because the unpacking built into Node and browsers is. `apply` and `diff` are not.

`apply` gives no warnings about how a slide looks, such as text that overflows. Those come from `check`.

Import gives the same ids each time it reads a file. So the export reads the original again, compares, and writes only what differs. A block's `src` is the id it had at import, so a copy in JSON becomes a copy of the shape, also of a SmartArt.

`pull` sees what a deck can hold. A shadow or a chart colour that was changed in PowerPoint stays in that file, and the next export starts from the first original without it. Taking the edited file as the new original would keep it. That is not built (pgoell/pptxkit#28).

`pull` matches shapes by the `creationId` in both files, then by shape id, then by place. A shape that was put into a group in PowerPoint stays in the deck as it was exported, and `report` names it: an edit to its text is not taken over. So read `report` after each `pull`.

A block without a `box` inherits its place. If the export wrote a box on every placeholder, PowerPoint's Change Layout would no longer move them.

## Library and app

The library is one npm package in plain JavaScript with JSDoc types and no build step. Node refuses TypeScript files inside `node_modules`, so TypeScript source would break an install from the git URL. The name `pptxkit` is free on npm. Fable's `deckkit` is taken.

| Import | Does | Runs in |
|---|---|---|
| `pptxkit` | types, `apply`, `diff`, `check`, `outline`, `copySlide` | Node, browser |
| `pptxkit/pptx` | import, export, `pull` | Node, browser |
| `pptxkit/html` | draws slides, HTML import and export, player, presenter view | Node, browser |
| `pptxkit/editor` | the canvas | browser |
| `pptxkit/node` | a deck folder as a `Host`, local server, MCP over stdio | Node |
| `pptxkit/chromium` | slide PNGs, PDF, measured overflow and overlap | Node with Chromium |

From slice 3 on, a deck can be exported without an original. Until then the export needs the file that the deck came from.

A skill runs `import` or `new`, changes the deck, then runs `check`, `snapshot` and `export`. A person runs `edit`, which opens the canvas on localhost, or edits the exported `.pptx` in PowerPoint and runs `pull`.

The app is a Node server with SQLite. It adds accounts, the deck library, sharing, remote MCP with OAuth, and live updates over a websocket.

- **Search.** One full-text row per slide holds the title, text and notes. A hit opens the slide. Vector search comes later.
- **Slide reuse.** A copied slide takes the target deck's layout of the same kind. Theme colours and fonts follow the target. Fixed colours stay.
- **Sharing.** Each deck has owner, editor, commenter and viewer roles, plus links that can be revoked.
- **Local folder and app.** A deck has one home. After `push`, the app is the home, and the folder becomes a checkout that sends transactions with the version it read. There is no two-way file sync.
- **Originals.** An original `.pptx` may hold hidden client data. It stays private to the owner, and a shared copy is written fresh without it.

## Several writers

- The host puts transactions in order: the local server for a folder, the app for a hosted deck.
- A write is out of date only if someone else has since changed the same property. Then it is refused, as is one to a locked block that `unlock` does not name, to something that is gone, or that would break the deck. `refused` lists each, and `onStale` says whether the rest of the transaction lands. An agent can rewrite a title while you drag it.
- While you type in a text box, others cannot write to its text.
- Nobody can change a locked block by accident. A change must name the block in `unlock`, and the log shows that.
- A move of a block to another slide lands whole or not at all.
- Undo is a new transaction. One agent transaction is one undo step.
- There is no CRDT. The [scan](research/report.md) gives the reasons.

## Formats

| Format | In | Out | Lost |
|---|---|---|---|
| PowerPoint | Text, shapes, pictures, tables, notes, theme, masters, layouts become editable. The rest becomes `foreign`. | Patches the original, or writes a new native file. | HTML blocks become pictures. SVG keeps a vector copy beside a picture. Script blocks become their poster, or a video if they have a `duration`. |
| Google Slides | Google converts it to `.pptx`, then the PowerPoint import runs. | The PowerPoint export, converted by Google. | Delays, motion paths, Morph, embedded fonts. Nobody has tested the rest. |
| HTML | Our own files come back exactly. In other HTML each slide becomes one block with the same look. An agent rebuilds it into boxes when you need that. | One file with player, builds and notes. | Foreign objects show as a picture or a labelled box. |

Google Slides goes through `.pptx` because its API cannot create masters or layouts and has no animation. Gemini and Codex proposed its API. That would be a second converter with more losses.

## Presentation features

| In the first usable version | Later |
|---|---|
| Theme, masters, layouts, change layout, reset | Editing masters on the canvas |
| Notes, presenter view with next step and timer | Comments for agents, as in the spec |
| Fade, push and wipe transitions | Morph |
| Builds: appear and fade, by click and by paragraph | Exit, emphasis, motion paths |
| Tables | Merged cells |
| Video and audio, with start, end, loop and poster | Script blocks |
| Imported charts, moved as they are | Native bar, line and pie charts with "Edit data" |

Builds play in the browser first. Each effect must pass a check in PowerPoint before the export writes it. Effects in an imported file survive, except those on a shape you delete.

## Video and scripts

There are three ways for something to move on a slide. The JSON says what is there; code only plays it.

| Kind | Stored as | In PowerPoint |
|---|---|---|
| Build | Data in `slide.builds` | A native animation, once the effect has passed its check there |
| Video or audio | A `Media` block and a file in `assets/` | Native media |
| Script block: Three.js, Lottie, D3, an interactive demo | A module in `assets/`, with its settings as JSON | Its poster, or a recorded video |

The settings of a Script block are ordinary JSON, so a person changes a colour or a speed in a side panel, through `apply`, without touching the code.

A Script block keeps three rules:

1. **It is isolated.** It runs in an `iframe` with `sandbox="allow-scripts"` and no `allow-same-origin`, under a content security policy that blocks network requests. It receives its own settings, the slide's step and the time, and nothing else of the deck or the session.
2. **It works offline.** Its libraries are files in `assets/`, with their licences, never links to a CDN.
3. **It can draw any moment.** A module with a `duration` exports `seek(seconds)`, and the same time gives the same picture. Thumbnails, stepping backwards and recording need that. A module without one is interactive and exports as its poster.

None of this is built or tested. Media comes with the player in slice 3. Script blocks come after it. An imported video stays `foreign` until slice 3.

## What was checked

| Claim | Evidence |
|---|---|
| A patch leaves the rest of the file alone | Rerun here on generated files: one edit changed 1 of 50 parts. |
| A stale agent edit merges with a drag | Rerun here: 7 of 8 operations landed and the title clash was refused. A second toy version had 0 disagreements in 2,000 random runs. |
| Shapes can be matched after a save in PowerPoint | **Open.** PowerPoint gives the shapes it creates a `creationId`: 1,400 of 1,415 shapes in 7 decks made in PowerPoint, with no repeats inside a file. Two more decks came from python-pptx and were then edited in PowerPoint. They have 1 id on hundreds of shapes, so PowerPoint does not add ids to shapes other tools wrote. The export must write its own. Slice 1 tests whether PowerPoint keeps them. |
| Most shapes are editable | In the same 7 files 74 of 1,415 shapes (5%) are charts or custom geometry. The 7 decks look related, and two are almost the same, so this is weak evidence for other decks. |
| PowerPoint opens the result without repair | **Not tested.** This machine has no PowerPoint. |

Rerun the checks from `docs/research/engine-design/probes/`: `fable/run.sh`, then in `opus/` `npm install`, `uv run --no-project --with python-pptx python fixture.py`, `node rt.mjs` and `node ops.mjs`. `node size/deck-size.mjs` prints the sizes and times. The scripts in `count/` take `.pptx` paths and print counts only, no text or file names.

## What happens to the older work

| Item | Verdict |
|---|---|
| Spec v0: data model, locks, comments, privacy | Keep |
| Spec v0: FastAPI, python-pptx, app first, MCP as the only write path | Drop |
| `pptxkit` #2, open and save (P2) | Keep. It comes first. |
| `pptxkit` #3 to #5, slides, theme, text (P3 to P5) | Keep, rewritten to work on the JSON deck |
| `pptxkit` #6, charts (P6) | Move to last |
| `pptxkit` #7, check and render (P7) | Render through Chromium. PowerPoint, or LibreOffice in its container, gives a second picture. |
| #399: PowerPoint only, no HTML | Drop |
| `pgoell-claude-tools` #405, delete the hosted editor | Hold until `pptxkit/editor` replaces it |
| Blattomat's editor | Port ideas, not files. The word `session` is in 42 of its 49 editor files, so the parts depend on each other. Its licence is open (blattwerk #889). |

## Slices

1. **PowerPoint round trip.** Build `apply`, `diff`, import, patch export and `pull`. Text, boxes, pictures and notes are editable. No canvas.
   - Test: a script takes three real decks, changes one title and moves one box in each. In PowerPoint you check for a repair prompt, try Change Layout and Reset, edit one box and save. `pull` must report only that edit, and the ids that the export wrote must still be there.
   - Stop if a week of fixes does not remove a repair prompt or damage to an untouched slide. Then build #399 as planned.
   - If only `pull` fails, by matching fewer than 95% of untouched shapes, drop `pull` and go on. A deck edited in PowerPoint then comes back as a new deck.
2. **Local canvas.** Draw slides, take PNGs, and select, move, resize, type and undo.
   - Test: fix five slides of a real deck on the canvas and five in PowerPoint. Let the agent continue after each. If `pull` was dropped, the PowerPoint half continues on the re-imported deck.
   - If you prefer PowerPoint, stop work on the canvas. The app can still hold the library, slide search and sharing, with PowerPoint as its editor, but then live co-editing goes.
3. **New decks.** Create decks and slides, tables, player, presenter view, video and audio, HTML in and out. The plugin switches over.
   - Test: give two real talks from it.
   - Then Script blocks, once the player works.
4. **App.** Accounts, library, slide search, sharing, co-editing, remote MCP, Google Slides.
5. **Native charts and more builds.**

## Risks

1. The browser and PowerPoint break lines differently, so a slide that looks right on the canvas may overflow in PowerPoint.
2. An editor "like PowerPoint" has no natural end. The tests after slices 1 and 2 are there to stop it early.
3. PowerPoint is already a complete hand editor, and recipients use it. This is the strongest argument against the canvas. Slice 2 tests it directly.

For Deloitte the library plus PowerPoint fits better than a second editor. A later PowerPoint add-in could use the same library. Check the employment contract and IP policy before any work meant for Deloitte.

## How this was made

Fable, Opus, Gemini Neon and Codex each wrote a design from the same [brief](research/engine-design/brief.md), without seeing the others. Gemini then scored the four without names ([verdict](research/engine-design/verdict.md)).

- Base: [Fable](research/engine-design/fable.md).
- From [Opus](research/engine-design/opus.md): the `Host` interface and the canvas against PowerPoint test.
- From [Codex](research/engine-design/codex.md): optional boxes, and a fresh export for sharing.
- From [Gemini](research/engine-design/gemini.md): a loss report on import as well as export.
- Added in the merge: `creationId` matching, and one home per deck.

Gemini's own design was one of the four it scored. It ranked that design last.
