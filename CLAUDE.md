# Training log (Trening-app)

A single-file PWA (`index.html` + `sw.js`), served by GitHub Pages from `main`.

## Before every merge to main
Run the release checklist in `CHECKLIST.md` and only merge if every item passes:

```bash
git fetch origin main
```

```bash
node tests/checklist.js
```

If an item fails, fix it and run the checklist again. If it can't be fixed safely, don't merge;
stop and explain what's wrong. After merging, confirm the GitHub Pages deployment succeeded and
report the checklist results (one line per item).

## House rules
- Never change or lose saved data (history, settings, logs). No resets, no migrations without a safety copy.
- When app files change, raise the offline-cache version (`training-vNN`) in `sw.js` and `index.html`.
- Pictures are generated: edit `tools/make_images.py`, run `python3 tools/make_images.py`; static images must stay byte-identical unless a drawing is meant to change.
- Texts: write English in the code and add the Serbian version to the `SR` dictionary.
- Check new screens at 320/375/430 px, light and dark, in English and Serbian.

## Cookbook (my reusable recipes and house rules)

Cookbook: github.com/Bagaljivko/Cookbook. Follow its PRINCIPLES.md and every file in its rules/ folder.
Cookbook last read: never

- First time: read INDEX.md, PRINCIPLES.md and every rules/ file, then set "Cookbook last read" to the newest
  CHANGELOG.md entry (date · name).
- Session start and after compaction: read only the CHANGELOG.md entries above that one. Open only the files they
  name that matter for this project, then update the line.
- Before building something, search, don't browse: grep INDEX.md and the "**Keywords:**" lines in agents/,
  recipes/, snippets/ and learnings/. Read only the first ~12 lines of the best match (In short, Use when / Skip if),
  then only the `## ` section you need. Never read a whole folder. Open claude-code/ only for testing, safety, speed
  or credits.
- Nothing found: add a line to wanted.md (date · project · what) and commit it, then build.
- Read starter/ only when creating a new project: start from the closest app in starter/blueprints.md.
- Give back in the same session (TEMPLATE.md; INDEX.md and CHANGELOG.md lines; agents/cookbook-keeper.md; commit to
  main; no secrets or personal data; update an entry rather than duplicate it):
  - It works: code to snippets/ (our own code only), how-to to recipes/, lessons to learnings/; remove your
    wanted.md line. A good idea for later is one line in ideas.md.
  - An entry you used failed or needed a fix: correct that entry. Put what failed under Gotchas, make its steps
    and code the way that works, and fix its top lines so the next project starts the right way.
