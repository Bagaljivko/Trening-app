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

## Working alongside other Claudes (required)

Other Claude sessions, on other accounts, work in this repo at the same time.
- Before writing any code, find or create a GitHub issue for the work. If it is already assigned or labeled "in-progress" by someone else, do not touch it: pick other work or ask your human.
- Claim it: assign it to your account, add the "in-progress" label, and comment "Claimed by <account> on <date>: <one-line plan>".
- Within the first few minutes, open a draft PR from your own branch named claude/<issue-number>-<short-name>, linked to the issue. Never commit straight to main.
- Before starting and before every push, check the other open PRs. If one changes the same files, stop and comment on both PRs before going on.
- When done or stopping: merge through the PR, or remove the label and comment where you left off.
- Main only changes through a PR with passing tests.

## House rules
- Never change or lose saved data (history, settings, logs). No resets, no migrations without a safety copy.
- When app files change, raise the offline-cache version (`training-vNN`) in `sw.js` and `index.html`.
- Pictures are generated: edit `tools/make_images.py`, run `python3 tools/make_images.py`; static images must stay byte-identical unless a drawing is meant to change.
- Texts: write English in the code and add the Serbian version to the `SR` dictionary.
- Check new screens at 320/375/430 px, light and dark, in English and Serbian.

## Cookbook (my reusable recipes and house rules)

Cookbook: github.com/Bagaljivko/Cookbook. Follow its PRINCIPLES.md and every file in its rules/ folder.
Cookbook last read: never

- Every session, also after compaction: follow me/CLAUDE.md (who I am and how I work, ~35 lines). Open the other
  me/ files only when its table says so.
- First time: read INDEX.md, PRINCIPLES.md and every rules/ file, then set "Cookbook last read" to the newest
  CHANGELOG.md entry (date · name).
- Session start and after compaction: read only the CHANGELOG.md entries above that one. Open only the files they
  name that matter for this project, then update the line. If one names an agent this project has a copy of in
  .claude/agents/, re-copy it from the Cookbook.
- In doubt, or before building something: search INDEX.md first, don't browse. grep it and the "**Keywords:**" lines;
  each INDEX line shows the stack (any, web, pwa, mobile, backend) and status (proven, or exp for experimental).
  Read only the first ~12 lines of the best match, then only the `## ` section you need. Never read a whole folder.
- Nothing found: add a line to wanted.md (date · project · what) and commit it, then build.
- Read starter/ only when creating a new project: start from the closest app in starter/blueprints.md.
- Agents: the Cookbook's agents/ holds the one master copy. Copy it into .claude/agents/ unchanged; improve the
  master in the Cookbook, never a private copy.
- A piece shaped your work: add one line to usage.md (date · project · path · helped | partly | failed | not needed).
- End of every session: ask "did we learn anything worth keeping?" (about the work, and about me for me/), tell me in one line what you're sending, and give
  it back in the same session (TEMPLATE.md; INDEX.md and CHANGELOG.md lines; agents/cookbook-keeper.md; commit to
  main; no secrets or personal data; update a piece rather than duplicate it):
  - It works: code to snippets/ (our own code only), how-to to recipes/, lessons to learnings/; remove your
    wanted.md line. A good idea for later is one line in ideas.md.
  - A piece you used: add a line to its "## Field notes" (date · project · worked | partly | failed: what happened;
    good when X, for Y do Z).
  - It failed or needed a fix: also correct the piece itself. Put what failed under Gotchas, make its steps and code
    the way that works, and fix its top lines so the next project starts the right way.
  - You improved an agent: change the master in the Cookbook's agents/, then re-copy it here.
