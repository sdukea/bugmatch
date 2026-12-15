// Jira and JSM access. Every function takes `as`: 'app' for portal customers and triggers (they
// cannot see the engineering space), 'user' for agents and Rovo, so their own permissions apply.
import api, { route, getAppContext } from '@forge/api';
import { kvs } from '@forge/kvs';
import { bugAttributes } from './engine';
import { DEFAULT_SETTINGS, normaliseSettings, candidateJql, customerTitle, fixVersionOf, linkedKeys } from './format';

const SETTINGS_KEY = 'settings';
const MAX_CANDIDATES = 500;

export async function getSettings() {
  return normaliseSettings((await kvs.get(SETTINGS_KEY)) || DEFAULT_SETTINGS);
}
export async function saveSettings(s) {
  await kvs.set(SETTINGS_KEY, s);
  return s;
}

const client = (as) => (as === 'user' ? api.asUser() : api.asApp());

export async function jira(as, path, init) {
  const res = await client(as).requestJira(path, init);
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { ok: res.ok, status: res.status, body };
}
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
export const httpError = (r) => `HTTP ${r.status}${r.body?.errorMessages?.length ? `: ${r.body.errorMessages.join('; ')}` : ''}`;

export async function search(as, jql, fields, limit = 100) {
  const out = [];
  let nextPageToken;
  do {
    const r = await jira(as, route`/rest/api/3/search/jql`, json('POST', { jql, fields, maxResults: Math.min(100, limit - out.length), ...(nextPageToken ? { nextPageToken } : {}) }));
    if (!r.ok) throw new Error(`Jira search failed (${httpError(r)})`);
    out.push(...(r.body.issues || []));
    nextPageToken = r.body.isLast ? undefined : r.body.nextPageToken;
  } while (nextPageToken && out.length < limit);
  return out;
}

// Known bugs as engine candidates. Matching text = summary plus the customer title; `title` is what
// customers may see (null when an admin requires a customer title and the bug has none).
export async function loadCandidates(as, s) {
  const fields = ['summary', 'status', 'components', 'fixVersions', 'labels'];
  if (s.customerTitleField !== 'summary') fields.push(s.customerTitleField);
  const issues = await search(as, candidateJql(s), fields, MAX_CANDIDATES);
  return issues.map((i) => {
    const title = customerTitle(i.fields, s);
    return { id: i.id, key: i.key, text: [i.fields.summary, title !== i.fields.summary ? title : ''].filter(Boolean).join(' '), title, fields: i.fields, attrs: bugAttributes(i) };
  });
}

export function bugView(key, fields, s, others = null) {
  return {
    key,
    title: customerTitle(fields, s),
    summary: fields.summary,
    status: fields.status?.name,
    statusCategory: fields.status?.statusCategory?.key,
    fixVersion: fixVersionOf(fields),
    others,
  };
}

// Customer-safe projection: never the internal summary unless it is the configured title.
export function publicBugView(view) {
  const { summary, ...rest } = view;
  return rest;
}

export async function getIssue(as, key, fields) {
  return jira(as, route`/rest/api/3/issue/${key}?fields=${fields.join(',')}`);
}

// Support requests linked to a bug, read from the bug's own links. (JQL linkedWorkItems() returned
// nothing on the test site, so links are read directly.)
export async function linkedRequestKeys(as, bugKey, s) {
  const r = await getIssue(as, bugKey, ['issuelinks']);
  if (!r.ok) return null;
  return linkedKeys(r.body.fields.issuelinks, s.supportProject);
}

export async function countOthers(as, bugKey, s, excludeKey) {
  const keys = await linkedRequestKeys(as, bugKey, s);
  return keys === null ? null : keys.filter((k) => k !== excludeKey).length;
}

// Link a request to a bug unless any link between them already exists. Jira also refuses exact
// duplicates, but checking first keeps created/updated trigger races quiet.
export async function linkRequestToBug(as, requestKey, bugKey, s) {
  const r = await getIssue(as, requestKey, ['issuelinks']);
  if (!r.ok) return { ok: false, detail: `read ${requestKey}: ${httpError(r)}` };
  if (linkedKeys(r.body.fields.issuelinks, s.devProject).includes(bugKey)) return { ok: true, already: true };
  const res = await jira(as, route`/rest/api/3/issueLink`, json('POST', { type: { name: s.linkType }, inwardIssue: { key: requestKey }, outwardIssue: { key: bugKey } }));
  return { ok: res.ok, already: false, detail: res.ok ? 'linked' : httpError(res) };
}

export async function publicComment(requestKey, body) {
  return jira('app', route`/rest/servicedeskapi/request/${requestKey}/comment`, json('POST', { body, public: true }));
}

// Bug Match stores what the customer typed and picked as an issue property under the app's id
// (that is where the portal create panel's view.submit() fields end up).
export async function readPanelProperty(as, requestKey) {
  const appId = getAppContext().appAri.appId;
  const r = await jira(as, route`/rest/api/3/issue/${requestKey}/properties/${appId}`);
  if (!r.ok) return null;
  const fields = r.body?.value?.fields || [];
  const get = (k) => fields.find((f) => f.key === k)?.value ?? null;
  return { description: get('description'), component: get('component'), matchedBug: get('matchedBug') };
}

// Customer organisations on support requests, via the JSM Organizations field.
let orgFieldCache;
export async function organisationsField() {
  if (orgFieldCache !== undefined) return orgFieldCache;
  const r = await jira('app', route`/rest/api/3/field`);
  orgFieldCache = r.ok ? (r.body.find((f) => f.schema?.custom === 'com.atlassian.servicedesk:sd-customer-organizations')?.id || null) : null;
  return orgFieldCache;
}

export async function serviceDeskFor(projectKey) {
  const r = await jira('app', route`/rest/servicedeskapi/servicedesk?limit=100`);
  if (!r.ok) return null;
  return (r.body.values || []).find((d) => d.projectKey === projectKey) || null;
}

// accountId -> organisation names for customers of a service desk. Used when a request's own
// Organizations field is empty, which JSM leaves blank for requests raised on a customer's behalf.
export async function customerOrganisations(as, s) {
  const desk = await serviceDeskFor(s.supportProject);
  if (!desk) return new Map();
  const orgs = await jira(as, route`/rest/servicedeskapi/servicedesk/${desk.id}/organization?limit=50`);
  const map = new Map();
  for (const o of (orgs.ok ? orgs.body.values : []) || []) {
    const users = await jira(as, route`/rest/servicedeskapi/organization/${o.id}/user?limit=50`);
    for (const u of (users.ok ? users.body.values : []) || []) {
      if (!map.has(u.accountId)) map.set(u.accountId, []);
      map.get(u.accountId).push(o.name);
    }
  }
  return map;
}
