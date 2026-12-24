// PreToolUse push guard for Trening-app: before `git push`, check in seconds that the app's JavaScript parses and
// that the offline-cache version was raised when app files changed (CLAUDE.md house rule, CHECKLIST.md item 8).
// The full suite and checklist still run by CLAUDE.md's rules. Cookbook recipes/claude-code-guard-hooks.md.
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { Script } from 'node:vm';

let cmd = '';
try { cmd = JSON.parse(readFileSync(0, 'utf8') || '{}').tool_input?.command || ''; } catch { process.exit(0); }
if (!/\bgit\b[^\n;&|]*\bpush\b/.test(cmd)) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const sh = (c) => execSync(c, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const errs = [];
const parse = (code, name) => { try { new Script(code, { filename: name }); } catch (e) { errs.push(`${name}: ${e.message}`); } };
parse(readFileSync(`${root}/sw.js`, 'utf8'), 'sw.js');
const html = readFileSync(`${root}/index.html`, 'utf8');
[...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].forEach((m, i) => parse(m[1], `index.html script ${i + 1}`));
try {
  const ver = (s) => (s.match(/training-v\d+/) || [''])[0];
  const changed = sh('git diff --name-only origin/main -- index.html sw.js images fonts qr.js manifest.webmanifest icons').trim();
  if (changed && ver(sh('git show origin/main:sw.js')) === ver(readFileSync(`${root}/sw.js`, 'utf8')))
    errs.push(`app files changed but the offline-cache version (training-vNN) in sw.js was not raised:\n${changed}`);
} catch { /* origin/main missing: run git fetch origin main; the checklist reports it */ }
if (!errs.length) process.exit(0);
process.stderr.write(`Blocked by .claude/hooks/push-guard.mjs:\n${errs.join('\n')}\n`.slice(0, 4000));
process.exit(2);
