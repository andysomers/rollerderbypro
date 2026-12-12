// Turns Vitest's json-summary coverage file into Markdown for a GitHub job summary.
// Usage: node scripts/coverage-summary.mjs coverage/<project>/coverage-summary.json
import { readFileSync } from 'node:fs';

const summary = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const metrics = ['lines', 'statements', 'branches', 'functions'];
const fmt = (m) => `${m.pct}% (${m.covered}/${m.total})`;

const files = Object.entries(summary)
  .filter(([name]) => name !== 'total')
  .map(([name, data]) => [name.replace(/^.*?\/src\/app\//, ''), data]);
const untested = files.filter(([, d]) => d.lines.total > 0 && d.lines.covered === 0).length;

const out = [
  '## Frontend coverage',
  '',
  `**Total: ${summary.total.lines.pct}% of lines** (${files.length} files, ${untested} with no coverage)`,
  '',
  '| Metric | Covered |',
  '| --- | --- |',
  ...metrics.map((m) => `| ${m[0].toUpperCase()}${m.slice(1)} | ${fmt(summary.total[m])} |`),
  '',
  '<details><summary>Per file (lowest line coverage first)</summary>',
  '',
  '| File | Lines | Branches | Functions |',
  '| --- | --- | --- | --- |',
  ...files
    .sort((a, b) => a[1].lines.pct - b[1].lines.pct || b[1].lines.total - a[1].lines.total)
    .map(([name, d]) => `| ${name} | ${fmt(d.lines)} | ${fmt(d.branches)} | ${fmt(d.functions)} |`),
  '',
  '</details>',
  '',
];
console.log(out.join('\n'));
