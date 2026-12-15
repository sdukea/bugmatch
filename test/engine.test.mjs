import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, rankCandidates, suggest, componentChoices, bugAttributes } from '../src/lib/engine.js';

const bugs = [
  { key: 'TD-1', text: 'CSV export fails with timeout for large reports', attrs: { component: ['Exports'] } },
  { key: 'TD-2', text: 'Login page shows blank screen on Safari', attrs: { component: ['Login'] } },
  { key: 'TD-3', text: 'PDF export missing page numbers', attrs: { component: ['Exports'] } },
  { key: 'TD-4', text: 'Dashboard charts load slowly', attrs: { component: ['Dashboard'] } },
  { key: 'TD-5', text: 'Exporting reports to CSV times out', attrs: { component: ['Reports'] } },
];

test('tokenize drops stop words and joins word forms', () => {
  assert.deepEqual(tokenize('The exports are failing!'), ['export', 'fail']);
  assert.deepEqual(tokenize(''), []);
});

test('ranks the bug that shares the rare words first', () => {
  const [first] = rankCandidates(bugs, 'csv export fails with timeout on large reports');
  assert.equal(first.candidate.key, 'TD-1');
});

test('component is a soft boost: it reorders close matches but never removes a bug', () => {
  const plain = rankCandidates(bugs, 'csv reports export');
  const boosted = rankCandidates(bugs, 'csv reports export', { component: 'Reports' });
  assert.equal(boosted.length, plain.length);
  assert.equal(plain[0].candidate.key, 'TD-1'); // ties on words; TD-1 listed first
  assert.equal(boosted[0].candidate.key, 'TD-5'); // the customer's component breaks the tie
});

test('a component that matches nothing in the text cannot lift an unrelated bug above a strong text match', () => {
  const [first] = rankCandidates(bugs, 'blank screen safari login', { component: 'Exports' });
  assert.equal(first.candidate.key, 'TD-2');
});

test('suggest returns at most three, and nothing for unrelated or too-short text', () => {
  const s = suggest(bugs, 'export reports csv timeout pdf');
  assert.equal(s.status, 'suggestions');
  assert.ok(s.results.length <= 3);
  assert.equal(suggest(bugs, 'printer jammed in the warehouse').status, 'none');
  assert.equal(suggest(bugs, 'export').status, 'too-short');
  assert.equal(suggest([], 'csv export timeout').status, 'too-short');
});

test('component question only when suggestions span several components', () => {
  const s = suggest(bugs, 'csv export reports timeout');
  assert.deepEqual(componentChoices(s.results).sort(), ['Exports', 'Reports']);
  assert.deepEqual(componentChoices(s.results.slice(0, 1)), []);
});

test('bugAttributes reads native components and comp- labels', () => {
  const a = bugAttributes({ fields: { components: [{ name: 'Exports' }], labels: ['comp-Web', 'pinpoint-demo'] } });
  assert.deepEqual(a.component, ['Exports', 'Web']);
});
