// Bug Match portal request page: the customer sees the live fix status of the known bug their
// request is linked to. Shows nothing for requests that are not linked.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Text, Strong, Lozenge, Spinner } from '@forge/react';
import { invoke } from '@forge/bridge';
import { waitingText, statusLabel, statusTone } from '../lib/format';

const App = () => {
  const [data, setData] = useState(null);

  useEffect(() => {
    let tries = 0;
    let timer;
    const load = () =>
      invoke('linkStatus').then((d) => {
        setData(d);
        // The link is made by a trigger a few seconds after the request is created.
        if (d.state === 'none' && ++tries < 8) timer = setTimeout(load, 2500);
      }).catch(() => setData({ state: 'error' }));
    load();
    return () => clearTimeout(timer);
  }, []);

  if (!data) return <Spinner size="small" label="Checking fix status" />;
  if (data.state !== 'linked') return null;
  const b = data.bug;
  const done = b.statusCategory === 'done' || b.fixVersion?.released;
  return (
    <Stack space="space.100">
      <Text><Strong>Known problem</Strong></Text>
      {b.title && <Text>{b.title}</Text>}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={statusTone(b)}>{statusLabel(b)}</Lozenge>
        <Text>{b.fixText}</Text>
      </Inline>
      {waitingText(b.others) && <Text size="small">{waitingText(b.others)}</Text>}
      {data.notify && !done && <Text size="small">We'll post an update here when the fix ships.</Text>}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
