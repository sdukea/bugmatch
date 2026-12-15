// Bug Match agent panel (Jira issue view).
// On a support request: the known bug it is linked to and why, or suggested bugs with a Link button.
// On an engineering bug: the customers waiting on it, grouped by organisation.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Text, Strong, Em, Button, Lozenge, SectionMessage, Spinner, Link, Box, xcss, DynamicTable } from '@forge/react';
import { invoke } from '@forge/bridge';
import { NO_ORG } from '../lib/format';

const card = xcss({ padding: 'space.100', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius' });
const lozenge = (b) => (b.statusCategory === 'done' || b.fixVersion?.released ? 'success' : b.statusCategory === 'indeterminate' ? 'inprogress' : 'default');
const strength = (c) => (c >= 0.6 ? 'Strong match' : c >= 0.3 ? 'Possible match' : 'Weak match');

const BugLine = ({ b }) => (
  <Stack space="space.050">
    <Text><Link href={`/browse/${b.key}`}>{b.key}</Link> {b.summary}</Text>
    <Inline space="space.100" alignBlock="center" shouldWrap>
      <Lozenge appearance={lozenge(b)}>{b.status}</Lozenge>
      <Text>{b.fixText}</Text>
      {typeof b.others === 'number' && <Text size="small">· {b.others} other {b.others === 1 ? 'request' : 'requests'} waiting</Text>}
    </Inline>
  </Stack>
);

const RequestView = ({ data, reload }) => {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const link = async (bugKey) => {
    setBusy(bugKey); setError(null);
    const r = await invoke('agentLink', { bugKey });
    setBusy(null);
    if (r.ok) reload(); else setError(r.detail || 'Linking failed');
  };
  return (
    <Stack space="space.150">
      {data.customerWords && <Text>Customer described it as <Em>"{data.customerWords}"</Em></Text>}
      {data.linked.map((b) => (
        <Box key={b.key} xcss={card}>
          <Stack space="space.075">
            <BugLine b={b} />
            <Text size="small">
              {b.viaBugMatch ? 'The customer picked this known bug on the portal' : 'Linked to this known bug'}
              {b.shared?.length ? `; shared words: ${b.shared.join(', ')}` : ''}. The customer sees the fix status and is told when it ships.
            </Text>
          </Stack>
        </Box>
      ))}
      {!data.linked.length && data.customerSaidNone && <Text size="small">On the portal, the customer said none of the suggested bugs matched.</Text>}
      {!data.linked.length && data.suggestions.length > 0 && (
        <Stack space="space.100">
          <Text><Strong>Possible known bugs</Strong></Text>
          {data.suggestions.map((b) => (
            <Box key={b.key} xcss={card}>
              <Stack space="space.075">
                <BugLine b={b} />
                <Text size="small">{strength(b.coverage)} ({Math.round(b.coverage * 100)}%) on: {b.shared.join(', ')}</Text>
                <Inline><Button isDisabled={Boolean(busy)} onClick={() => link(b.key)}>{busy === b.key ? 'Linking…' : 'Link to this bug'}</Button></Inline>
              </Stack>
            </Box>
          ))}
        </Stack>
      )}
      {!data.linked.length && !data.suggestions.length && <Text>No known bug matches this request. It may be new for engineering.</Text>}
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
    </Stack>
  );
};

const BugView = ({ data }) => {
  if (!data.total) return <Text>No customer requests are linked to this bug yet.</Text>;
  const orgs = data.groups.filter((g) => g.organisation !== NO_ORG).length;
  const rows = data.groups.flatMap((g) => g.requests.map((r) => ({
    key: `${g.organisation}-${r.key}`,
    cells: [
      { key: 'org', content: g.organisation },
      { key: 'req', content: <Link href={`/browse/${r.key}`}>{r.key}</Link> },
      { key: 'who', content: r.reporter },
      { key: 'when', content: r.created },
      { key: 'st', content: r.status },
    ],
  })));
  return (
    <Stack space="space.150">
      <Text><Strong>{data.total}</Strong> customer {data.total === 1 ? 'request is' : 'requests are'} waiting on this bug{orgs ? `, from ${orgs} ${orgs === 1 ? 'organisation' : 'organisations'}` : ''}.</Text>
      {data.bug && <Text size="small">{data.bug.fixText}. When the fix version is released, each of these customers is told automatically.</Text>}
      <DynamicTable
        head={{ cells: [{ key: 'org', content: 'Organisation' }, { key: 'req', content: 'Request' }, { key: 'who', content: 'Customer' }, { key: 'when', content: 'Reported' }, { key: 'st', content: 'Status' }] }}
        rows={rows}
      />
    </Stack>
  );
};

const App = () => {
  const [data, setData] = useState(null);
  const load = () => { setData(null); invoke('agentPanel').then(setData).catch((e) => setData({ mode: 'error', message: e.message })); };
  useEffect(load, []);
  if (!data) return <Spinner size="small" label="Loading Bug Match" />;
  if (data.mode === 'error') return <SectionMessage appearance="warning"><Text>Bug Match couldn't load: {data.message}</Text></SectionMessage>;
  if (data.mode === 'request') return <RequestView data={data} reload={load} />;
  if (data.mode === 'bug') return <BugView data={data} />;
  return <Text size="small">Bug Match works on requests in {data.supportProject} and bugs in {data.devProject}. Change this in Jira settings, Apps, Bug Match.</Text>;
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
