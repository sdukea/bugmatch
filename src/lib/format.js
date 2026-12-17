// Pure helpers shared by the portal, the agent panel, triggers and Rovo actions.
// No Forge imports, so they run under node:test.

export const DEFAULT_SETTINGS = {
  devProject: 'TD', // Jira space that holds the engineering bugs
  supportProject: 'ENGS', // JSM space whose portal customers use
  bugFilter: '', // optional extra JQL, e.g. "issuetype = Bug" or "labels = customer-visible"
  recentFixDays: 30, // fixed bugs stay matchable this long, so late reporters still find them
  linkType: 'Relates',
  customerTitleField: 'summary', // 'summary', or a text custom field id that holds a customer-safe title
  notifyOnRelease: true,
};

export function normaliseSettings(input = {}) {
  const s = { ...DEFAULT_SETTINGS, ...input };
  const key = (v) => String(v || '').trim().toUpperCase();
  return {
    devProject: key(s.devProject),
    supportProject: key(s.supportProject),
    bugFilter: String(s.bugFilter || '').trim(),
    recentFixDays: Math.max(0, Math.min(365, Math.round(Number(s.recentFixDays) || 0))),
    linkType: String(s.linkType || DEFAULT_SETTINGS.linkType).trim(),
    customerTitleField: String(s.customerTitleField || 'summary').trim(),
    notifyOnRelease: s.notifyOnRelease !== false,
  };
}

export function validateSettings(s) {
  const errors = [];
  const keyRe = /^[A-Z][A-Z0-9_]{0,19}$/;
  if (!keyRe.test(s.devProject)) errors.push('Engineering space key looks wrong.');
  if (!keyRe.test(s.supportProject)) errors.push('Support space key looks wrong.');
  if (s.devProject === s.supportProject) errors.push('Engineering and support spaces must differ.');
  if (/\b(order\s+by)\b/i.test(s.bugFilter)) errors.push('Leave ORDER BY out of the bug filter.');
  if (!/^(summary|customfield_\d+)$/.test(s.customerTitleField)) errors.push('Customer title must be the summary or a custom field.');
  return errors;
}

// Open bugs, plus bugs fixed recently. Customers keep hitting a bug until they upgrade.
export function candidateJql(s) {
  const recent = s.recentFixDays > 0 ? ` OR resolved >= -${s.recentFixDays}d` : '';
  const extra = s.bugFilter ? ` AND (${s.bugFilter})` : '';
  return `project = "${s.devProject}"${extra} AND (statusCategory != Done${recent}) ORDER BY updated DESC`;
}

// The only bug title a customer may see. With a custom field configured, bugs without a value are
// not shown to customers at all, so nothing internal leaks by accident.
export function customerTitle(fields, s) {
  if (s.customerTitleField === 'summary') return fields.summary || null;
  const v = fields[s.customerTitleField];
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

export function fixVersionOf(fields) {
  const versions = fields.fixVersions || [];
  // Earliest unreleased version is the promise; otherwise the latest released one.
  const open = versions.filter((v) => !v.released).sort((a, b) => String(a.releaseDate || '9999').localeCompare(String(b.releaseDate || '9999')));
  const done = versions.filter((v) => v.released).sort((a, b) => String(b.releaseDate || '').localeCompare(String(a.releaseDate || '')));
  const v = open[0] || done[0];
  return v ? { id: v.id, name: v.name, released: Boolean(v.released), releaseDate: v.releaseDate || null } : null;
}

export function fixText(bug) {
  const v = bug.fixVersion;
  if (v?.released) return `Fixed in ${v.name}`;
  if (v) return `Fix planned for ${v.name}${v.releaseDate ? ` (${formatDate(v.releaseDate)})` : ''}`;
  if (bug.statusCategory === 'done') return 'Fixed';
  if (bug.statusCategory === 'indeterminate') return 'Being worked on';
  return 'Not scheduled yet';
}

// The status shown next to a bug. Once its fix version has shipped, customers care about that,
// not about whether engineering has closed the ticket yet.
export function statusLabel(bug) {
  return bug.fixVersion?.released ? 'Fix released' : bug.status;
}

export function statusTone(bug) {
  if (bug.fixVersion?.released || bug.statusCategory === 'done') return 'success';
  return bug.statusCategory === 'indeterminate' ? 'inprogress' : 'default';
}

export function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function waitingText(n) {
  if (n === null || n === undefined) return null;
  if (n === 0) return 'No other customers have reported this yet.';
  return `${n} other ${n === 1 ? 'customer has' : 'customers have'} reported this.`;
}

// Requests waiting on a bug, other than the one being asked about.
export function othersWaiting(keys, requestKey) {
  return requestKey ? keys.filter((k) => k !== requestKey) : keys;
}

export function releaseComment(title, versionName) {
  const what = title ? `the fix for "${title}"` : 'the fix for the problem you reported';
  return `Good news: ${what} shipped in version ${versionName}. Update to ${versionName} to get it. If you still see the problem after updating, reply here and we'll take another look.`;
}

// Keys of linked issues in a given project, from an issue's issuelinks.
export function linkedKeys(issuelinks, projectKey) {
  const prefix = `${projectKey}-`;
  return [...new Set((issuelinks || []).map((l) => (l.outwardIssue || l.inwardIssue)?.key).filter((k) => k && k.startsWith(prefix)))];
}

// Group waiting requests by customer organisation for the engineering view.
export const NO_ORG = 'No organisation';

export function groupByOrganisation(requests) {
  const groups = new Map();
  for (const r of requests) {
    const orgs = r.organisations?.length ? r.organisations : [NO_ORG];
    for (const o of orgs) {
      if (!groups.has(o)) groups.set(o, []);
      groups.get(o).push(r);
    }
  }
  return [...groups.entries()]
    .map(([organisation, items]) => ({ organisation, count: items.length, requests: items }))
    .sort((a, b) => (a.organisation === NO_ORG) - (b.organisation === NO_ORG)
      || b.count - a.count || a.organisation.localeCompare(b.organisation));
}

// Words the customer's description shares with the bug, for the agent's "why it matched" line.
export function sharedWords(tokenize, a, b) {
  const tb = new Set(tokenize(b));
  return [...new Set(tokenize(a).filter((t) => tb.has(t)))];
}
