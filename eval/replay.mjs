// Replays real duplicate reports from public Jira trackers against the engine.
// Usage: node eval/replay.mjs <cases.json> [minCoverage] [componentBoost]
// cases.json is exported from six public Jira trackers by the research scripts; it is not committed (about 10 MB).
import { readFileSync } from 'node:fs';
import { rankCandidates, suggest } from '../src/lib/engine.js';

const [file, minCov = '0.35', boost = '0.15'] = process.argv.slice(2);
const data = JSON.parse(readFileSync(file, 'utf8'));
const opts = { minCoverage: Number(minCov), componentBoost: Number(boost) };
let n = 0, top1 = 0, top3 = 0, top5 = 0, shown = 0, shownHit = 0, negN = 0, negShown = 0;
const per = [];
for (const [proj, { bugs, cases, negs }] of Object.entries(data)) {
  const cand = (pool) => pool.map((i) => ({ key: String(i), text: bugs[i].s, attrs: { component: bugs[i].comp } }));
  let p3 = 0;
  for (const c of cases) {
    const ranked = rankCandidates(cand(c.pool), c.q, { component: c.comp, componentBoost: opts.componentBoost });
    const r = ranked.findIndex((x) => x.candidate.key === String(c.orig)) + 1;
    n++; if (r === 1) top1++; if (r && r <= 3) { top3++; p3++; } if (r && r <= 5) top5++;
    const s = suggest(cand(c.pool), c.q, { ...opts, component: c.comp });
    if (s.results.length) { shown++; if (s.results.some((x) => x.candidate.key === String(c.orig))) shownHit++; }
  }
  for (const g of negs) { negN++; if (suggest(cand(g.pool), g.q, { ...opts, component: g.comp }).results.length) negShown++; }
  per.push(`${proj} ${cases.length ? Math.round((100 * p3) / cases.length) : '-'}%`);
}
const pc = (a, b) => `${Math.round((100 * a) / b)}%`;
console.log(`minCoverage=${opts.minCoverage} boost=${opts.componentBoost} | ${n} duplicates: top1 ${pc(top1, n)}, top3 ${pc(top3, n)}, top5 ${pc(top5, n)} | panel shows suggestions ${pc(shown, n)}, right bug among the 3 shown ${pc(shownHit, n)} | non-duplicates shown something ${pc(negShown, negN)} of ${negN}`);
console.log('  top3 by project:', per.join(', '));
