import Resolver from '@forge/resolver';
import { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { suggest, componentChoices, tokenize } from './lib/engine';
import { normaliseSettings, validateSettings, linkedKeys, groupByOrganisation, sharedWords, releaseComment, candidateJql, fixText, othersWaiting } from './lib/format';
import {
  getSettings, saveSettings, jira, httpError, search, loadCandidates, bugView, publicBugView, getIssue,
  linkedRequestKeys, countOthers, linkRequestToBug, publicComment, readPanelProperty, organisationsField, serviceDeskFor, customerOrganisations,
} from './lib/jira';

// ---------- activity log (shown on the admin page) ----------
const LOG_KEY = 'activity';
async function log(event, ok, detail) {
  const entries = (await kvs.get(LOG_KEY)) || [];
  entries.unshift({ at: new Date().toISOString(), event, ok, detail: String(detail).slice(0, 400) });
  await kvs.set(LOG_KEY, entries.slice(0, 80));
}

const resolver = new Resolver();

// ---------- customer portal ----------

// The create panel renders on every portal of the site; it only works on the configured support space.
resolver.define('portalConfig', async ({ context }) => {
  const s = await getSettings();
  const deskId = await kvs.get('supportDeskId');
  const ext = context?.extension || {};
  const portalId = ext.portal?.id ?? ext.portalId ?? ext.request?.portalId ?? null;
  const enabled = !deskId || portalId === null || String(portalId) === String(deskId);
  return { enabled, supportProject: s.supportProject };
});

// Text-first matching from the portal, over a space the customer cannot see (asApp).
resolver.define('suggest', async ({ payload }) => {
  const text = String(payload?.text || '').slice(0, 500);
  const component = payload?.component || null;
  try {
    const s = await getSettings();
    const all = (await loadCandidates('app', s)).filter((c) => c.title); // only bugs with a customer-safe title
    const found = suggest(all, text, { component });
    const results = await Promise.all(found.results.map(async (r) => ({
      ...publicBugView(bugView(r.candidate.key, r.candidate.fields, s, await countOthers('app', r.candidate.key, s))),
      coverage: Number(r.coverage.toFixed(2)),
    })));
    return { status: found.status, total: all.length, results, choices: component ? [] : componentChoices(found.results) };
  } catch (e) {
    await log('Portal match failed', false, e.message);
    return { status: 'error' };
  }
});

// Customer-facing fix status on the request page. The link is read server-side from the request
// itself, so a customer only ever sees the bug their own request is linked to.
resolver.define('linkStatus', async ({ context }) => {
  const requestKey = context?.extension?.request?.key;
  if (!requestKey) return { state: 'error' };
  const s = await getSettings();
  const req = await getIssue('app', requestKey, ['issuelinks']);
  if (!req.ok) return { state: 'error' };
  const bugKey = linkedKeys(req.body.fields.issuelinks, s.devProject)[0];
  if (!bugKey) return { state: 'none' };
  const fields = ['summary', 'status', 'fixVersions'];
  if (s.customerTitleField !== 'summary') fields.push(s.customerTitleField);
  const bug = await getIssue('app', bugKey, fields);
  if (!bug.ok) return { state: 'error' };
  const view = publicBugView(bugView(bugKey, bug.body.fields, s, await countOthers('app', bugKey, s, requestKey)));
  return { state: 'linked', bug: { ...view, fixText: fixText(view) }, notify: s.notifyOnRelease };
});

// ---------- agent panel (Jira issue view, runs as the agent) ----------

resolver.define('agentPanel', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  const projectKey = context?.extension?.project?.key || issueKey?.split('-')[0];
  const s = await getSettings();
  try {
    if (projectKey === s.supportProject) return { mode: 'request', ...(await requestView(issueKey, s)) };
    if (projectKey === s.devProject) return { mode: 'bug', ...(await bugWaitingView(issueKey, s)) };
    return { mode: 'none', devProject: s.devProject, supportProject: s.supportProject };
  } catch (e) {
    return { mode: 'error', message: e.message };
  }
});

