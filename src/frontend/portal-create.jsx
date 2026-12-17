// Bug Match portal create panel: the customer describes the problem in their own words, Pinpoint suggests up to
// three known bugs, and an optional "which part?" question reorders them. It never blocks Send (T3).
import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Box, Heading, Text, Strong, Button, Lozenge, SectionMessage, Spinner, Textfield, Label, xcss } from '@forge/react';
import { invoke, view } from '@forge/bridge';
import { fixText, waitingText, statusLabel, statusTone } from '../lib/format';

const DEBOUNCE_MS = 450;
const card = xcss({ padding: 'space.150', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius' });

const submit = (fields) => view.submit({ fields, isValid: true }).catch((e) => console.error('submit failed', e));


const Suggestion = ({ bug, onPick }) => (
  <Box xcss={card}>
    <Stack space="space.100">
      <Text><Strong>{bug.title}</Strong></Text>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={statusTone(bug)}>{statusLabel(bug)}</Lozenge>
        <Text>{fixText(bug)}</Text>
      </Inline>
      {waitingText(bug.others) && <Text size="small">{waitingText(bug.others)}</Text>}
      <Inline><Button onClick={() => onPick(bug)}>This is my problem</Button></Inline>
    </Stack>
  </Box>
);

const App = () => {
  const [text, setText] = useState('');
  const [component, setComponent] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState(undefined); // undefined = undecided, null = none of these, bug = match
  const seq = useRef(0);
  const [enabled, setEnabled] = useState(true);

  useEffect(() => { invoke('portalConfig').then((c) => setEnabled(c?.enabled !== false)).catch(() => {}); }, []);

  useEffect(() => {
    submit([]);
    if (typeof view.emitReadyEvent === 'function') view.emitReadyEvent().catch((e) => console.error('ready event failed', e));
  }, []);

  // Keep the request property in step with what the customer has said, so the create trigger can link it.
  useEffect(() => {
    submit([
      { key: 'description', value: text },
      { key: 'component', value: component },
      { key: 'matchedBug', value: picked ? picked.key : null },
    ]);
  }, [text, component, picked]);

  useEffect(() => {
    if (picked !== undefined) return undefined;
    const id = ++seq.current;
    const t = setTimeout(() => {
      if (text.trim().length < 4) { setResult(null); setLoading(false); return; }
      setLoading(true);
      invoke('suggest', { text, component }).then((r) => {
        if (id !== seq.current) return; // a newer keystroke won
        setResult(r);
        setLoading(false);
      });
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text, component, picked]);

  const reset = () => { setPicked(undefined); };

  if (!enabled) return null; // another service space's portal

  if (picked) {
    return (
      <Stack space="space.150">
        <Heading as="h4">Is this a known problem?</Heading>
        <SectionMessage appearance="success" title="We'll link your request to this known problem">
          <Stack space="space.100">
            <Text>{picked.title}</Text>
            <Inline space="space.100" alignBlock="center"><Lozenge appearance={statusTone(picked)}>{statusLabel(picked)}</Lozenge><Text>{fixText(picked)}</Text></Inline>
            <Text>Send your request as usual. You'll see the fix status on your request and hear from us when it ships.</Text>
          </Stack>
        </SectionMessage>
        <Inline><Button appearance="subtle" onClick={reset}>Not this one</Button></Inline>
      </Stack>
    );
  }

  return (
    <Stack space="space.150">
      <Heading as="h4">Is this a known problem?</Heading>
      <Stack space="space.050">
        <Label labelFor="pp-text">Describe the problem in a few words</Label>
        <Textfield id="pp-text" defaultValue={text} placeholder="e.g. CSV export times out on large reports" onChange={(e) => { setText(e.target.value); setPicked(undefined); }} />{/* uncontrolled: a controlled value drops keystrokes across the Forge bridge */}
      </Stack>

      {loading && <Spinner size="small" label="Checking known problems" />}

      {!loading && result?.status === 'error' && (
        <SectionMessage appearance="warning"><Text>We couldn't check known problems right now. You can still send your request.</Text></SectionMessage>
      )}

      {!loading && result?.status === 'none' && <Text>No known problem matches yet. Send your request and our team will look at it.</Text>}

      {!loading && result?.status === 'suggestions' && picked === undefined && (
        <Stack space="space.100">
          <Text>These known problems look similar:</Text>
          {result.results.map((b) => <Suggestion key={b.key} bug={b} onPick={setPicked} />)}
          {result.choices?.length > 0 && (
            <Stack space="space.050">
              <Text size="small">Not sure? Tell us which part of the product, and we'll reorder these.</Text>
              <Inline space="space.100" shouldWrap>
                {result.choices.map((c) => <Button key={c} appearance={component === c ? 'primary' : 'default'} onClick={() => setComponent(c)}>{c}</Button>)}
              </Inline>
            </Stack>
          )}
          {component && <Inline><Button appearance="subtle" onClick={() => setComponent(null)}>Clear "{component}"</Button></Inline>}
          <Inline><Button appearance="subtle" onClick={() => setPicked(null)}>None of these</Button></Inline>
        </Stack>
      )}

      {picked === null && (
        <Inline space="space.100" alignBlock="center">
          <Text>Thanks. Send your request and our team will look at it.</Text>
          <Button appearance="subtle" onClick={reset}>Show suggestions again</Button>
        </Inline>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
