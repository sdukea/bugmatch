// Bug Match admin page: setup checks, settings, one-click demo data, and recent activity.
// Demo data is created as the signed-in Jira admin (requestJira runs asUser).
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Heading, Text, Strong, Button, SectionMessage, Textfield, Label, Select, Toggle, Spinner } from '@forge/react';
import { invoke, requestJira } from '@forge/bridge';

const DEMO_LABEL = 'bugmatch-demo';
const OLD_DEMO_LABEL = 'pinpoint-demo'; // earlier test data on the development site
const COMPONENTS = ['Exports', 'Billing', 'Login', 'Dashboard', 'Notifications', 'Integrations'];
// [summary, component, fix version name or null, status: 'todo' | 'progress']
const BUGS = [
  ['CSV export fails with error E-4012 for reports over 10k rows', 'Exports', '4.2', 'progress'],
  ['PDF export cuts off the last table column', 'Exports', '4.3', 'todo'],
  ['Excel export opens with broken date formats', 'Exports', '4.2', 'todo'],
  ['Scheduled report emails arrive without the attachment', 'Exports', null, 'todo'],
  ['Invoice totals round incorrectly in EUR', 'Billing', '4.2', 'progress'],
  ['Card update form rejects valid Amex numbers', 'Billing', '4.3', 'todo'],
  ['Annual plan renewal charges the monthly price', 'Billing', '4.2', 'todo'],
  ['SSO login loops back to the sign-in page', 'Login', '4.2', 'progress'],
  ['Face ID login fails after app update', 'Login', '4.2', 'todo'],
  ['Password reset email arrives after 30 minutes', 'Login', null, 'todo'],
  ['Two-factor codes rejected when phone clock is slightly off', 'Login', '4.3', 'todo'],
  ['Dashboard widgets show yesterday\'s data', 'Dashboard', '4.3', 'todo'],
  ['Dashboard crashes when a filter has no results', 'Dashboard', '4.2', 'progress'],
  ['Chart tooltips show wrong currency symbol', 'Dashboard', null, 'todo'],
  ['Push notifications arrive twice', 'Notifications', '4.3', 'todo'],
  ['Email digests ignore the user\'s time zone', 'Notifications', null, 'todo'],
  ['Slack alerts stop after reconnecting the workspace', 'Integrations', '4.2', 'todo'],
  ['Salesforce sync duplicates contacts with accented names', 'Integrations', '4.3', 'todo'],
  ['Webhook retries send the same event five times', 'Integrations', null, 'todo'],
  ['Google Drive import fails for shared drives', 'Integrations', '4.3', 'todo'],
];
const ORGS = { Acme: ['dana', 'li'], Globex: ['sam', 'priya'], Initech: ['marco'] };
// Existing customer requests about the CSV bug, already linked: the "N others waiting".
const WAITING = [['Acme:dana', 'CSV export keeps failing'], ['Acme:li', 'Monthly report won\'t export'], ['Globex:sam', 'Export to CSV error E-4012'], ['Initech:marco', 'Large report export broken']];

const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const versions = () => [
  { name: '4.1', releaseDate: day(-25), released: true },
  { name: '4.2', releaseDate: day(14), released: false },
  { name: '4.3', releaseDate: day(45), released: false },
];