async function requestView(requestKey, s) {
  const req = await getIssue('user', requestKey, ['summary', 'issuelinks']);
  if (!req.ok) throw new Error(`Couldn't read ${requestKey} (${httpError(req)})`);
  const prop = await readPanelProperty('user', requestKey);
  const bugKeys = linkedKeys(req.body.fields.issuelinks, s.devProject);
  const fields = ['summary', 'status', 'fixVersions'];
  if (s.customerTitleField !== 'summary') fields.push(s.customerTitleField);
  const linked = [];
  for (const key of bugKeys) {
    const b = await getIssue('user', key, fields);
    if (!b.ok) continue;
    const v = bugView(key, b.body.fields, s, await countOthers('user', key, s, requestKey));
    linked.push({ ...v, fixText: fixText(v), viaBugMatch: prop?.matchedBug === key, shared: prop?.description ? sharedWords(tokenize, prop.description, b.body.fields.summary) : [] });
  }
  let suggestions = [];
  if (!linked.length) {
    const query = [req.body.fields.summary, prop?.description].filter(Boolean).join(' ');
    const found = suggest(await loadCandidates('user', s), query, { minCoverage: 0.2, limit: 3 });
    suggestions = found.results.map((r) => {
      const v = bugView(r.candidate.key, r.candidate.fields, s);
      return { ...v, fixText: fixText(v), coverage: Number(r.coverage.toFixed(2)), shared: r.matched };
    });
  }
  return { requestKey, customerWords: prop?.description || null, customerSaidNone: prop && prop.description && !prop.matchedBug, linked, suggestions };
}

async function bugWaitingView(bugKey, s) {
  const keys = (await linkedRequestKeys('user', bugKey, s)) || [];
  const b = await getIssue('user', bugKey, ['summary', 'status', 'fixVersions']);
  const bug = b.ok ? bugView(bugKey, b.body.fields, s, keys.length) : null;
  if (!keys.length) return { bug: bug && { ...bug, fixText: fixText(bug) }, total: 0, groups: [] };
  const orgField = await organisationsField();
  const fields = ['summary', 'reporter', 'status', 'created'].concat(orgField ? [orgField] : []);
  const issues = await search('user', `key in (${keys.map((k) => `"${k}"`).join(',')}) ORDER BY created ASC`, fields, 200);
  const requests = issues.map((i) => ({
    key: i.key,
    summary: i.fields.summary,
    reporter: i.fields.reporter?.displayName || 'Unknown',
    status: i.fields.status?.name,
    created: i.fields.created?.slice(0, 10),
    accountId: i.fields.reporter?.accountId,
    organisations: orgField ? (i.fields[orgField] || []).map((o) => o.name) : [],
  }));
  if (requests.some((r) => !r.organisations.length)) {
    const members = await customerOrganisations('user', s);
    for (const r of requests) if (!r.organisations.length) r.organisations = members.get(r.accountId) || [];
  }
  return { bug: bug && { ...bug, fixText: fixText(bug) }, total: requests.length, groups: groupByOrganisation(requests) };
}

resolver.define('agentLink', async ({ payload, context }) => {
  const requestKey = context?.extension?.issue?.key;
  const bugKey = String(payload?.bugKey || '');
  const s = await getSettings();
  if (!requestKey || !bugKey.startsWith(`${s.devProject}-`)) return { ok: false, detail: 'Not a bug in the engineering space' };
  const r = await linkRequestToBug('user', requestKey, bugKey, s);
  await log('Agent linked request', r.ok, `${requestKey} -> ${bugKey}: ${r.detail || (r.already ? 'already linked' : 'linked')}`);
  return r;
});

// ---------- admin ----------

resolver.define('getSettings', async () => getSettings());

resolver.define('saveSettings', async ({ payload }) => {
  const s = normaliseSettings(payload);
  const errors = validateSettings(s);
  if (errors.length) return { ok: false, errors };
  await saveSettings(s);
  const desk = await serviceDeskFor(s.supportProject);
  await kvs.set('supportDeskId', desk ? String(desk.id) : null);
  await log('Settings saved', true, `${s.supportProject} -> ${s.devProject}; filter: ${s.bugFilter || 'none'}; title: ${s.customerTitleField}`);
  return { ok: true, settings: s };
});

