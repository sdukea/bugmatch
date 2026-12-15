// Text-first matching: rank known bugs by the customer's own words.
//
// Why not attribute filtering: on 272 real duplicate reports from six public Jira trackers, hard
// filters on component and affected version kept the true bug only 39-46% of the time, while
// ranking by summary words put it in the top 5 in 56% (see reports/Codegeist 2026 research audit.md, §8).
// So words decide the ranking; the component a customer picks is only a soft boost, and the
// affected version is never used to exclude a bug.
//
// Self-contained on purpose (no imports) so it runs under node:test as well as in Forge.

const STOP = new Set(
  ('a an and are as at be but by can cannot could did do does doesnt dont for from get gets got has have how i if in into ' +
    'is it its me my no not of on or our please so that the their then there this to too us was we were what when where ' +
    'which while why will with without would you your after before again also any anymore just only still some since').split(' ')
);

// Light suffix stripping so "exports"/"exporting"/"exported" meet. Deliberately crude: it only has to
// make the same word agree with itself, not produce real stems.
function stem(t) {
  if (t.length <= 4) return t;
  if (t.endsWith('ies')) return `${t.slice(0, -3)}y`;
  if (t.endsWith('ing') && t.length > 5) return t.slice(0, -3);
  if (t.endsWith('ed') && t.length > 4) return t.slice(0, -2);
  if (t.endsWith('es') && t.length > 4) return t.slice(0, -2);
  if (t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

export function tokenize(text) {
  return (String(text || '').toLowerCase().match(/[a-z0-9]+/g) || [])
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map(stem);
}

// Attributes the customer can be asked about. Components come from the native field or from
// comp-* labels, so team-managed spaces without components still work.
export function bugAttributes(issue) {
  const f = issue.fields || {};
  const labels = f.labels || [];
  const fromLabels = (prefix) => labels.filter((l) => l.startsWith(prefix)).map((l) => l.slice(prefix.length));
  return {
    component: [...new Set([...(f.components || []).map((c) => c.name), ...fromLabels('comp-')])],
  };
}

export const DEFAULTS = {
  limit: 3, // suggestions shown to the customer
  minCoverage: 0.3, // share of the query's weight a bug must match before it is shown at all
  componentBoost: 0.15, // soft boost, as a share of the query's total weight
  minQueryTokens: 2, // below this the text says too little to search on
};

// candidates: [{ key, text, attrs: { component: [] } }]
// Returns every candidate with a score, best first. coverage = matched weight / query weight (0..1).
export function rankCandidates(candidates, query, { component = null, componentBoost = DEFAULTS.componentBoost } = {}) {
  const q = [...new Set(tokenize(query))];
  const docs = candidates.map((c) => new Set(tokenize(c.text)));
  const n = candidates.length;
  const df = new Map();
  for (const d of docs) for (const t of d) df.set(t, (df.get(t) || 0) + 1);
  // A query word no bug uses still counts against coverage, at the weight of the rarest word.
  const idf = (t) => Math.log((n + 1) / (df.get(t) || 1));
  const total = q.reduce((s, t) => s + idf(t), 0);
  return candidates
    .map((c, i) => {
      const matched = q.filter((t) => docs[i].has(t));
      const text = matched.reduce((s, t) => s + idf(t), 0);
      const componentMatch = Boolean(component && (c.attrs?.component || []).includes(component));
      const coverage = total > 0 ? text / total : 0;
      return { candidate: c, coverage, componentMatch, score: coverage + (componentMatch ? componentBoost : 0), matched };
    })
    .sort((a, b) => b.score - a.score || b.coverage - a.coverage);
}

// What the panel shows: at most `limit` bugs whose words cover enough of the query.
export function suggest(candidates, query, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  if (tokenize(query).length < o.minQueryTokens || candidates.length === 0) return { status: 'too-short', results: [] };
  const results = rankCandidates(candidates, query, o).filter((r) => r.coverage >= o.minCoverage).slice(0, o.limit);
  return { status: results.length ? 'suggestions' : 'none', results };
}

// One optional follow-up question: only when the suggestions span more than one component,
// so picking one actually reorders them. Returns the components in suggestion order.
export function componentChoices(results) {
  const seen = [];
  for (const r of results) for (const c of r.candidate.attrs?.component || []) if (!seen.includes(c)) seen.push(c);
  return seen.length > 1 ? seen : [];
}