async function call(path, method = 'GET', body) {
  const res = await requestJira(path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { ok: res.ok, status: res.status, body: json };
}
const err = (r) => `HTTP ${r.status} ${JSON.stringify(r.body?.errorMessages || r.body?.errors || r.body || '').slice(0, 180)}`;
const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

async function seed(s, say) {
  const DEV = s.devProject;
  const SUP = s.supportProject;
  // --- engineering space ---
  const proj = await call(`/rest/api/3/project/${DEV}`);
  if (!proj.ok) throw new Error(`Create a Jira space with key ${DEV} first, or change the engineering space in Settings (${err(proj)}).`);
  const types = await call(`/rest/api/3/issue/createmeta/${DEV}/issuetypes`);
  const typeList = types.body?.issueTypes || types.body?.values || [];
  const bugType = typeList.find((t) => t.name === 'Bug') || typeList.find((t) => !t.subtask);
  if (!bugType) throw new Error(`No issue type found in ${DEV} (${err(types)}).`);

  const comps = await call(`/rest/api/3/project/${DEV}/components`);
  const haveComps = new Set((comps.body || []).map((c) => c.name));
  let compsOk = comps.ok;
  for (const name of COMPONENTS.filter((c) => !haveComps.has(c))) {
    const r = await call('/rest/api/3/component', 'POST', { name, project: DEV });
    if (!r.ok) { compsOk = false; say(false, `Components unavailable in ${DEV}; using comp- labels instead`); break; }
  }

  const vers = await call(`/rest/api/3/project/${DEV}/versions`);
  const byName = new Map((vers.body || []).map((v) => [v.name, v]));
  for (const v of versions()) {
    const have = byName.get(v.name);
    const r = have
      ? await call(`/rest/api/3/version/${have.id}`, 'PUT', { releaseDate: v.releaseDate, released: v.released })
      : await call('/rest/api/3/version', 'POST', { ...v, projectId: Number(proj.body.id) });
    say(r.ok, `Version ${v.name}: ${v.released ? 'released' : 'planned'} ${v.releaseDate}${r.ok ? '' : ` (${err(r)})`}`);
  }

  const existing = await call('/rest/api/3/search/jql', 'POST', { jql: `project = ${DEV} AND labels in (${DEMO_LABEL}, ${OLD_DEMO_LABEL})`, fields: ['summary', 'labels'], maxResults: 100 });
  const bugKeys = {};
  for (const i of existing.body?.issues || []) {
    bugKeys[i.fields.summary] = i.key;
    // Bugs left from the earlier proof of concept: give them the current label and description.
    if (!i.fields.labels.includes(DEMO_LABEL) || i.fields.labels.includes(OLD_DEMO_LABEL)) {
      await call(`/rest/api/3/issue/${i.key}`, 'PUT', {
        fields: { description: adf('Demo bug created by Bug Match.') },
        update: { labels: [{ add: DEMO_LABEL }, { remove: OLD_DEMO_LABEL }] },
      });
    }
  }
  let created = 0;
  for (const [summary, comp, fix, status] of BUGS.filter((b) => !bugKeys[b[0]])) {
    const fields = {
      project: { key: DEV }, issuetype: { id: bugType.id }, summary, labels: [DEMO_LABEL, `comp-${comp}`],
      description: adf('Demo bug created by Bug Match.'),
      ...(compsOk ? { components: [{ name: comp }] } : {}),
      ...(fix ? { fixVersions: [{ name: fix }] } : {}),
    };
    let r = await call('/rest/api/3/issue', 'POST', { fields });
    if (!r.ok) { const { components, ...rest } = fields; r = await call('/rest/api/3/issue', 'POST', { fields: rest }); }
    if (!r.ok) { say(false, `Bug "${summary}": ${err(r)}`); continue; }
    bugKeys[summary] = r.body.key;
    created++;
    if (status === 'progress') {
      const tr = await call(`/rest/api/3/issue/${r.body.key}/transitions`);
      const t = (tr.body?.transitions || []).find((x) => x.to?.statusCategory?.key === 'indeterminate');
      if (t) await call(`/rest/api/3/issue/${r.body.key}/transitions`, 'POST', { transition: { id: t.id } });
    }
  }
  say(true, `${Object.keys(bugKeys).length} demo bugs in ${DEV} (${created} new)`);

  // --- support space: customers, organisations, waiting requests ---
  const desks = await call('/rest/servicedeskapi/servicedesk?limit=100');
  const desk = (desks.body?.values || []).find((d) => d.projectKey === SUP);
  if (!desk) throw new Error(`Create a Jira Service Management space with key ${SUP} first, or change the support space in Settings.`);
  const rts = await call(`/rest/servicedeskapi/servicedesk/${desk.id}/requesttype?limit=50`);
  const rtList = rts.body?.values || [];
  const rt = rtList.find((t) => /bug|problem|report|broken|technical|fix/i.test(t.name)) || rtList[0];
  if (!rt) throw new Error(`No request types in ${SUP}.`);

  const accountIds = {};
  for (const [org, people] of Object.entries(ORGS)) {
    for (const p of people) {
      const email = `${p}.${org.toLowerCase()}@example.com`;
      const found = await call(`/rest/api/3/user/search?query=${encodeURIComponent(email)}`);
      let id = (Array.isArray(found.body) ? found.body : []).find((u) => u.emailAddress === email || u.displayName?.toLowerCase().startsWith(p))?.accountId;
      if (!id) {
        const r = await call('/rest/servicedeskapi/customer', 'POST', { email, displayName: `${p[0].toUpperCase()}${p.slice(1)} (${org})` });
        id = r.body?.accountId;
        if (!r.ok) say(false, `Customer ${email}: ${err(r)}`);
      }
      if (id) accountIds[`${org}:${p}`] = id;
    }
  }
  const ids = Object.values(accountIds);
  if (ids.length) await call(`/rest/servicedeskapi/servicedesk/${desk.id}/customer`, 'POST', { accountIds: ids });
  const orgList = await call('/rest/servicedeskapi/organization?limit=50');
  for (const org of Object.keys(ORGS)) {
    let o = (orgList.body?.values || []).find((x) => x.name === org);
    if (!o) {
      const r = await call('/rest/servicedeskapi/organization', 'POST', { name: org });
      if (!r.ok) { say(false, `Organisation ${org}: ${err(r)}`); continue; }
      o = r.body;
    }
    await call(`/rest/servicedeskapi/servicedesk/${desk.id}/organization`, 'POST', { organizationId: Number(o.id) });
    const members = ORGS[org].map((p) => accountIds[`${org}:${p}`]).filter(Boolean);
    if (members.length) await call(`/rest/servicedeskapi/organization/${o.id}/user`, 'POST', { accountIds: members });
  }
  say(true, `${ids.length} demo customers in ${Object.keys(ORGS).length} organisations`);

  const csvKey = bugKeys[BUGS[0][0]];
  const already = await call('/rest/api/3/search/jql', 'POST', { jql: `project = ${SUP} AND labels in (${DEMO_LABEL}, ${OLD_DEMO_LABEL})`, fields: ['key'], maxResults: 50 });
  if ((already.body?.issues || []).length) { say(true, `Waiting customer requests already exist (${already.body.issues.length})`); return; }
  // Fill the request type's own required fields, whatever the form looks like.
  const rf = await call(`/rest/servicedeskapi/servicedesk/${desk.id}/requesttype/${rt.id}/field`);
  const base = {};
  for (const f of rf.body?.requestTypeFields || []) {
    if (f.fieldId === 'summary' || !f.required) continue;
    if (f.fieldId === 'description') { base.description = 'Our report export to CSV fails with an error.'; continue; }
    const opt = (f.validValues || [])[0];
    if (opt) base[f.fieldId] = f.jiraSchema?.type === 'array' ? [{ id: opt.value }] : { id: opt.value };
    else base[f.fieldId] = 'Export to CSV fails with an error.';
  }
  let made = 0;
  for (const [who, summary] of WAITING) {
    if (!accountIds[who]) continue;
    const r = await call('/rest/servicedeskapi/request', 'POST', { serviceDeskId: desk.id, requestTypeId: rt.id, raiseOnBehalfOf: accountIds[who], requestFieldValues: { ...base, summary } });
    if (!r.ok) { say(false, `Request for ${who}: ${err(r)}`); continue; }
    made++;
    await call(`/rest/api/3/issue/${r.body.issueKey}`, 'PUT', { update: { labels: [{ add: DEMO_LABEL }] } });
    if (csvKey) await call('/rest/api/3/issueLink', 'POST', { type: { name: s.linkType }, inwardIssue: { key: r.body.issueKey }, outwardIssue: { key: csvKey } });
  }
  say(made > 0, `${made} customer requests waiting on ${csvKey}`);
}

const Check = ({ c }) => <Text>{c.ok ? '✅' : '❌'} <Strong>{c.name}</Strong>: {c.detail}</Text>;

const App = () => {
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [fields, setFields] = useState([]);
  const [checks, setChecks] = useState(null);
  const [saveMsg, setSaveMsg] = useState(null);
  const [lines, setLines] = useState([]);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState([]);

  const refreshLog = () => invoke('getLog').then(setLog);
  const runChecks = () => { setChecks(null); invoke('healthCheck').then(setChecks); };
  useEffect(() => {
    invoke('getSettings').then((s) => { setSettings(s); setForm(s); });
    invoke('textFields').then(setFields);
    runChecks();
    refreshLog();
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));
  const save = async () => {
    setSaveMsg(null);
    const r = await invoke('saveSettings', form);
    if (r.ok) { setSettings(r.settings); setForm(r.settings); setSaveMsg({ ok: true, text: 'Saved.' }); runChecks(); } else setSaveMsg({ ok: false, text: r.errors.join(' ') });
    refreshLog();
  };
  const say = (ok, text) => setLines((l) => [...l, { ok, text }]);
  const loadDemo = async () => {
    setBusy(true); setLines([]);
    try {
      await seed(settings, say);
      await invoke('resetMarkers');
      say(true, 'Done. Open the support portal and describe a problem, e.g. "export keeps failing on large reports".');
      await invoke('logEntry', { event: 'Demo data loaded', ok: true, detail: `${settings.supportProject} / ${settings.devProject}` });
    } catch (e) {
      say(false, e.message);
      await invoke('logEntry', { event: 'Demo data failed', ok: false, detail: e.message });
    }
    setBusy(false); runChecks(); refreshLog();
  };

  if (!form) return <Spinner label="Loading Bug Match settings" />;
  const titleOptions = [{ label: 'Bug summary (shown to customers as written)', value: 'summary' }, ...fields.map((f) => ({ label: `${f.name} (only bugs with a value are shown)`, value: f.id }))];

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading as="h2">Bug Match</Heading>
        <Text>Customers describe their problem on the portal and see matching known bugs, with fix status, before they send the request. Requests arrive linked, and customers are told when the fix ships.</Text>
      </Stack>

      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center"><Heading as="h3">Setup checks</Heading><Button appearance="subtle" onClick={runChecks}>Run again</Button></Inline>
        {!checks ? <Spinner size="small" label="Checking" /> : checks.map((c) => <Check key={c.name} c={c} />)}
      </Stack>

      <Stack space="space.150">
        <Heading as="h3">Settings</Heading>
        <Inline space="space.200" shouldWrap>
          <Stack space="space.050"><Label labelFor="dev">Engineering space key (bugs)</Label><Textfield id="dev" defaultValue={form.devProject} onChange={set('devProject')} width="small" /></Stack>
          <Stack space="space.050"><Label labelFor="sup">Support space key (JSM portal)</Label><Textfield id="sup" defaultValue={form.supportProject} onChange={set('supportProject')} width="small" /></Stack>
          <Stack space="space.050"><Label labelFor="days">Keep fixed bugs matchable for (days)</Label><Textfield id="days" type="number" defaultValue={String(form.recentFixDays)} onChange={set('recentFixDays')} width="small" /></Stack>
        </Inline>
        <Stack space="space.050"><Label labelFor="filter">Only match bugs where (optional JQL)</Label><Textfield id="filter" placeholder='e.g. issuetype = Bug AND labels != internal' defaultValue={form.bugFilter} onChange={set('bugFilter')} /></Stack>
        <Stack space="space.050">
          <Label labelFor="title">What customers see as the bug's title</Label>
          <Select inputId="title" options={titleOptions} value={titleOptions.find((o) => o.value === form.customerTitleField) || titleOptions[0]} onChange={(o) => setForm((f) => ({ ...f, customerTitleField: o.value }))} />
          <Text size="small">Customers never see bug descriptions or comments. Choose a custom field if summaries are too internal.</Text>
        </Stack>
        <Inline space="space.100" alignBlock="center">
          <Toggle id="notify" isChecked={form.notifyOnRelease} onChange={() => setForm((f) => ({ ...f, notifyOnRelease: !f.notifyOnRelease }))} />
          <Label labelFor="notify">Comment on linked requests when the fix version is released</Label>
        </Inline>
        <Inline space="space.100" alignBlock="center">
          <Button appearance="primary" onClick={save}>Save settings</Button>
          {saveMsg && <Text>{saveMsg.ok ? '✅' : '❌'} {saveMsg.text}</Text>}
        </Inline>
      </Stack>

      <Stack space="space.100">
        <Heading as="h3">Demo data</Heading>
        <Text>Creates 20 example bugs in {settings.devProject} with fix versions dated from today, three customer organisations, and four customer requests already waiting on the CSV export bug, all labelled {DEMO_LABEL}. Safe to run again: it also resets version 4.2 to unreleased so the release notice can be shown again.</Text>
        <Inline><Button isDisabled={busy} onClick={loadDemo}>{busy ? 'Loading…' : 'Load demo data'}</Button></Inline>
        {lines.length > 0 && <SectionMessage title="Demo data"><Stack space="space.050">{lines.map((l, i) => <Text key={i}>{l.ok ? '✅' : '❌'} {l.text}</Text>)}</Stack></SectionMessage>}
      </Stack>

      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center"><Heading as="h3">Recent activity</Heading><Button appearance="subtle" onClick={refreshLog}>Refresh</Button><Button appearance="subtle" onClick={() => invoke('clearLog').then(refreshLog)}>Clear</Button></Inline>
        {log.length === 0 ? <Text>Nothing yet.</Text> : log.slice(0, 30).map((r, i) => <Text key={i}>{r.ok ? '✅' : '❌'} {r.at.slice(0, 16).replace('T', ' ')} <Strong>{r.event}</Strong>: {r.detail}</Text>)}
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
