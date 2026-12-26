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
Cookbook last read: 2026-12-24 · CLAUDE-SNIPPET guards (owner's standard)

- **First, before building anything** (feature, screen, script, test, new app): use what we already have.
  1. In the Cookbook: `git pull`, then `node scripts/find.mjs <words from the request>` (under a second). It ranks every
     piece. Read the top ~12 lines of the best match, then only the `## ` section you need; never a whole folder.
  2. Bigger than one small piece, or a new app: run the code-recycler agent (master: agents/code-recycler.md) with my
     request. It names the finished code to copy and the few things to change. Copy those lines, don't retype them;
     change only what it lists, build only what is missing. This project's own rules on what may be copied win.
     This is the owner's standing OK for those runs.
  3. Nothing found: add a line to wanted.md (date · project · what), push it, then build.
- Every session, also after compaction: follow me/CLAUDE.md (who I am and how I work, ~35 lines). Open the other
  me/ files only when its table says so.
- Every session, first, also after compaction: Ponytail on `ultra` (owner's rule). If the session-start message
  doesn't say "PONYTAIL MODE ACTIVE — level: ultra", run the `ponytail:ponytail` skill with `ultra`. Not installed:
  add the Ponytail lines from the Cookbook's starter/claude-settings.json to .claude/settings.json, run
  `claude plugin marketplace add DietrichGebert/ponytail` and `claude plugin install ponytail@ponytail --scope project`,
  then the skill. Our test rules stay above it: less code never means a skipped or weakened test.
- Every session: rules/think-before-coding.md. Don't guess (two readings: show both), change only what the task
  needs, prove it with a check. Grill me (question rounds, each with a recommended answer) before the first code
  of a new project and before any bigger change; small fixes skip it.
- Guards (owner's standard, every app): a rule can be ignored, a guard can't. Install the Cookbook's
  recipes/claude-code-guard-hooks.md (no force push, no secrets, no live database reset, ask before work is thrown
  away) plus a push guard that runs its own checks if it has a check script, and copy starter/cookbook-guard.mjs
  unchanged to .claude/hooks/ (entry: starter/claude-settings.json). Test each once; if hooks don't run there, say so.
- Websites (landing pages, marketing sites; not app screens): always build with a design skill, MotionSites Web
  Builder first (owner's standing OK). Install, scan and media rules: the Cookbook's recipes/web-design-ideas.md.

- First time: read PRINCIPLES.md and every rules/ file (search INDEX.md when needed, don't read it whole), then set "Cookbook last read" to the newest
  CHANGELOG.md entry (date · name).
- Session start and after compaction: read only the CHANGELOG.md entries above that one. Open only the files they
  name that matter for this project, then update the line. If one names an agent this project has a copy of in
  .claude/agents/, re-copy it from the Cookbook.
- Agents: the Cookbook's agents/ holds the one master copy. Copy it into .claude/agents/ unchanged, never keep a
  private better copy: share what you improved, as below.
- End of every session: ask "did we learn anything worth keeping?" (about the work, and about me) and tell me in one
  line what you're sending. Share it the same session, straight to the Cookbook's main. **Only add; never change,
  remove or reorder what is there** (a guard checks it). You write each lesson as a short exact line; a subagent on
  the cheapest model (Agent tool, model `haiku`) may do the typing. No secrets or personal data.
  - A piece you used: a line in its "## Field notes" (date · project · worked | partly | failed: what happened; good
    when X, for Y do Z) and one in usage.md (date · project · path · helped | partly | failed | not needed).
  - You found a better way, or the piece was wrong: keep the old way and add yours next to it, as TEMPLATE.md's
    "Better way" shows: new, old, why it is better, when the old one still fits.
  - Something new that works: a new file (code we wrote to snippets/, how-to to recipes/, lessons to learnings/;
    TEMPLATE.md) with its INDEX.md and CHANGELOG.md lines. A good idea for later: a line in ideas.md.
  - Doesn't fit anywhere, or is about me: a line at the end of inbox.md (date · project · lesson). It gets sorted later.
  - Then `node scripts/check.mjs`, commit, `git pull --rebase origin main`, and push as a separate command. If two
    apps wrote in the same place, keep both. Changing or removing something: a claude/ branch and a pull request.
