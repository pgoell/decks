Read ./grounding/worker.md before anything else.

# Goal

Decide the shape of a presentation engine: a small JavaScript library that agent skills can use on its own, with a hosted app around it. The smallest change that meets the goal today is a design decision plus a first slice to build. Write no product code.

# What the owner asked for

- A PowerPoint-like app. Behind it is a canvas that agents change through MCP or by editing the document natively, while the person edits the same deck by hand.
- A library of presentations. The person searches for whole decks or single slides in their own library, shares them with others, and edits together with others.
- Like their worksheet app Blattomat (repo `blattwerk`), but more sophisticated.
- Probably a small library holds the canvas and the rest. Users, the deck library and sharing sit around it. So the owner's agent skills can make presentations with only the library and no app.
- Probably all JavaScript, for maximum compatibility.
- Import from PowerPoint, Google Slides and HTML, and export to all three.
- Native presentation features.
- Three uses: in the owner's Claude Code plugins with only the library, as a personal hosted app, and maybe later at the owner's employer, a large consultancy that lives in PowerPoint.

# What exists (all under ./grounding)

1. `decks/`: an idea, a settled spec v0 and a long competitor scan, 2026-10-20. App first, React, FastAPI, python-pptx, one JSON document, MCP as the only agent write path. No issue was ever opened and no code exists. The repo has no licence file.
2. `pptxkit/`: a Node library plan, 2026-11-23, and the plugin plan in `plan-issue-399.md`. PowerPoint only, no HTML, no Python, the .pptx itself is the working document, and the hosted editor gets deleted. The code so far is an empty package. Seven issues are open, P2 to P8 roughly as in the plan.
3. `blattwerk/`: parts of the working editor. React, moveable, selecto, ProseMirror, FastAPI, SQLite. The repo has no licence file.
4. `presentations-plugin/`: today's skills. The HTML stage engine, presenter view and local deck editor work today.

These three directions contradict each other: the spec, the pptxkit plan, and today's request. Resolving that is the main job. Treat the scan's facts in `decks/docs/research/report.md` as settled unless you have evidence against one. Do not redo the scan. Any of the plans' decisions may be overturned if you say why.

# Questions your design must answer

1. Should this be built at all, as against extending something that exists (an add-in in PowerPoint, Google Slides with its API, an open source editor, the current plugin)? Give your real judgment.
2. What is the source of truth: typed JSON, the .pptx package, HTML, or something else? What happens on import and re-export to the parts the model does not understand?
3. Where exactly is the library boundary? Name the packages, what each exports, and what runs in plain Node, in a browser, and only with Chromium. How does a skill with only the library make, check, see and hand over a deck? How does a person hand-edit that deck with no app running?
4. How do a person and an agent, and later several of each, change one deck at once? Give the operation or document model, undo, conflicts and locks. The file-only skill path and the hosted app must share it.
5. For each of PowerPoint, Google Slides and HTML: what does import keep, what does export keep, what is lost, and by which route? Be honest about fidelity.
6. Which native presentation features are in the model from day one, and which wait? Cover masters, layouts, notes, transitions, builds, presenter view, charts and tables.
7. How do the deck library, slide-level search, slide reuse across themes, and sharing work?
8. What happens to the decks spec v0, pptxkit and its issues, and Blattomat's editor code? Say keep, change or drop for each.
9. What is the first slice, what test proves it, and which result would make the owner stop?

# How to work

- Check a claim that decides your design by running something small when that is cheap. Say what you ran. Label each other claim as from the grounding, or as a guess.
- Include the core data type and the public API as short TypeScript signatures.
- State the alternatives you considered and why you rejected them.
- State the three biggest risks, and the strongest argument against your own design.
- Plain words, short sentences, 2500 words at most.
- Work only inside this folder. Start no other agents. Publish nothing and contact nobody. Write the design to `./design.md`. Reply with a summary of at most 200 words.
