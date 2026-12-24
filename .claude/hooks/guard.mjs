// .claude/hooks/guard.mjs: PreToolUse guard. Exit 2 = blocked (stderr goes to Claude); "ask" = you confirm.
import { readFileSync, existsSync } from 'node:fs';
import { relative } from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const args = input.tool_input || {};
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();

const block = (why) => { process.stderr.write(`Blocked by .claude/hooks/guard.mjs: ${why}\n`); process.exit(2); };
const ask = (why) => {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: {
    hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: why } }));
  process.exit(0);
};

const HARD = [ // never, whoever asks in chat
  [/\bgit\b[^|;&]*\s--no-verify\b/, 'skips git hooks; fix what the hook found instead'],
  [/\bgit\s+push\b[^|;&]*\s(--force(?![-\w])|-f(?=\s|$))/, 'force push rewrites shared history'],
  [/\brm\s+-[a-zA-Z]*[rR][a-zA-Z]*\s+(\/|~\/?|\.\/?|\*)(\s|$)/, 'recursive delete of /, ~, . or *'],
  [/\bsupabase\s+db\s+reset\b[^|;&]*--linked\b/, 'resets the live Supabase database'],
];
const CAREFUL = [ // allowed after you confirm
  [/\bgit\s+(reset\s+--hard|clean\s+-[a-zA-Z]*f|checkout\s+\.|restore\s+\.)/, 'throws away uncommitted work'],
  [/\b(drop\s+(table|schema|database)|truncate\s+table)\b/i, 'deletes data'],
  [/\bsupabase\s+(db\s+push|functions\s+deploy)\b/, 'changes the live project'],
];
const CHECKS = [ // files that are checks, not code (adapt)
  /(^|\/)(eslint|prettier|biome)[\w.]*\.(js|mjs|cjs|json|jsonc)$/, /^\.github\/workflows\//, /^tests\/.*guard/,
  /^\.claude\/(hooks\/|settings\.json$)/, // the guards themselves (Trening-app)
];

const cmd = args.command || '';
for (const [re, why] of HARD) if (re.test(cmd)) block(why);
for (const [re, why] of CAREFUL) if (re.test(cmd)) ask(`${why}: ${cmd.slice(0, 120)}`);

const file = args.file_path || args.notebook_path || '';
if (file) {
  const rel = relative(root, file).replaceAll('\\', '/');
  if (/(^|\/)\.env(\.[\w.-]+)?$/.test(rel) && !rel.endsWith('.example')) block(`${rel} holds secrets; the owner edits it`);
  const freezeFile = `${root}/.claude/freeze.txt`;
  const freeze = existsSync(freezeFile) ? readFileSync(freezeFile, 'utf8').trim() : '';
  if (freeze && (rel.startsWith('..') || !rel.startsWith(freeze))) block(`writes are limited to ${freeze} (.claude/freeze.txt)`);
  if (CHECKS.some((re) => re.test(rel))) ask(`${rel} is a check: fix the code instead, or confirm the check must change`);
}
