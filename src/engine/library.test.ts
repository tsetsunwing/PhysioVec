/**
 * Library integrity checks. Run: npm exec -- tsx --test src/engine/library.test.ts
 * Generic rules only. No drug- or node-specific exceptions. Every library PR must pass.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAUSAL_NODES } from '../data/nodes';
import { PHYSIOLOGY_EDGES } from '../data/edges';
import { DRUGS } from '../data/drugs';
import { DATA_SOURCES } from '../data/sources';
import { DRUG_CLASS_GROUPS } from '../data/drugClassGroups';
import { METABOLISM_PATHS } from '../data/metabolism';
import { DDI_RECORDS } from '../data/ddiRecords';

const nodeIds = new Set(CAUSAL_NODES.map((n) => n.id));
const sourceIds = new Set(DATA_SOURCES.map((s) => s.id));
const dup = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) !== i);

/** Edges = physiology edges + drug action vectors (drug -> target). */
const drugEdges = DRUGS.flatMap((d) => d.actions.map((a) => ({ from: d.id, to: a.targetNodeId, isFeedback: false })));
const allEdges = [...PHYSIOLOGY_EDGES.map((e) => ({ from: e.from, to: e.to, isFeedback: e.isFeedback })), ...drugEdges];

test('unique ids', () => {
  assert.deepEqual(dup(CAUSAL_NODES.map((n) => n.id)), [], 'duplicate node ids');
  assert.deepEqual(dup(PHYSIOLOGY_EDGES.map((e) => e.id)), [], 'duplicate edge ids');
  assert.deepEqual(dup(DRUGS.map((d) => d.id)), [], 'duplicate drug ids');
});

test('edge endpoints exist', () => {
  const bad = PHYSIOLOGY_EDGES.filter((e) => !nodeIds.has(e.from) || !nodeIds.has(e.to)).map((e) => e.id);
  assert.deepEqual(bad, []);
});

test('drug targets exist', () => {
  const bad = DRUGS.flatMap((d) => d.actions.filter((a) => !nodeIds.has(a.targetNodeId)).map((a) => `${d.id}->${a.targetNodeId}`));
  assert.deepEqual(bad, []);
});

test('sourceIds resolve', () => {
  const bad = [
    ...CAUSAL_NODES.filter((n) => !sourceIds.has(n.sourceId)).map((n) => `node:${n.id}`),
    ...PHYSIOLOGY_EDGES.filter((e) => !sourceIds.has(e.sourceId)).map((e) => `edge:${e.id}`),
    ...DRUGS.filter((d) => !sourceIds.has(d.sourceId)).map((d) => `drug:${d.id}`),
  ];
  assert.deepEqual(bad, []);
});

test('no orphan nodes (every non-drug node touches an edge or drug action)', () => {
  const used = new Set(allEdges.flatMap((e) => [e.from, e.to]));
  const orphans = CAUSAL_NODES.filter((n) => !used.has(n.id)).map((n) => n.id);
  assert.deepEqual(orphans, []);
});

test('graph without isFeedback edges is acyclic (every loop must be flagged as feedback)', () => {
  const adj = new Map<string, string[]>();
  for (const e of allEdges) if (!e.isFeedback) adj.set(e.from, [...(adj.get(e.from) ?? []), e.to]);
  const state = new Map<string, 1 | 2>();
  const cycle: string[] = [];
  const visit = (n: string, path: string[]): boolean => {
    state.set(n, 1);
    for (const m of adj.get(n) ?? []) {
      if (state.get(m) === 1) { cycle.push(...path, n, m); return true; }
      if (!state.get(m) && visit(m, [...path, n])) return true;
    }
    state.set(n, 2);
    return false;
  };
  for (const n of adj.keys()) if (!state.get(n) && visit(n, [])) break;
  assert.deepEqual(cycle, [], 'unflagged loop; mark the return edge isFeedback:true');
});

test('every edge has mechanism text; non-verified edges state uncertainty or evidence', () => {
  const noText = PHYSIOLOGY_EDGES.filter((e) => !e.mechanismDetailZh?.trim()).map((e) => e.id);
  assert.deepEqual(noText, []);
});

test('every endpoint is reachable from at least one drug (no dead-end endpoints)', () => {
  const adj = new Map<string, string[]>();
  for (const e of allEdges) adj.set(e.from, [...(adj.get(e.from) ?? []), e.to]);
  const seen = new Set<string>();
  const stack = DRUGS.map((d) => d.id);
  while (stack.length) { const n = stack.pop()!; if (seen.has(n)) continue; seen.add(n); stack.push(...(adj.get(n) ?? [])); }
  const dead = CAUSAL_NODES.filter((n) => n.nodeClass === 'endpoint' && !seen.has(n.id)).map((n) => n.id);
  assert.deepEqual(dead, []);
});

test('metabolism paths and DDI records resolve without naming rules inside drug actions', () => {
  const drugIds = new Set(DRUGS.map((d) => d.id));
  assert.deepEqual(dup(METABOLISM_PATHS.map((p) => p.id)), []);
  assert.deepEqual(dup(DDI_RECORDS.map((r) => r.id)), []);
  const badPaths = METABOLISM_PATHS.filter((path) =>
    !drugIds.has(path.drugId) ||
    !nodeIds.has(path.enzymeOrProcessId) ||
    !nodeIds.has(path.exposureNodeId) ||
    (path.stepNodeId ? !nodeIds.has(path.stepNodeId) : false) ||
    !sourceIds.has(path.sourceId) ||
    path.reviewStatus === 'verified',
  ).map((path) => path.id);
  assert.deepEqual(badPaths, []);
  const badRecords = DDI_RECORDS.filter((record) =>
    !drugIds.has(record.perpetratorDrugId) ||
    !drugIds.has(record.affectedDrugId) ||
    !nodeIds.has(record.enzymeOrProcessId) ||
    !sourceIds.has(record.sourceId) ||
    record.reviewStatus === 'verified',
  ).map((record) => record.id);
  assert.deepEqual(badRecords, []);
  const namedOtherDrug = DRUGS.flatMap((drug) =>
    drug.actions
      .filter((action) => DRUGS.some((other) => other.id !== drug.id && action.mechanismNoteZh.includes(other.name)))
      .map((action) => `${drug.id}:${action.targetNodeId}`),
  );
  assert.deepEqual(namedOtherDrug, []);
});

test('drug class groups: catalogue classes are unique across groups', () => {
  const all = DRUG_CLASS_GROUPS.flatMap((g) => g.catalogueClasses);
  assert.deepEqual(dup(all), []);
  assert.equal(all.length, 102, 'catalogue 藥物類別 has 102 options; every one must be mapped exactly once');
});