// Checks a judge or admin can read at a glance: is everything Bug Match needs in place?
resolver.define('healthCheck', async () => {
  const s = await getSettings();
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok, detail });
  const dev = await jira('app', route`/rest/api/3/project/${s.devProject}`);
  add(`Engineering space ${s.devProject}`, dev.ok, dev.ok ? dev.body.name : httpError(dev));
  const desk = await serviceDeskFor(s.supportProject);
  add(`JSM support space ${s.supportProject}`, Boolean(desk), desk ? `${desk.projectName} (portal ${desk.id})` : 'Not found. Jira Service Management is needed, with a service space using this key.');
  if (desk) await kvs.set('supportDeskId', String(desk.id));
  const types = await jira('app', route`/rest/api/3/issueLinkType`);
  const hasType = types.ok && (types.body.issueLinkTypes || []).some((t) => t.name === s.linkType);
  add(`Link type "${s.linkType}"`, hasType, hasType ? 'Available' : 'Not found on this site');
  if (dev.ok) {
    try {
      const c = await loadCandidates('app', s);
      const titled = c.filter((x) => x.title).length;
      add('Known bugs to match', c.length > 0, `${c.length} open or recently fixed bugs; ${titled} have a customer-safe title. JQL: ${candidateJql(s)}`);
    } catch (e) {
      add('Known bugs to match', false, e.message);
    }
  }
  return checks;
});

