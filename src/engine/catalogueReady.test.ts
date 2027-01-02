import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_CONTEXT } from '../data/constants';
import { CATALOGUE_READY_DRUGS } from '../data/catalogueReadyDrugs';
import { NODE_MAP } from '../data/nodes';
import { runQualitativeInference } from './inference';

test('catalogue-ready drugs target existing pathway nodes', () => {
  assert.ok(CATALOGUE_READY_DRUGS.length > 0);
  const missing = CATALOGUE_READY_DRUGS.flatMap((drug) =>
    drug.actions.filter((action) => !NODE_MAP[action.targetNodeId]).map((action) => `${drug.id}->${action.targetNodeId}`),
  );
  assert.deepEqual(missing, []);
});

test('Ramipril inhibits ACE and lowers the displayed blood-pressure direction', () => {
  const res = runQualitativeInference({
    drugIds: ['ramipril'],
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'normal' },
  });
  assert.equal(res.nodeResults.ace.state, '−');
  assert.equal(res.nodeResults.bp.state, '−');
});

test('Bisoprolol antagonises cardiac beta-1 receptors', () => {
  const res = runQualitativeInference({
    drugIds: ['bisoprolol'],
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'unknown' },
  });
  assert.equal(res.nodeResults.beta1_cardiac.state, '−');
});

test('Edoxaban inhibits factor Xa', () => {
  const res = runQualitativeInference({
    drugIds: ['edoxaban'],
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'normal' },
    calculationMode: 'primary',
  });
  assert.equal(res.nodeResults.factor_xa.state, '−');
  assert.equal(res.nodeResults.thrombin.state, '−');
});
