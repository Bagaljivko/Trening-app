# Handoff: Training log (Trening-app)

Read this first, then `CLAUDE.md` (project rules) and `CHECKLIST.md` (what must pass before main).

## Saving GitHub minutes and Claude credits

Other developers and their Claude: follow these Cookbook pieces (github.com/Bagaljivko/Cookbook). Read them there;
they are not copied here.

- GitHub minutes: `recipes/spend-fewer-github-minutes.md`. The full test suite runs locally before every push;
  GitHub runs it once per change (`.github/workflows/tests.yml`).
- Claude credits: `rules/save-credits.md`. Use the cheapest model that fits, use subagents for broad searches,
  don't re-read files, and suggest `/compact` between phases. The agents in `.claude/agents/` have a `model:` line.
- Ponytail on `ultra` in every session (set up in `.claude/settings.json`).
- End-of-session Cookbook give-back on the cheapest model: a `haiku` subagent writes it, and the Cookbook's
  `inbox.md` is the fallback for anything it can't place (see the Cookbook block in `CLAUDE.md`).
- `rules/think-before-coding.md`: grill the owner before a new project or a bigger change.

## Guards

`.claude/hooks/guard.mjs` blocks force pushes, skipped git hooks and secret files, and asks before work is thrown
away or a check (workflow, the guards themselves) is changed. `.claude/hooks/push-guard.mjs` blocks a `git push`
when the app's JavaScript doesn't parse or app files changed without a new `training-vNN`. Both follow the Cookbook's
`recipes/claude-code-guard-hooks.md`; they are a seatbelt, not a replacement for the test suite and `CHECKLIST.md`.
