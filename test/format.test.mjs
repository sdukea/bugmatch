import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../src/lib/engine.js';
import {
  normaliseSettings, validateSettings, candidateJql, customerTitle, fixVersionOf, fixText, waitingText, statusLabel, statusTone, othersWaiting,
  releaseComment, linkedKeys, groupByOrganisation, sharedWords, DEFAULT_SETTINGS,
} from '../src/lib/format.js';

test('settings are normalised and validated', () => {
  const s = normaliseSettings({ devProject: ' td ', supportProject: 'engs', recentFixDays: '999' });
  assert.equal(s.devProject, 'TD');
  assert.equal(s.supportProject, 'ENGS');
  assert.equal(s.recentFixDays, 365);
  assert.deepEqual(validateSettings(s), []);
  assert.ok(validateSettings(normaliseSettings({ devProject: 'TD', supportProject: 'TD' })).length > 0);
  assert.ok(validateSettings(normaliseSettings({ bugFilter: 'labels = x ORDER BY created' })).length > 0);
  assert.ok(validateSettings(normaliseSettings({ customerTitleField: 'description' })).length > 0);
});

test('candidate JQL keeps open and recently fixed bugs, with the optional filter', () => {
  assert.equal(candidateJql(normaliseSettings({})), 'project = "TD" AND (statusCategory != Done OR resolved >= -30d) ORDER BY updated DESC');
  const q = candidateJql(normaliseSettings({ bugFilter: 'issuetype = Bug', recentFixDays: 0 }));
  assert.equal(q, 'project = "TD" AND (issuetype = Bug) AND (statusCategory != Done) ORDER BY updated DESC');
});

test('customer title never falls back to the internal summary when a custom field is configured', () => {
  const s = normaliseSettings({ customerTitleField: 'customfield_10050' });
  assert.equal(customerTitle({ summary: 'NPE in ExportWorker', customfield_10050: 'CSV export fails' }, s), 'CSV export fails');
  assert.equal(customerTitle({ summary: 'NPE in ExportWorker' }, s), null);
  assert.equal(customerTitle({ summary: 'CSV export fails' }, DEFAULT_SETTINGS), 'CSV export fails');
});

test('fix version: earliest unreleased wins, else latest released', () => {
  const v = fixVersionOf({ fixVersions: [{ id: '3', name: '4.3', released: false, releaseDate: '2027-02-01' }, { id: '2', name: '4.2', released: false, releaseDate: '2027-01-05' }] });
  assert.equal(v.name, '4.2');
  assert.equal(fixVersionOf({ fixVersions: [{ id: '1', name: '4.1', released: true, releaseDate: '2026-11-20' }] }).released, true);
  assert.equal(fixVersionOf({}), null);
});

test('fix text reads well in each state', () => {
  assert.equal(fixText({ fixVersion: { name: '4.2', released: false, releaseDate: '2027-01-05' } }), 'Fix planned for 4.2 (5 Jan 2027)');
  assert.equal(fixText({ fixVersion: { name: '4.1', released: true } }), 'Fixed in 4.1');
  assert.equal(fixText({ fixVersion: null, statusCategory: 'indeterminate' }), 'Being worked on');
  assert.equal(fixText({ fixVersion: null, statusCategory: 'new' }), 'Not scheduled yet');
});

test('waiting text and release comment', () => {
  assert.equal(waitingText(null), null);
  assert.equal(waitingText(0), 'No other customers have reported this yet.');
  assert.equal(waitingText(1), '1 other customer has reported this.');
  assert.equal(waitingText(4), '4 other customers have reported this.');
  assert.match(releaseComment('CSV export fails', '4.2'), /"CSV export fails" shipped in version 4.2/);
  assert.match(releaseComment(null, '4.2'), /the problem you reported shipped in version 4.2/);
});

test('linked keys filter by project and de-duplicate', () => {
  const links = [{ outwardIssue: { key: 'TD-1' } }, { inwardIssue: { key: 'ENGS-3' } }, { inwardIssue: { key: 'TD-1' } }, { outwardIssue: { key: 'TDX-9' } }];
  assert.deepEqual(linkedKeys(links, 'TD'), ['TD-1']);
  assert.deepEqual(linkedKeys(links, 'ENGS'), ['ENGS-3']);
  assert.deepEqual(linkedKeys(undefined, 'TD'), []);
});

test('waiting requests group by organisation, largest first', () => {
  const g = groupByOrganisation([
    { key: 'ENGS-1', organisations: ['Acme'] }, { key: 'ENGS-2', organisations: ['Acme'] },
    { key: 'ENGS-3', organisations: ['Globex'] }, { key: 'ENGS-4', organisations: [] },
  ]);
  assert.deepEqual(g.map((x) => [x.organisation, x.count]), [['Acme', 2], ['Globex', 1], ['No organisation', 1]]);
});

test('requests without an organisation are listed last, even when there are more of them', () => {
  const g = groupByOrganisation([
    { key: 'ENGS-1', organisations: [] }, { key: 'ENGS-2', organisations: [] },
    { key: 'ENGS-3', organisations: ['Globex'] },
  ]);
  assert.deepEqual(g.map((x) => x.organisation), ['Globex', 'No organisation']);
});

test('shared words explain a match', () => {
  assert.deepEqual(sharedWords(tokenize, 'export keeps failing on large reports', 'CSV export fails for large reports'), ['export', 'fail', 'large', 'report']);
});

test('a shipped fix reads as released, whatever the bug workflow says', () => {
  const shipped = { status: 'To Do', statusCategory: 'new', fixVersion: { name: '4.2', released: true } };
  assert.equal(statusLabel(shipped), 'Fix released');
  assert.equal(statusTone(shipped), 'success');
  const planned = { status: 'To Do', statusCategory: 'new', fixVersion: { name: '4.3', released: false } };
  assert.equal(statusLabel(planned), 'To Do');
  assert.equal(statusTone(planned), 'default');
  assert.equal(statusTone({ status: 'In Progress', statusCategory: 'indeterminate' }), 'inprogress');
  assert.equal(statusTone({ status: 'Done', statusCategory: 'done' }), 'success');
});

test('the request being asked about is not counted among the customers waiting', () => {
  assert.deepEqual(othersWaiting(['ENGS-30', 'ENGS-35', 'ENGS-31'], 'ENGS-35'), ['ENGS-30', 'ENGS-31']);
  assert.deepEqual(othersWaiting(['ENGS-30', 'ENGS-31'], null), ['ENGS-30', 'ENGS-31']);
});