resolver.define('textFields', async () => {
  const r = await jira('app', route`/rest/api/3/field`);
  if (!r.ok) return [];
  return r.body
    .filter((f) => f.custom && f.schema?.type === 'string' && /textfield|textarea/.test(f.schema?.custom || ''))
    .map((f) => ({ id: f.id, name: f.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
});

// Demo reset: forget which customers were told about which release, and which requests were linked,
// so a version can be released again on camera.
resolver.define('resetMarkers', async () => {
  let removed = 0;
  for (const prefix of ['notified:', 'linked:']) {
    let cursor;
    do {
      let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
      if (cursor) q = q.cursor(cursor);
      const page = await q.getMany();
      for (const r of page.results) { await kvs.delete(r.key); removed++; }
      cursor = page.nextCursor;
    } while (cursor);
  }
  await log('Demo markers reset', true, `${removed} markers removed`);
  return removed;
});

resolver.define('getLog', async () => (await kvs.get(LOG_KEY)) || []);
resolver.define('clearLog', async () => { await kvs.delete(LOG_KEY); return true; });
resolver.define('logEntry', async ({ payload }) => { await log(payload.event, payload.ok, payload.detail); return true; });

export const handler = resolver.getDefinitions();

// ---------- triggers ----------

// A request created through the portal panel carries the customer's pick: link it to the bug.
export async function onRequest(event) {
  const issue = event.issue;
  const s = await getSettings();
  if (!issue?.key?.startsWith(`${s.supportProject}-`)) return;
  const prop = await readPanelProperty('app', issue.key);
  const bugKey = prop?.matchedBug;
  if (!bugKey || !String(bugKey).startsWith(`${s.devProject}-`)) return;
  if (await kvs.get(`linked:${issue.key}`)) return;
  const r = await linkRequestToBug('app', issue.key, bugKey, s);
  if (r.ok) await kvs.set(`linked:${issue.key}`, bugKey);
  if (!r.already) await log('Request linked from portal', r.ok, `${issue.key} -> ${bugKey}${r.ok ? '' : `: ${r.detail}`}`);
}

// A version ships: tell every customer whose request is linked to a bug fixed in it, once.
export async function onRelease(event) {
  const s = await getSettings();
  if (!s.notifyOnRelease) return;
  const version = event.version || event.payload?.version || {};
  if (!version.id) { await log('Release notice', false, 'No version in event'); return; }
  const fields = ['issuelinks', 'summary'];
  if (s.customerTitleField !== 'summary') fields.push(s.customerTitleField);
  let bugs;
  try {
    bugs = await search('app', `project = "${s.devProject}" AND fixVersion = ${Number(version.id)}`, fields, 500);
  } catch (e) {
    await log('Release notice', false, e.message);
    return;
  }
  let notified = 0, skipped = 0, failed = 0;
  for (const bug of bugs) {
    const title = s.customerTitleField === 'summary' ? bug.fields.summary : bug.fields[s.customerTitleField] || null;
    for (const requestKey of linkedKeys(bug.fields.issuelinks, s.supportProject)) {
      const marker = `notified:${version.id}:${requestKey}`;
      if (await kvs.get(marker)) { skipped++; continue; }
      const c = await publicComment(requestKey, releaseComment(title, version.name));
      if (c.ok) { notified++; await kvs.set(marker, true); } else { failed++; await log('Release notice', false, `${requestKey}: ${httpError(c)}`); }
    }
  }
  await log('Release notice', failed === 0, `${version.name}: ${notified} customers told, ${skipped} already told, ${failed} failed (${bugs.length} bugs)`);
}

// ---------- Rovo actions (also exposed as MCP tools); they run as the calling user ----------

export async function findKnownBug(payload) {
  const description = String(payload?.description || '').trim();
  if (!description) return { error: 'Give a short description of the problem.' };
  const s = await getSettings();
  const found = suggest(await loadCandidates('user', s), description, { minCoverage: 0.2, limit: 5 });
  if (!found.results.length) return { matches: [], note: `No known bug in ${s.devProject} matches. It may be new.` };
  const matches = [];
  for (const r of found.results) {
    const v = bugView(r.candidate.key, r.candidate.fields, s, await countOthers('user', r.candidate.key, s));
    matches.push({ key: v.key, summary: v.summary, status: v.status, fix: fixText(v), customersWaiting: v.others, matchStrength: Number(r.coverage.toFixed(2)), matchedWords: r.matched });
  }
  return { matches, note: 'matchStrength is the share of the description\'s weighted words found in the bug summary (0 to 1). Confirm with a person before linking.' };
}

export async function getFixStatus(payload) {
  const s = await getSettings();
  const key = String(payload?.issueKey || payload?.context?.jira?.issueKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) return { error: 'Give an issue key such as TD-12 or ENGS-40.' };
  let bugKey = key;
  if (key.startsWith(`${s.supportProject}-`)) {
    const req = await getIssue('user', key, ['issuelinks']);
    if (!req.ok) return { error: `Couldn't read ${key} (${httpError(req)})` };
    bugKey = linkedKeys(req.body.fields.issuelinks, s.devProject)[0];
    if (!bugKey) return { request: key, linked: false, note: 'This request is not linked to a known bug yet. Try find-known-bug with its summary.' };
  }
  const b = await getIssue('user', bugKey, ['summary', 'status', 'fixVersions']);
  if (!b.ok) return { error: `Couldn't read ${bugKey} (${httpError(b)})` };
  const request = key !== bugKey ? key : null;
  const waiting = othersWaiting((await linkedRequestKeys('user', bugKey, s)) || [], request);
  const v = bugView(bugKey, b.body.fields, s, waiting.length);
  return {
    bug: bugKey, summary: v.summary, status: v.status, fix: fixText(v), fixVersion: v.fixVersion,
    ...(request ? { request, otherCustomersWaiting: waiting.length } : { customersWaiting: waiting.length }),
    waitingRequests: waiting.slice(0, 50),
  };
}

export async function linkRequest(payload) {
  const s = await getSettings();
  const requestKey = String(payload?.requestKey || '').trim().toUpperCase();
  const bugKey = String(payload?.bugKey || '').trim().toUpperCase();
  if (!requestKey.startsWith(`${s.supportProject}-`) || !bugKey.startsWith(`${s.devProject}-`)) {
    return { error: `requestKey must be in ${s.supportProject} and bugKey in ${s.devProject}.` };
  }
  const r = await linkRequestToBug('user', requestKey, bugKey, s);
  await log('Rovo linked request', r.ok, `${requestKey} -> ${bugKey}: ${r.already ? 'already linked' : r.detail}`);
  return r.ok ? { linked: true, alreadyLinked: Boolean(r.already), requestKey, bugKey, note: s.notifyOnRelease ? 'The customer will be told automatically when the fix version is released.' : undefined } : { error: r.detail };
}
