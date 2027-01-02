import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EMPTY_CONTEXT, formatResultSymbol, formatStateSymbol, getDerivedEvidenceLabelZh } from '../data/constants';
import { normalizePredispositionContext, PREDISPOSITION_SETTINGS } from '../data/predisposition';
import { PredispositionModal } from '../components/PredispositionModal';
import { CASE_MAP } from '../data/cases';
import { DRUG_MAP } from '../data/drugs';
import { CAUSAL_NODES, NODE_MAP } from '../data/nodes';
import { PHYSIOLOGY_EDGES } from '../data/edges';
import { SOURCE_MAP } from '../data/sources';
import {
  createDrugActionEdges,
  runQualitativeInference,
  resolveNodeDefinition,
} from './inference';
import { computeVisibleSubgraph } from './focus';
import { buildOrthogonalLayout, computeDrugIdentityGroupHeaderHeight } from './layout';
import { buildExportBundle } from './export';
import { buildDdiDetailView, projectCompactMainGraph } from './compactGraph';
import { CausalEdge, CausalNode, DrugDefinition, MetabolismPath, SourceReference, WorkspaceTab } from '../types/pharma';

test('Binary predispositions preserve on settings and explicitly map old unknown settings to off', () => {
  const defaults = normalizePredispositionContext(EMPTY_CONTEXT);
  for (const setting of PREDISPOSITION_SETTINGS) {
    assert.equal(defaults[setting.key], setting.offValue);
    const enabled = normalizePredispositionContext({ ...EMPTY_CONTEXT, [setting.key]: setting.onValue });
    assert.equal(enabled[setting.key], setting.onValue);
  }
  assert.deepEqual(normalizePredispositionContext(defaults), defaults);
});

test('Scenario panel contains exactly one binary switch per setting', () => {
  const html = renderToStaticMarkup(createElement(PredispositionModal, {
    open: true,
    context: normalizePredispositionContext({ asthma: 'present' }),
    onChangeContext: () => {},
    onResetAll: () => {},
    onClose: () => {},
  }));
  assert.equal((html.match(/role="switch"/g) ?? []).length, PREDISPOSITION_SETTINGS.length);
  assert.equal((html.match(/aria-checked="true"/g) ?? []).length, 1);
  assert.equal((html.match(/aria-checked="false"/g) ?? []).length, PREDISPOSITION_SETTINGS.length - 1);
  assert.ok(!html.includes('Not set'));
  assert.ok(html.includes('model assumption'));
});

test('Primary mode excludes feedback from calculation; full mode retains feedback and genuine conflicts', () => {
  const context = normalizePredispositionContext({ asthma: 'present' });
  const base = { drugIds: ['propranolol'], context };
  const primary = runQualitativeInference({ ...base, calculationMode: 'primary' });
  const full = runQualitativeInference({ ...base, calculationMode: 'full' });
  const fullHidden = runQualitativeInference({ ...base, calculationMode: 'full', showFeedbackEdges: false });
  assert.equal(primary.calculationMode, 'primary');
  assert.equal(full.calculationMode, 'full');
  assert.ok(primary.activeEdgeIds.every((id) => !primary.edgeResults[id].edge.isFeedback));
  assert.ok(full.activeEdgeIds.some((id) => full.edgeResults[id].edge.isFeedback));
  assert.equal(primary.nodeResults.renin.state, '−');
  assert.equal(full.nodeResults.renin.state, 'undetermined');
  assert.equal(fullHidden.nodeResults.renin.state, full.nodeResults.renin.state);
  assert.ok(primary.warningsZh.some((w) => w.includes('does not calculate feedback')));
  assert.ok(
    primary.activeNodeIds.filter((id) => primary.nodeResults[id].state === 'undetermined').length <
    full.activeNodeIds.filter((id) => full.nodeResults[id].state === 'undetermined').length,
  );
  const competing = runQualitativeInference({
    drugIds: ['propranolol', 'salbutamol'],
    context,
    calculationMode: 'primary',
  });
  assert.equal(competing.nodeResults.beta2_airway.state, 'undetermined');

  const tab: WorkspaceTab = {
    id: 'mode-test',
    label: 'Mode test',
    drugIds: base.drugIds,
    context,
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const layout = buildOrthogonalLayout({
    nodes: primary.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean),
    edges: primary.activeEdgeIds.map((id) => primary.edgeResults[id].edge),
  });
  const exported = buildExportBundle(tab, primary, layout);
  assert.equal(exported.viewMeta.calculationMode, 'primary');
  assert.ok(exported.viewMeta.calculationModeNoteZh.includes('feedback not calculated'));
});

test('Feedback-free pathway direction remains distinct from an uncertain net result', () => {
  const result = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'unknown' },
  });
  assert.equal(result.nodeResults.renin.feedforwardState, '−');
  assert.equal(result.nodeResults.ang_i.feedforwardState, '−');
  assert.equal(result.nodeResults.renin.state, 'undetermined');
  assert.equal(result.nodeResults.ang_i.state, 'undetermined');
  const opposing = runQualitativeInference({
    drugIds: ['propranolol', 'salbutamol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present' },
  });
  assert.equal(opposing.nodeResults.beta2_airway.state, 'undetermined');
  assert.equal(opposing.nodeResults.beta2_airway.feedforwardState, 'undetermined');
});

test('Triple Whammy (depleted): derives all 3 renal pathways, GFR down, AKI risk up, and K+ undetermined', () => {
  const c = CASE_MAP['case-triple-whammy'];
  const res = runQualitativeInference({
    drugIds: c.drugIds,
    context: c.context,
    requiredNodeIds: c.requiredNodeIds,
  });

  // Direct targets & renal pathways
  assert.equal(res.nodeResults.ace.state, '−');
  assert.equal(res.nodeResults.nkcc2.state, '−');
  assert.equal(res.nodeResults.cox_kidney.state, '−');
  assert.equal(res.nodeResults.pge2.state, '−');
  assert.equal(res.nodeResults.afferent_tone.state, '+');
  assert.equal(res.nodeResults.efferent_tone.state, '−');
  assert.equal(res.nodeResults.renal_perfusion.state, '−');
  assert.equal(res.nodeResults.gfr.state, '−');
  assert.equal(res.nodeResults.aki_risk.state, '+');

  // Opposing K+ effects must be undetermined, NOT canceled to 0!
  assert.equal(res.nodeResults.serum_k.state, 'undetermined');

  // Required nodes must all be visible in activeNodeIds
  for (const reqId of c.requiredNodeIds) {
    assert.ok(res.activeNodeIds.includes(reqId), `Missing required node: ${reqId}`);
  }
});

test('Lisinopril monotherapy: ACE degrades Bradykinin (red edge) -> Dry cough risk +; Renin feedback rises', () => {
  const res = runQualitativeInference({
    drugIds: ['lisinopril'],
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'normal' },
  });

  // Check ACE -> Bradykinin edge semantics
  const bkEdge = res.edgeResults['e-ace-bk'];
  assert.ok(bkEdge, 'ACE -> Bradykinin edge must exist');
  assert.equal(bkEdge.edge.direction, 'inhibit');
  assert.equal(bkEdge.edge.verb, 'degrade');

  assert.equal(res.nodeResults.ace.state, '−');
  assert.equal(res.nodeResults.bradykinin.state, '+');
  assert.equal(res.nodeResults.cough_reflex.state, '+');
  assert.equal(res.nodeResults.dry_cough_risk.state, '+');

  // Enzyme block governs Ang II even when feedback raises Renin & Ang I
  assert.equal(res.nodeResults.ang_ii.state, '−');
  assert.equal(res.nodeResults.at1.state, '−');
  assert.equal(res.nodeResults.renin.state, '+');
  assert.equal(res.nodeResults.ang_i.state, '+');
  assert.equal(res.nodeResults.efferent_tone.state, '−');
  assert.equal(res.nodeResults.gfr.state, '−');
});

test('Crucial invariant: renal_perfusion = 0 does NOT force GFR = 0 when efferent tone drops', () => {
  const res = runQualitativeInference({
    drugIds: ['losartan'],
    context: { ...EMPTY_CONTEXT, volume: 'normal' },
    edgesCatalog: [
      {
        id: 'test-at1-eff',
        from: 'at1',
        to: 'efferent_tone',
        direction: 'promote',
        verb: 'regulate',
        isFeedback: false,
        tissue: 'Glomerulus',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismDetailZh: 'Test AT1 -> efferent',
      },
      {
        id: 'test-eff-gfr',
        from: 'efferent_tone',
        to: 'gfr',
        direction: 'promote',
        verb: 'regulate',
        isFeedback: false,
        tissue: 'Glomerulus',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismDetailZh: 'Test efferent -> GFR',
      },
      {
        id: 'test-perf-gfr',
        from: 'renal_perfusion',
        to: 'gfr',
        direction: 'promote',
        verb: 'regulate',
        isFeedback: false,
        tissue: 'Glomerulus',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismDetailZh: 'Test perfusion -> GFR',
      },
    ],
  });
  assert.equal(res.nodeResults.renal_perfusion.state, '0');
  assert.equal(res.nodeResults.efferent_tone.state, '−');
  assert.equal(res.nodeResults.gfr.state, '−');
});

test('Amlodipine: direct Cav1.2 block is -, baroreflex edges are marked feedback, and full convergence resolves +/-/0 cleanly without stale states', () => {
  const res = runQualitativeInference({
    drugIds: ['amlodipine'],
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'normal' },
  });

  assert.equal(res.nodeResults.cav12_vascular.state, '−');
  assert.equal(res.edgeResults['e-bp-sns-fb'].conditionStatus, 'met');
  assert.equal(res.nodeResults.vascular_tone.state, '−');
  assert.equal(res.nodeResults.svr.state, '−');
  assert.equal(res.nodeResults.bp.state, '−');
  assert.equal(res.nodeResults.sympathetic_tone.state, '+');
  assert.equal(res.nodeResults.beta1_cardiac.state, '+');
  assert.equal(res.nodeResults.hr.state, '+');
  assert.equal(res.nodeResults.tachycardia_risk.state, '+');
  assert.equal(res.nodeResults.renin.state, '+');

  // Verify zero stale fromState values across all contributions
  for (const nr of Object.values(res.nodeResults)) {
    for (const c of nr.contributions) {
      if (!c.fromNodeId.startsWith('drug:')) {
        assert.equal(c.fromState, res.nodeResults[c.fromNodeId].state);
      }
    }
  }

  // Confirm baroreflex edge is marked as feedback
  assert.equal(res.edgeResults['e-bp-sns-fb'].edge.isFeedback, true);
  assert.equal(res.edgeResults['e-sns-beta1c'].edge.isFeedback, true);
  // Kidney β1 stays independent (and distinct ID from cardiac β1)
  assert.notEqual('beta1_cardiac', 'beta1_kidney');
});

test('Propranolol + Asthma: β2 airway blocked -> airway tone + -> bronchospasm risk + with context caveat', () => {
  const resAsthma = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present', volume: 'normal', baroreflex: 'normal' },
  });
  const resAbsent = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'absent', volume: 'normal', baroreflex: 'normal' },
  });
  const resUnkBaro = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present', volume: 'normal', baroreflex: 'unknown' },
  });

  assert.equal(resAsthma.nodeResults.beta2_airway.state, '−');
  assert.equal(resAsthma.nodeResults.airway_tone.state, '+');
  assert.equal(resAsthma.nodeResults.bronchospasm_risk.state, '+');
  assert.ok(
    resAsthma.nodeResults.bronchospasm_risk.contextShiftZh?.includes('asthma context'),
    'Asthma present context note must explain baseline sensitivity',
  );
  assert.ok(
    resAbsent.nodeResults.bronchospasm_risk.contextShiftZh?.includes('non-asthma'),
    'Asthma absent context note must distinguish control baseline',
  );
  // Under normal baroreflex, mixed direct drug (−) vs reflex feedback yields '?'; direct drug action stays '−'
  assert.equal(resAsthma.nodeResults.beta1_cardiac.state, 'undetermined');
  assert.equal(resAsthma.nodeResults.hr.state, 'undetermined');
  const directBeta1 = resAsthma.nodeResults.beta1_cardiac.contributions.find(
    (c) => c.drugAbbreviation === 'PRO',
  );
  assert.equal(directBeta1?.impliedEffect, '−');
  assert.ok(resAsthma.nodeResults.beta1_cardiac.uncertaintyReasonsZh.length > 0);
  // Without active baroreflex feedback (baroreflex: 'unknown'), beta1_cardiac and hr resolve cleanly to '−'
  assert.equal(resUnkBaro.nodeResults.beta1_cardiac.state, '−');
  assert.equal(resUnkBaro.nodeResults.hr.state, '−');
});

test('Opposing direct drugs on same receptor (Propranolol + Salbutamol) -> undetermined (never 0)', () => {
  const res = runQualitativeInference({
    drugIds: ['propranolol', 'salbutamol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present' },
  });
  assert.equal(res.nodeResults.beta2_airway.state, 'undetermined');
  assert.equal(res.nodeResults.airway_tone.state, 'undetermined');
  assert.equal(res.nodeResults.bronchospasm_risk.state, 'undetermined');
});

test('Independent opposing pathways on cardiac β1 (Amlodipine + Propranolol) -> undetermined', () => {
  const res = runQualitativeInference({
    drugIds: ['amlodipine', 'propranolol'],
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'normal' },
  });
  assert.equal(res.nodeResults.beta1_cardiac.state, 'undetermined');
  assert.equal(res.nodeResults.hr.state, 'undetermined');
});

test('Shared AT1 node: Lisinopril + Losartan both converge on single AT1 stacked BELOW Ang II in column 3', () => {
  const res = runQualitativeInference({
    drugIds: ['lisinopril', 'losartan'],
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'normal' },
  });

  const at1Occurrences = res.activeNodeIds.filter((id) => id === 'at1').length;
  assert.equal(at1Occurrences, 1, 'Must have exactly one AT1 node');
  assert.equal(res.nodeResults.at1.state, '−');

  const nodes = res.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean);
  const edges = res.activeEdgeIds.map((id) => res.edgeResults[id].edge);
  const layout = buildOrthogonalLayout({ nodes, edges });

  const angIiInfo = layout.nodeToBox['ang_ii'];
  const at1Info = layout.nodeToBox['at1'];
  assert.ok(angIiInfo && at1Info, 'Ang II and AT1 must be placed in layout');
  const angIiBox = layout.boxes.find((b) => b.id === angIiInfo.boxId)!;
  const at1Box = layout.boxes.find((b) => b.id === at1Info.boxId)!;
  assert.equal(at1Box.layer, 2, 'AT1 must stay in Column 3 (layer 2) even when targeted by Losartan');
  assert.equal(angIiBox.layer, 2, 'Ang II must be in Column 3 (layer 2)');
  assert.ok(angIiBox.y < at1Box.y, 'Ang II must be positioned strictly ABOVE AT1 in Column 3');
  assert.equal(layout.validationIssues.length, 0, layout.validationIssues.join('; '));
});

test('Multi-tissue group frames keep independent IDs, ports, and states (Propranolol β1 & β2)', () => {
  const res = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present' },
  });
  const nodes = res.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean);
  const edges = res.activeEdgeIds.map((id) => res.edgeResults[id].edge);
  const layout = buildOrthogonalLayout({ nodes, edges });

  const beta1Group = layout.boxes.find((b) => b.groupKey === 'beta1');
  assert.ok(beta1Group?.isGroup, 'β1 must render as a partitioned multi-tissue group box');
  assert.equal(beta1Group?.members.length, 2);
  assert.deepEqual(
    beta1Group?.members.map((m) => m.node.site).sort(),
    ['Cardiac', 'Kidney'],
  );

  // Confirm no site is labeled Feedback
  for (const n of nodes) {
    assert.notEqual(n.site.toLowerCase(), 'feedback', `Node ${n.id} has invalid site Feedback`);
  }

  // Confirm no duplicate edges or out-of-bounds coordinates
  assert.equal(layout.validationIssues.length, 0);
});

test('Adding a new same-class drug to catalog does NOT alter unaffected baseline cases', () => {
  const baseline = runQualitativeInference({
    drugIds: ['lisinopril', 'furosemide', 'ibuprofen'],
    context: { ...EMPTY_CONTEXT, volume: 'depleted' },
  });

  const extendedCatalog: Record<string, DrugDefinition> = {
    ...DRUG_MAP,
    enalapril: {
      id: 'enalapril',
      name: 'Enalapril',
      abbreviation: 'ENA',
      drugClass: 'ACE inhibitor',
      drugClassZh: '血管張力素轉化酶抑制劑',
      descriptionZh: 'Same-class regression check drug',
      systems: ['cardiovascular', 'renal'],
      sourceId: 'src-chembl-34',
      reviewStatus: 'unverified',
      actions: [
        {
          targetNodeId: 'ace',
          direction: 'inhibit',
          verb: 'inhibit',
          rawActionType: 'INHIBITOR',
          sourceDatabase: 'ChEMBL',
          sourceId: 'src-chembl-34',
          reviewStatus: 'unverified',
          mechanismNoteZh: 'Test same-class ACE inhibitor',
        },
      ],
    },
  };

  const afterAdd = runQualitativeInference({
    drugIds: ['lisinopril', 'furosemide', 'ibuprofen'],
    context: { ...EMPTY_CONTEXT, volume: 'depleted' },
    drugsCatalog: extendedCatalog,
  });

  assert.deepEqual(
    afterAdd.activeNodeIds.map((id) => [id, afterAdd.nodeResults[id].state]).sort(),
    baseline.activeNodeIds.map((id) => [id, baseline.nodeResults[id].state]).sort(),
  );
});

test('NSAID airway sensitivity context gates leukotriene shunt cleanly (absent vs present vs unknown)', () => {
  const notSens = runQualitativeInference({
    drugIds: ['ibuprofen'],
    context: { ...EMPTY_CONTEXT, nsaidSensitivity: 'absent' },
  });
  const sens = runQualitativeInference({
    drugIds: ['ibuprofen'],
    context: { ...EMPTY_CONTEXT, nsaidSensitivity: 'present' },
  });
  const unk = runQualitativeInference({
    drugIds: ['ibuprofen'],
    context: { ...EMPTY_CONTEXT, nsaidSensitivity: 'unknown' },
  });

  assert.equal(notSens.edgeResults['e-coxair-lt'].active, false);
  assert.equal(sens.edgeResults['e-coxair-lt'].active, true);
  assert.equal(sens.nodeResults.leukotrienes.state, '+');
  assert.equal(sens.nodeResults.airway_tone.state, '+');

  // unknown keeps unmet conditional edge inactive (0); '?' is reserved strictly for mixed responses
  assert.equal(unk.edgeResults['e-coxair-lt'].active, false);
  assert.equal(unk.edgeResults['e-coxair-lt'].conditionStatus, 'unknown');
  assert.equal(unk.nodeResults.leukotrienes.state, '0');
  assert.equal(unk.nodeResults.airway_tone.state, '0');
  assert.ok(unk.defaultsUsedZh.some((d) => d.includes('NSAID airway sensitivity')));
});

test('Compact 5-column layout invariants: 5 headers, no forced 88px min height, zero collisions on priority cases', () => {
  const priorityIds = ['case-triple-whammy', 'case-amlodipine', 'case-propranolol-asthma'];

  for (const caseId of priorityIds) {
    const c = CASE_MAP[caseId];
    const res = runQualitativeInference({
      drugIds: c.drugIds,
      context: c.context,
      requiredNodeIds: c.requiredNodeIds,
    });
    const nodes = res.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean);
    const edges = res.activeEdgeIds.map((id) => res.edgeResults[id].edge);
    const layout = buildOrthogonalLayout({ nodes, edges });

    assert.equal(layout.layerHeaders.length, 5, `${caseId} must have exactly 5 column headers`);
    assert.equal(
      layout.validationIssues.length,
      0,
      `${caseId} layout validationIssues: ${layout.validationIssues.join('; ')}`,
    );

    const hasCompactNode = layout.boxes.some((b) => !b.isGroup && b.height < 88);
    assert.ok(hasCompactNode, `${caseId} must use compact content-fitted node heights (< 88px)`);

    for (const box of layout.boxes) {
      assert.equal(box.width, 220, `Box ${box.id} must be 220px wide`);
      assert.ok(box.layer >= 0 && box.layer <= 4, `Box ${box.id} layer ${box.layer} must stay within 0..4`);
      for (const m of box.members) {
        if (m.node.nodeClass === 'drug') {
          assert.equal(box.layer, 0, `Drug ${m.node.id} must sit in Column 1 (layer 0)`);
          assert.ok(
            m.node.drugClass && m.node.drugClass.length > 0,
            `Drug ${m.node.id} must specify drugClass`,
          );
        }
        if (m.node.kind === 'endpoint') {
          assert.equal(box.layer, 4, `Endpoint ${m.node.id} must sit in Column 5 (layer 4)`);
        }
      }
    }
  }
});

test('Visibility default: empty hidden/isolated returns complete graph cleanly', () => {
  const c = CASE_MAP['case-triple-whammy'];
  const full = runQualitativeInference({
    drugIds: c.drugIds,
    context: c.context,
    requiredNodeIds: c.requiredNodeIds,
  });

  const baseline = computeVisibleSubgraph({
    fullInference: full,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  });

  assert.equal(baseline.isFiltered, false);
  assert.equal(baseline.isIsolated, false);
  assert.equal(baseline.hiddenNodeCount, 0);
  assert.equal(baseline.visibleNodeIds.length, full.activeNodeIds.length);
});

test('Manual hide Column 5 (aki_risk): hides ONLY aki_risk, keeps GFR and Col 2-3 mechanisms', () => {
  const c = CASE_MAP['case-triple-whammy'];
  const full = runQualitativeInference({
    drugIds: c.drugIds,
    context: c.context,
    requiredNodeIds: c.requiredNodeIds,
  });

  const res = computeVisibleSubgraph({
    fullInference: full,
    hiddenNodeIds: ['aki_risk'],
  });

  assert.equal(res.isFiltered, true);
  assert.equal(res.nodeStatusMap.aki_risk, 'manual-hidden');
  assert.equal(res.visibleNodeIds.includes('aki_risk'), false, 'User choice overrides requiredNodeIds');
  assert.equal(res.visibleNodeIds.includes('gfr'), true, 'Col 4 GFR must remain visible');
  assert.equal(res.visibleNodeIds.includes('cox_kidney'), true, 'Col 2 COX must remain visible');
  assert.equal(res.visibleNodeIds.includes('pge2'), true, 'Col 3 PGE2 must remain visible');
  assert.equal(res.hiddenNodeCount, 1);
});

test('Manual hide Column 4 (gfr): auto-hides downstream aki_risk (upstream-hidden) while keeping Col 2-3', () => {
  const c = CASE_MAP['case-triple-whammy'];
  const full = runQualitativeInference({
    drugIds: c.drugIds,
    context: c.context,
    requiredNodeIds: c.requiredNodeIds,
  });

  const res = computeVisibleSubgraph({
    fullInference: full,
    hiddenNodeIds: ['gfr'],
  });

  assert.equal(res.nodeStatusMap.gfr, 'manual-hidden');
  assert.equal(res.nodeStatusMap.aki_risk, 'upstream-hidden');
  assert.deepEqual(res.hiddenBlockersMap.aki_risk, ['gfr']);
  assert.equal(res.visibleNodeIds.includes('gfr'), false);
  assert.equal(res.visibleNodeIds.includes('aki_risk'), false);
  assert.equal(res.visibleNodeIds.includes('cox_kidney'), true, 'Col 2 COX must stay visible');
  assert.equal(res.visibleNodeIds.includes('pge2'), true, 'Col 3 PGE2 must stay visible');
  assert.equal(res.visibleNodeIds.includes('nkcc2'), true, 'Col 2 NKCC2 must stay visible');
  assert.equal(res.visibleNodeIds.includes('efferent_tone'), true, 'Upstream Col 4 efferent_tone stays visible');
  assert.equal(res.nodeStatusMap.renal_clearance_capacity, 'upstream-hidden');
  assert.ok(res.hiddenNodeCount >= 3);
});

test('Multi-parent endpoint retention: hiding platelet_function keeps bleeding_risk through fibrin clot and keeps gi_bleeding_risk', () => {
  const c = CASE_MAP['case-triple-whammy'];
  const full = runQualitativeInference({
    drugIds: c.drugIds,
    context: c.context,
    requiredNodeIds: c.requiredNodeIds,
  });

  const hidePlt = computeVisibleSubgraph({
    fullInference: full,
    hiddenNodeIds: ['platelet_function'],
  });

  assert.equal(hidePlt.nodeStatusMap.platelet_function, 'manual-hidden');
  assert.equal(hidePlt.nodeStatusMap.bleeding_risk, 'visible');
  assert.equal(hidePlt.visibleNodeIds.includes('bleeding_risk'), true, 'bleeding risk stays visible through fibrin clot stability');
  assert.equal(
    hidePlt.visibleNodeIds.includes('gi_bleeding_risk'),
    true,
    'GI bleeding risk must stay visible via gastric_mucosal_defense',
  );
  assert.equal(hidePlt.visibleNodeIds.includes('cox_platelet'), true, 'Col 2 COX_platelet stays visible');
  assert.equal(hidePlt.visibleNodeIds.includes('txa2'), true, 'Col 3 TXA2 stays visible');

  // Hiding BOTH upstream parents hides gi_bleeding_risk cleanly
  const hideBoth = computeVisibleSubgraph({
    fullInference: full,
    hiddenNodeIds: ['platelet_function', 'gastric_mucosal_defense'],
  });
  assert.equal(hideBoth.nodeStatusMap.gi_bleeding_risk, 'upstream-hidden');
  assert.equal(hideBoth.visibleNodeIds.includes('gi_bleeding_risk'), false);
});

test('Isolate branch (僅顯示此分支): dry_cough_risk cleans unrelated drugs/targets/required nodes without mutating inference', () => {
  const c = CASE_MAP['case-triple-whammy'];
  const full = runQualitativeInference({
    drugIds: c.drugIds,
    context: c.context,
    requiredNodeIds: c.requiredNodeIds,
  });
  const snapshotWarnings = [...full.warningsZh];
  const snapshotStates = Object.fromEntries(
    full.activeNodeIds.map((id) => [id, full.nodeResults[id].state]),
  );

  const coughOnly = computeVisibleSubgraph({
    fullInference: full,
    isolatedBranchIds: ['dry_cough_risk'],
  });

  assert.equal(coughOnly.isIsolated, true);
  assert.equal(coughOnly.isFiltered, true);
  assert.ok(coughOnly.visibleNodeIds.includes('drug:lisinopril'));
  assert.ok(coughOnly.visibleNodeIds.includes('ace'));
  assert.ok(coughOnly.visibleNodeIds.includes('bradykinin'));
  assert.ok(coughOnly.visibleNodeIds.includes('airway_sensory_nerve'));
  assert.ok(coughOnly.visibleNodeIds.includes('cough_reflex'));
  assert.ok(coughOnly.visibleNodeIds.includes('dry_cough_risk'));

  // Unrelated branches and case-required renal nodes cleanly prune when isolating Dry cough risk
  assert.equal(coughOnly.visibleNodeIds.includes('drug:furosemide'), false);
  assert.equal(coughOnly.visibleNodeIds.includes('drug:ibuprofen'), false);
  assert.equal(coughOnly.visibleNodeIds.includes('nkcc2'), false);
  assert.equal(coughOnly.visibleNodeIds.includes('cox_kidney'), false);
  assert.equal(coughOnly.visibleNodeIds.includes('gfr'), false);
  assert.equal(coughOnly.visibleNodeIds.includes('aki_risk'), false);
  assert.equal(coughOnly.nodeStatusMap.aki_risk, 'outside-branch');

  // Verify non-mutation of underlying inference & warnings
  assert.deepEqual(full.warningsZh, snapshotWarnings);
  for (const id of full.activeNodeIds) {
    assert.equal(full.nodeResults[id].state, snapshotStates[id]);
  }

  // Isolating AKI risk collapses GI & Platelet rows inside COX multi-tissue box, keeping only Kidney
  const akiOnly = computeVisibleSubgraph({
    fullInference: full,
    isolatedBranchIds: ['aki_risk'],
  });
  assert.equal(akiOnly.visibleNodeIds.includes('cox_kidney'), true);
  assert.equal(akiOnly.visibleNodeIds.includes('cox_gi'), false);
  assert.equal(akiOnly.visibleNodeIds.includes('cox_platelet'), false);

  const akiNodes = akiOnly.visibleNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean);
  const akiEdges = akiOnly.visibleEdgeIds.map((id) => full.edgeResults[id].edge);
  const layout = buildOrthogonalLayout({ nodes: akiNodes, edges: akiEdges });
  const coxBox = layout.boxes.find((b) => b.groupKey === 'cox');
  assert.ok(coxBox && coxBox.members.length === 1 && coxBox.members[0].node.site === 'Kidney');
  assert.equal(layout.layerHeaders.length, 5);
  assert.equal(layout.validationIssues.length, 0, layout.validationIssues.join('; '));
});

test('Isolate branch (Amlodipine): preserves baroreflex feedback for Tachycardia risk and collapses it for Peripheral edema', () => {
  const c = CASE_MAP['case-amlodipine'];
  const full = runQualitativeInference({
    drugIds: c.drugIds,
    context: c.context,
    requiredNodeIds: c.requiredNodeIds,
  });

  const tachyOnly = computeVisibleSubgraph({
    fullInference: full,
    isolatedBranchIds: ['tachycardia_risk'],
    showFeedbackEdges: true,
  });
  assert.ok(tachyOnly.visibleNodeIds.includes('bp'));
  assert.ok(tachyOnly.visibleNodeIds.includes('sympathetic_tone'));
  assert.ok(tachyOnly.visibleNodeIds.includes('beta1_cardiac'));
  assert.ok(tachyOnly.visibleNodeIds.includes('hr'));
  assert.ok(tachyOnly.visibleNodeIds.includes('tachycardia_risk'));
  assert.equal(tachyOnly.visibleNodeIds.includes('peripheral_edema_risk'), false);

  const edemaOnly = computeVisibleSubgraph({
    fullInference: full,
    isolatedBranchIds: ['peripheral_edema_risk'],
    showFeedbackEdges: true,
  });
  assert.ok(edemaOnly.visibleNodeIds.includes('cav12_vascular'));
  assert.ok(edemaOnly.visibleNodeIds.includes('peripheral_edema_risk'));
  assert.equal(edemaOnly.visibleNodeIds.includes('sympathetic_tone'), false);
  assert.equal(edemaOnly.visibleNodeIds.includes('tachycardia_risk'), false);
});

test('Routing Req 1-6: complete Furosemide (normal & depleted) and Triple Whammy pass ports, multi-tissue, corridor balance, bridges, labels, and dashed feedback', () => {
  const suites = [
    {
      name: 'Furosemide (normal)',
      drugIds: ['furosemide'],
      context: { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const },
    },
    {
      name: 'Furosemide (depleted)',
      drugIds: ['furosemide'],
      context: { ...EMPTY_CONTEXT, volume: 'depleted' as const, baroreflex: 'normal' as const },
    },
    {
      name: 'Triple Whammy (depleted)',
      drugIds: CASE_MAP['case-triple-whammy'].drugIds,
      context: CASE_MAP['case-triple-whammy'].context,
    },
  ];

  for (const s of suites) {
    const res = runQualitativeInference({ drugIds: s.drugIds, context: s.context });
    const nodes = res.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean);
    const edges = res.activeEdgeIds.map((id) => res.edgeResults[id].edge);
    const layout = buildOrthogonalLayout({ nodes, edges });

    assert.equal(layout.layerHeaders.length, 5, `${s.name}: 5 columns`);
    assert.equal(
      layout.validationIssues.length,
      0,
      `${s.name} validationIssues: ${layout.validationIssues.join('; ')}`,
    );

    // Req 1: No two edges share any port coordinate; incoming + outgoing on same side are grouped cleanly
    const sideBuckets = new Map<string, number[]>();
    const allPortKeys = new Set<string>();
    const registerPort = (nodeId: string, boxId: string, pt: { x: number; y: number }) => {
      const box = layout.boxes.find((b) => b.id === boxId)!;
      const info = layout.nodeToBox[nodeId];
      const pk = `${Math.round(pt.x * 10)},${Math.round(pt.y * 10)}`;
      assert.equal(allPortKeys.has(pk), false, `${s.name}: duplicate port at ${pk} on ${nodeId}`);
      allPortKeys.add(pk);

      let side: 'left' | 'right' | 'top' | 'bottom';
      let pos: number;
      let start: number;
      let span: number;
      if (Math.abs(pt.x - box.x) < 0.5) {
        side = 'left';
        pos = pt.y;
        start = info.memberY;
        span = info.memberHeight;
      } else if (Math.abs(pt.x - (box.x + box.width)) < 0.5) {
        side = 'right';
        pos = pt.y;
        start = info.memberY;
        span = info.memberHeight;
      } else if (Math.abs(pt.y - box.y) < 0.5) {
        side = 'top';
        pos = pt.x;
        start = box.x;
        span = box.width;
      } else {
        side = 'bottom';
        pos = pt.x;
        start = box.x;
        span = box.width;
      }

      // Req 2 & 3: multi-tissue nodes connect strictly to their own tissue section's boundary
      if (box.isGroup) {
        if (side === 'left' || side === 'right') {
          assert.ok(
            pt.y >= info.memberY + 0.5 && pt.y <= info.memberY + info.memberHeight - 0.5,
            `${s.name}: port on ${nodeId} (${pt.y}) escaped section [${info.memberY}, ${info.memberY + info.memberHeight}]`,
          );
        } else if (side === 'top') {
          assert.equal(box.members[0].nodeId, nodeId, `${s.name}: only topmost section of ${box.id} may use top port`);
          assert.ok(Math.abs(pt.y - info.memberY) < 0.5, `${s.name}: top port on ${nodeId} must sit on its top boundary`);
        } else {
          assert.equal(box.members[box.members.length - 1].nodeId, nodeId, `${s.name}: only bottommost section of ${box.id} may use bottom port`);
          assert.ok(Math.abs(pt.y - (info.memberY + info.memberHeight)) < 0.5, `${s.name}: bottom port on ${nodeId} must sit on its bottom boundary`);
        }
      }

      const key = `${nodeId}::${side}::${start}::${span}`;
      const list = sideBuckets.get(key) ?? [];
      list.push(pos);
      sideBuckets.set(key, list);
    };

    for (const ep of layout.edges) {
      registerPort(ep.fromNodeId, ep.fromBoxId, ep.fromPort);
      registerPort(ep.toNodeId, ep.toBoxId, ep.toPort);
    }

    // Check exact centre for 1 edge, symmetric ~1/3 & 2/3 for 2, evenly distributed for >=2
    sideBuckets.forEach((coords, key) => {
      const [, , startStr, spanStr] = key.split('::');
      const start = Number(startStr);
      const span = Number(spanStr);
      coords.sort((a, b) => a - b);
      if (coords.length === 1) {
        assert.ok(
          Math.abs(coords[0] - (start + span / 2)) < 0.6,
          `${s.name} ${key}: single port must sit at exact center`,
        );
      } else {
        const offsets = coords.map((c) => c - start);
        const cornerPad = Math.min(8, Math.max(4, span * 0.08));
        const usable = Math.max(8, span - cornerPad * 2);
        for (let i = 0; i < coords.length; i++) {
          const expected = cornerPad + ((i + 1) / (coords.length + 1)) * usable;
          assert.ok(
            Math.abs(offsets[i] - expected) < 0.6,
            `${s.name} ${key}: port ${i}/${coords.length} offset ${offsets[i]} != ${expected}`,
          );
        }
      }
    });

    // Req 3: Balanced left & right corridors in Column 4 (skip wires exit bottom, enter top, and balance left/right vertical rails)
    const col4Ids = new Set(
      layout.boxes.filter((b) => b.layer === 3).flatMap((b) => b.members.map((m) => m.nodeId)),
    );
    let leftCorridor = 0;
    let rightCorridor = 0;
    for (const ep of layout.edges) {
      if (col4Ids.has(ep.fromNodeId) && col4Ids.has(ep.toNodeId) && !ep.isFeedback) {
        const box = layout.boxes.find((b) => b.id === ep.fromBoxId)!;
        const railPt = ep.points.find((p) => p.x < box.x - 10 || p.x > box.x + box.width + 10);
        if (railPt) {
          if (railPt.x < box.x - 10) leftCorridor += 1;
          else rightCorridor += 1;
        }
      }
    }
    assert.ok(leftCorridor >= 2 && rightCorridor >= 2, `${s.name}: Col 4 must balance left (${leftCorridor}) & right (${rightCorridor}) corridors`);

    // Req 4 & 5: Bridges clear of nodes/ports/corners, encoded in SVG arc pathD; verbs sit on own edge & clear of bridges
    const allBridges = layout.edges.flatMap((ep) => ep.bridges ?? []);
    assert.ok(allBridges.length > 0, `${s.name}: expected crossing bridges on complex graph`);
    assert.ok(
      layout.edges.some((ep) => (ep.bridges?.length ?? 0) > 0 && ep.pathD.includes(' A ')),
      `${s.name}: bridge paths must emit SVG arc commands`,
    );
    for (const ep of layout.edges) {
      const lp = ep.labelPoint;
      let onOwnSegment = false;
      for (let i = 0; i < ep.points.length - 1; i++) {
        const a = ep.points[i];
        const b = ep.points[i + 1];
        if (Math.abs(a.y - b.y) < 0.6 && Math.abs(lp.y - a.y) < 1 && lp.x >= Math.min(a.x, b.x) - 1 && lp.x <= Math.max(a.x, b.x) + 1) {
          onOwnSegment = true;
        }
        if (Math.abs(a.x - b.x) < 0.6 && Math.abs(lp.x - a.x) < 1 && lp.y >= Math.min(a.y, b.y) - 1 && lp.y <= Math.max(a.y, b.y) + 1) {
          onOwnSegment = true;
        }
      }
      assert.ok(onOwnSegment, `${s.name}: verb label for ${ep.edgeId} must sit on its own edge segment`);
    }

    // Req 6: Feedback edges remain dashed/marked
    const fbCount = layout.edges.filter((ep) => ep.isFeedback).length;
    const expectedFeedback = s.name.startsWith('Triple Whammy') ? 6 : 4;
    assert.equal(fbCount, expectedFeedback, `${s.name}: expected ${expectedFeedback} active feedback edges`);
  }
});

test('Multi-tissue section expands height when 4 edges share one side of a single section', () => {
  const coxKidney = resolveNodeDefinition('cox_kidney')!;
  const coxGi = resolveNodeDefinition('cox_gi')!;
  const d1 = resolveNodeDefinition('drug:ibuprofen')!;
  const t1 = resolveNodeDefinition('pge2')!;
  const t2 = resolveNodeDefinition('txa2')!;
  const t3 = resolveNodeDefinition('gfr')!;
  const mkEdge = (id: string, from: string, to: string) => ({
    id,
    from,
    to,
    direction: 'inhibit' as const,
    verb: 'inhibit' as const,
    isFeedback: false,
    tissue: 'Kidney',
    sourceId: 'src-curated-nsaid',
    reviewStatus: 'verified' as const,
    mechanismDetailZh: id,
  });

  const layout = buildOrthogonalLayout({
    nodes: [d1, coxKidney, coxGi, t1, t2, t3],
    edges: [
      mkEdge('e1', d1.id, coxKidney.id),
      mkEdge('e2', coxKidney.id, t1.id),
      mkEdge('e3', coxKidney.id, t2.id),
      mkEdge('e4', coxKidney.id, t3.id),
      mkEdge('e5', coxKidney.id, 'pge2'),
    ],
  });

  const info = layout.nodeToBox[coxKidney.id];
  assert.ok(info.memberHeight >= 75, `Expected section height expansion for 4 right-side ports, got ${info.memberHeight}`);
  const rightPorts = layout.edges
    .filter((ep) => ep.fromNodeId === coxKidney.id)
    .map((ep) => ep.fromPort.y)
    .sort((a, b) => a - b);
  assert.equal(rightPorts.length, 4);
  for (let i = 1; i < rightPorts.length; i++) {
    assert.ok(rightPorts[i] - rightPorts[i - 1] >= 13.5, `Ports must stay >= 14px apart: ${rightPorts}`);
  }
});

test('Col 3 receptors/mediators vs Col 4 Physiology (incl. Sympathetic tone), top-to-bottom causal order, and pathway centering', () => {
  const tw = CASE_MAP['case-triple-whammy'];
  const twRes = runQualitativeInference({ drugIds: tw.drugIds, context: tw.context });
  const twNodes = twRes.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean);
  const twEdges = twRes.activeEdgeIds.map((id) => twRes.edgeResults[id].edge);
  const twLayout = buildOrthogonalLayout({ nodes: twNodes, edges: twEdges });

  // Sympathetic tone must be in Col 4 (layer 3)
  const snsInfo = twLayout.nodeToBox['sympathetic_tone'];
  assert.ok(snsInfo, 'Sympathetic tone must exist');
  const snsBox = twLayout.boxes.find((b) => b.id === snsInfo.boxId)!;
  assert.equal(snsBox.layer, 3, 'Sympathetic tone is a physiological response and must sit in Column 4 (layer 3)');

  // All physiology-kind nodes stay in Col 4; Col 3 stays mediators & receptors only
  for (const box of twLayout.boxes) {
    for (const m of box.members) {
      if (m.node.kind === 'physiology') {
        assert.equal(box.layer, 3, `Physiology node ${m.nodeId} must be in Col 4`);
      }
    }
  }

  // Within Col 3 & Col 4, all forward same-column edges flow strictly top-to-bottom
  for (const ep of twLayout.edges) {
    if (ep.isFeedback) continue;
    const fBox = twLayout.boxes.find((b) => b.id === ep.fromBoxId)!;
    const tBox = twLayout.boxes.find((b) => b.id === ep.toBoxId)!;
    if (fBox.layer === tBox.layer && fBox.id !== tBox.id) {
      assert.ok(
        fBox.y < tBox.y,
        `Same-column forward edge ${ep.edgeId} in Col ${fBox.layer + 1} must flow top-to-bottom (${fBox.title} @ ${fBox.y} < ${tBox.title} @ ${tBox.y})`,
      );
    }
  }

  // Furosemide drug box centers near the vertical middle of its pathways (not pinned to top-left corner)
  const furRes = runQualitativeInference({
    drugIds: ['furosemide'],
    context: { ...EMPTY_CONTEXT, volume: 'normal' },
  });
  const furNodes = furRes.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean);
  const furEdges = furRes.activeEdgeIds.map((id) => furRes.edgeResults[id].edge);
  const furLayout = buildOrthogonalLayout({ nodes: furNodes, edges: furEdges });
  const furBox = furLayout.boxes.find((b) => b.id === 'box:drug:furosemide')!;
  assert.ok(
    furBox.y > furLayout.contentTopY + 150,
    `Furosemide (${furBox.y}) should center near its pathways rather than pinning at top (${furLayout.contentTopY})`,
  );
  assert.equal(furLayout.validationIssues.length, 0, furLayout.validationIssues.join('; '));
});

test('All downstream nodes live in Col 4, consistent forward sides (Right->Left, Bottom->Top), Primary endpoint centering, and horizontal straightening', () => {
  // 1. Triple Whammy with Primary Endpoint = aki_risk
  const tw = CASE_MAP['case-triple-whammy'];
  const twRes = runQualitativeInference({
    drugIds: tw.drugIds,
    context: tw.context,
    requiredNodeIds: tw.requiredNodeIds,
  });
  const twNodes = twRes.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean);
  const twEdges = twRes.activeEdgeIds.map((id) => twRes.edgeResults[id].edge);
  const twLayout = buildOrthogonalLayout({
    nodes: twNodes,
    edges: twEdges,
    primaryEndpointId: tw.primaryEndpointId,
  });

  assert.equal(twLayout.validationIssues.length, 0, twLayout.validationIssues.join('; '));

  // Every physiological variable node (Sympathetic tone, Airway sensory nerve activity, etc.) must live in Col 4 (layer 3)
  for (const box of twLayout.boxes) {
    for (const m of box.members) {
      if (m.node.nodeClass === 'variable' || m.node.nodeClass === 'downstream' || m.node.nodeClass === 'process') {
        assert.equal(box.layer, 3, `Physiological node ${m.nodeId} must be in Column 4 (layer 3)`);
      }
    }
  }

  // Airway sensory nerve -> Cough reflex must flow top-to-bottom cleanly inside Col 4
  const sensoryBox = twLayout.boxes.find((b) => b.id === 'box:airway_sensory_nerve')!;
  const coughBox = twLayout.boxes.find((b) => b.id === 'box:cough_reflex')!;
  assert.equal(sensoryBox.layer, 3);
  assert.equal(coughBox.layer, 3);
  assert.ok(sensoryBox.y < coughBox.y, 'Airway sensory nerve must sit above Cough reflex in Col 4');

  // Consistent forward edge sides: cross-col Right->Left, same-col Bottom->Top
  for (const ep of twLayout.edges) {
    if (ep.isFeedback) continue;
    const fBox = twLayout.boxes.find((b) => b.id === ep.fromBoxId)!;
    const tBox = twLayout.boxes.find((b) => b.id === ep.toBoxId)!;
    if (fBox.layer < tBox.layer) {
      assert.ok(Math.abs(ep.fromPort.x - (fBox.x + fBox.width)) < 0.6, `${ep.edgeId} must exit right side`);
      assert.ok(Math.abs(ep.toPort.x - tBox.x) < 0.6, `${ep.edgeId} must enter left side`);
    } else if (fBox.layer === tBox.layer && fBox.id !== tBox.id) {
      assert.ok(Math.abs(ep.fromPort.y - (fBox.y + fBox.height)) < 0.6, `${ep.edgeId} same-col must exit bottom side`);
      assert.ok(Math.abs(ep.toPort.y - tBox.y) < 0.6, `${ep.edgeId} same-col must enter top side`);
    }
  }

  // Primary endpoint renal cluster & GFR ≈ AKI risk height alignment
  const gfrBox = twLayout.boxes.find((b) => b.id === 'box:gfr')!;
  const akiBox = twLayout.boxes.find((b) => b.id === 'box:aki_risk')!;
  const gfrCenterY = gfrBox.y + gfrBox.height / 2;
  const akiCenterY = akiBox.y + akiBox.height / 2;
  assert.ok(Math.abs(gfrCenterY - akiCenterY) < 25, `GFR (${gfrCenterY}) and AKI risk (${akiCenterY}) should align at similar height`);
  const gfrAkiEdge = twLayout.edges.find((e) => e.edgeId === 'e-gfr-aki')!;
  assert.equal(gfrAkiEdge.points.length, 2, 'GFR -> AKI risk should be a straight horizontal edge');

  // Straight 0-bend single-outgoing edges on default Triple Whammy (where nsaidSensitivity=unknown leaves cox_airway inactive -> 3 outgoing edges on Ibuprofen)
  for (const eid of ['drug-edge:furosemide:nkcc2:0', 'drug-edge:ibuprofen:cox_gi:1']) {
    const ep = twLayout.edges.find((e) => e.edgeId === eid);
    assert.ok(ep, `Missing edge ${eid}`);
    assert.equal(ep.points.length, 2, `${eid} should be dead straight horizontal (2 points)`);
    assert.ok(Math.abs(ep.fromPort.y - ep.toPort.y) < 0.8, `${eid} dy=${ep.toPort.y - ep.fromPort.y}`);
  }
  const lisAce = twLayout.edges.find((e) => e.edgeId === 'drug-edge:lisinopril:ace:0');
  assert.ok(lisAce, 'Missing edge drug-edge:lisinopril:ace:0');
  assert.equal(twLayout.validationIssues.length, 0, twLayout.validationIssues.join('; '));
  assert.equal(
    twLayout.edges.some((e) => e.edgeId === 'drug-edge:ibuprofen:cox_airway:3'),
    false,
    'nsaidSensitivity=unknown keeps conditional ibuprofen->cox_airway inactive',
  );
  // With explicit nsaidSensitivity='present', Ibuprofen activates 4th cox_airway edge cleanly
  const twPresRes = runQualitativeInference({
    drugIds: tw.drugIds,
    context: { ...tw.context, nsaidSensitivity: 'present' },
    requiredNodeIds: tw.requiredNodeIds,
  });
  const twPresLayout = buildOrthogonalLayout({
    nodes: twPresRes.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean),
    edges: twPresRes.activeEdgeIds.map((id) => twPresRes.edgeResults[id].edge),
    primaryEndpointId: tw.primaryEndpointId,
  });
  assert.ok(
    twPresLayout.edges.some((e) => e.edgeId === 'drug-edge:ibuprofen:cox_airway:3'),
    'nsaidSensitivity=present activates ibuprofen->cox_airway',
  );
  // With explicit nsaidSensitivity='absent', Ibuprofen has 3 outgoing edges and the odd-middle cox_gi edge is dead straight
  const twAbsRes = runQualitativeInference({
    drugIds: tw.drugIds,
    context: { ...tw.context, nsaidSensitivity: 'absent' },
    requiredNodeIds: tw.requiredNodeIds,
  });
  const twAbsLayout = buildOrthogonalLayout({
    nodes: twAbsRes.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean),
    edges: twAbsRes.activeEdgeIds.map((id) => twAbsRes.edgeResults[id].edge),
    primaryEndpointId: tw.primaryEndpointId,
  });
  const ibuCoxGiAbs = twAbsLayout.edges.find((e) => e.edgeId === 'drug-edge:ibuprofen:cox_gi:1');
  assert.ok(ibuCoxGiAbs, 'Missing drug-edge:ibuprofen:cox_gi:1 under nsaidSensitivity=absent');
  assert.equal(ibuCoxGiAbs.points.length, 2, 'ibuprofen->cox_gi should be dead straight (2 points) with 3 outgoing edges');
  assert.ok(Math.abs(ibuCoxGiAbs.fromPort.y - ibuCoxGiAbs.toPort.y) < 0.8);

  // Secondary endpoints stay visible both above and below AKI risk
  const epCol = twLayout.boxes.filter((b) => b.layer === 4).sort((a, b) => a.y - b.y);
  const akiIdx = epCol.findIndex((b) => b.id === 'box:aki_risk');
  assert.ok(akiIdx > 0 && akiIdx < epCol.length - 1, `Primary aki_risk (idx ${akiIdx}) should have secondary endpoints above & below`);

  // 2. Standalone Furosemide (no primaryEndpointId) stays balanced and straight
  const furRes = runQualitativeInference({ drugIds: ['furosemide'], context: { ...EMPTY_CONTEXT, volume: 'normal' } });
  const furLayout = buildOrthogonalLayout({
    nodes: furRes.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean),
    edges: furRes.activeEdgeIds.map((id) => furRes.edgeResults[id].edge),
  });
  assert.equal(furLayout.validationIssues.length, 0, furLayout.validationIssues.join('; '));
  const furNkcc2 = furLayout.edges.find((e) => e.edgeId === 'drug-edge:furosemide:nkcc2:0')!;
  const furGfrAki = furLayout.edges.find((e) => e.edgeId === 'e-gfr-aki')!;
  assert.equal(furNkcc2.points.length, 2, 'Standalone Furosemide -> NKCC2 should be dead straight');
  assert.ok(furGfrAki, 'Standalone Furosemide GFR -> AKI risk edge must remain');
  assert.equal(furLayout.validationIssues.length, 0, furLayout.validationIssues.join('; '));

  // 3. Cycle-safe feedback primary endpoint tracing (Amlodipine -> tachycardia_risk)
  const aml = CASE_MAP['case-amlodipine'];
  const amlRes = runQualitativeInference({ drugIds: aml.drugIds, context: aml.context });
  const amlLayout = buildOrthogonalLayout({
    nodes: amlRes.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean),
    edges: amlRes.activeEdgeIds.map((id) => amlRes.edgeResults[id].edge),
    primaryEndpointId: aml.primaryEndpointId,
  });
  assert.equal(amlLayout.validationIssues.length, 0, amlLayout.validationIssues.join('; '));
});

test('Candidate insufficient-review edge propagates +/- direction while flagging insufficient input dependency; undetermined direction emits ?', () => {
  const target: CausalNode = {
    id: 'tgt_a',
    name: 'Target A',
    abbreviation: 'TA',
    nodeClass: 'enzyme',
    site: 'Kidney',
    systems: ['renal'],
    sourceId: 'src-primekg',
    reviewStatus: 'verified',
    kind: 'mechanism',
    descriptionZh: 'Test target A',
  };
  const outcome: CausalNode = {
    id: 'ep_insuff',
    name: 'Candidate Endpoint',
    abbreviation: 'CE',
    nodeClass: 'endpoint',
    site: 'Kidney',
    systems: ['renal'],
    sourceId: 'src-primekg',
    reviewStatus: 'verified',
    kind: 'endpoint',
    descriptionZh: 'Test endpoint with sole insufficient-reviewed candidate edge',
  };
  const outcomeMixed: CausalNode = {
    id: 'ep_mixed_dir',
    name: 'Mixed Direction Endpoint',
    abbreviation: 'ME',
    nodeClass: 'endpoint',
    site: 'Kidney',
    systems: ['renal'],
    sourceId: 'src-primekg',
    reviewStatus: 'verified',
    kind: 'endpoint',
    descriptionZh: 'Test endpoint with undetermined direction edge',
  };
  const testDrug: DrugDefinition = {
    id: 'drug_insuff_test',
    name: 'Test Drug',
    abbreviation: 'TD',
    drugClass: 'Test class',
    drugClassZh: '測試類別',
    descriptionZh: 'Test drug for insufficient edge',
    systems: ['renal'],
    sourceId: 'src-primekg',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 'tgt_a',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'AGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-primekg',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Activates target A',
      },
    ],
  };
  const edgesCatalog: CausalEdge[] = [
    {
      id: 'e-insuff-candidate',
      from: 'tgt_a',
      to: 'ep_insuff',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Candidate direction exists, propagates + with insufficient flag.',
    },
    {
      id: 'e-mixed-dir',
      from: 'tgt_a',
      to: 'ep_mixed_dir',
      direction: 'undetermined',
      verb: 'modulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Explicitly mixed edge direction emits ?.',
    },
  ];

  const drugsCatalog = { [testDrug.id]: testDrug };
  const nodesCatalog = [target, outcome, outcomeMixed];
  const res = runQualitativeInference({
    drugIds: [testDrug.id],
    context: { ...EMPTY_CONTEXT, volume: 'normal' },
    drugsCatalog,
    nodesCatalog,
    edgesCatalog,
  });

  // Candidate direction '+' propagates '+' while preserving insufficient-evidence metadata; only undetermined direction emits '?'
  assert.equal(res.edgeResults['e-insuff-candidate'].edge.direction, 'promote');
  assert.equal(res.edgeResults['e-insuff-candidate'].transmittedEffect, '+');
  assert.equal(res.nodeResults['ep_insuff'].state, '+');
  assert.equal(res.nodeResults['ep_insuff'].hasUnverifiedEvidence, true);
  assert.equal(res.nodeResults['ep_insuff'].hasInsufficientInputDependency, true);
  assert.equal(res.hasUnverifiedLinks, true);

  assert.equal(res.edgeResults['e-mixed-dir'].transmittedEffect, 'undetermined');
  assert.equal(res.nodeResults['ep_mixed_dir'].state, 'undetermined');

  const layout = buildOrthogonalLayout({
    nodes: res.activeNodeIds
      .map((id) => resolveNodeDefinition(id, drugsCatalog, nodesCatalog)!)
      .filter(Boolean),
    edges: res.activeEdgeIds.map((id) => res.edgeResults[id].edge),
  });
  const tab: WorkspaceTab = {
    id: 'tab-insuff',
    label: 'Insuff test',
    drugIds: [testDrug.id],
    context: { ...EMPTY_CONTEXT, volume: 'normal' },
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const bundle = buildExportBundle(tab, res, layout, { drugsCatalog, nodesCatalog });
  const expEdge = bundle.results.edges.find((e) => e.id === 'e-insuff-candidate')!;
  assert.equal(expEdge.direction, 'promote');
  assert.equal(expEdge.transmittedEffect, '+');
  assert.equal(expEdge.reviewStatus, 'insufficient');
  const expNode = bundle.results.endpoints.find((n) => n.id === 'ep_insuff')!;
  assert.equal(expNode.state, '+');
  const expMixed = bundle.results.endpoints.find((n) => n.id === 'ep_mixed_dir')!;
  assert.equal(expMixed.state, 'undetermined');
});

test('Active insufficient-evidence edge alongside verified + yields ? (for both opposing and same-direction candidates); unverified still computes +/-', () => {
  const nodesCatalog: CausalNode[] = [
    {
      id: 't_verified',
      name: 'Verified Target',
      abbreviation: 'TV',
      nodeClass: 'enzyme',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Verified target',
    },
    {
      id: 't_insuff',
      name: 'Insufficient Target',
      abbreviation: 'TI',
      nodeClass: 'enzyme',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-primekg',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Insufficient branch target',
    },
    {
      id: 't_unverified',
      name: 'Unverified Target',
      abbreviation: 'TU',
      nodeClass: 'enzyme',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-chembl-34',
      reviewStatus: 'unverified',
      kind: 'mechanism',
      descriptionZh: 'Unverified branch target',
    },
    {
      id: 'ep_mixed_opposing',
      name: 'Mixed Endpoint (Opposing Candidate)',
      abbreviation: 'EMO',
      nodeClass: 'endpoint',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Endpoint with verified + and insufficient candidate inhibit',
    },
    {
      id: 'ep_mixed_same',
      name: 'Mixed Endpoint (Same-Direction Candidate)',
      abbreviation: 'EMS',
      nodeClass: 'endpoint',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Endpoint with verified + and insufficient candidate promote',
    },
    {
      id: 'ep_downstream',
      name: 'Downstream Endpoint',
      abbreviation: 'ED',
      nodeClass: 'endpoint',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Downstream of undetermined mixed endpoint plus verified +',
    },
    {
      id: 'ep_inactive_insuff',
      name: 'Endpoint With Inactive Insufficient Edge',
      abbreviation: 'EII',
      nodeClass: 'endpoint',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Verified + plus condition-gated inactive insufficient edge',
    },
    {
      id: 'ep_unverified',
      name: 'Unverified Endpoint',
      abbreviation: 'EU',
      nodeClass: 'endpoint',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-chembl-34',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Endpoint driven solely by unverified edge',
    },
  ];
  const testDrug: DrugDefinition = {
    id: 'drug_mixed',
    name: 'Mixed Test Drug',
    abbreviation: 'MTD',
    drugClass: 'Test class',
    drugClassZh: '測試類別',
    descriptionZh: 'Test drug',
    systems: ['renal'],
    sourceId: 'src-curated-raas',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 't_verified',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'AGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Verified action',
      },
      {
        targetNodeId: 't_insuff',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'AGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-primekg',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Feeds insufficient edge',
      },
      {
        targetNodeId: 't_unverified',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'AGONIST',
        sourceDatabase: 'ChEMBL',
        sourceId: 'src-chembl-34',
        reviewStatus: 'unverified',
        mechanismNoteZh: 'Unverified action',
      },
    ],
  };
  const edgesCatalog: CausalEdge[] = [
    {
      id: 'e-ver-mixed-opp',
      from: 't_verified',
      to: 'ep_mixed_opposing',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified + input',
    },
    {
      id: 'e-ins-mixed-opp',
      from: 't_insuff',
      to: 'ep_mixed_opposing',
      direction: 'inhibit',
      verb: 'inhibit',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Insufficient candidate opposing input',
    },
    {
      id: 'e-ver-mixed-same',
      from: 't_verified',
      to: 'ep_mixed_same',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified + input',
    },
    {
      id: 'e-ins-mixed-same',
      from: 't_insuff',
      to: 'ep_mixed_same',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Insufficient candidate same-direction input',
    },
    {
      id: 'e-mixed-to-down',
      from: 'ep_mixed_opposing',
      to: 'ep_downstream',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Propagates undetermined upstream',
    },
    {
      id: 'e-ver-to-down',
      from: 't_verified',
      to: 'ep_downstream',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Independent verified + input',
    },
    {
      id: 'e-ver-inactive',
      from: 't_verified',
      to: 'ep_inactive_insuff',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified + input',
    },
    {
      id: 'e-ins-inactive',
      from: 't_insuff',
      to: 'ep_inactive_insuff',
      direction: 'inhibit',
      verb: 'inhibit',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Only active when asthma is present',
      condition: {
        contextKey: 'asthma',
        allowedValues: ['present'],
        unmetBehavior: 'inactive',
        noteZh: 'Not applicable without asthma',
      },
    },
    {
      id: 'e-unv-ep',
      from: 't_unverified',
      to: 'ep_unverified',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-chembl-34',
      reviewStatus: 'unverified',
      mechanismDetailZh: 'Unverified edge still propagates direction',
    },
  ];

  const res = runQualitativeInference({
    drugIds: [testDrug.id],
    context: { ...EMPTY_CONTEXT, volume: 'normal', asthma: 'absent' },
    drugsCatalog: { [testDrug.id]: testDrug },
    nodesCatalog,
    edgesCatalog,
  });

  // Verified '+' + opposing candidate inhibit MUST yield mixed response '?'
  assert.equal(res.nodeResults['ep_mixed_opposing'].state, 'undetermined');
  assert.equal(res.nodeResults['ep_mixed_opposing'].hasUnverifiedEvidence, true);
  assert.ok(
    res.nodeResults['ep_mixed_opposing'].uncertaintyReasonsZh.some((r) => r.includes('Opposing')),
    'Opposing mixed endpoint must attach opposing-inputs reason',
  );
  assert.equal(res.edgeResults['e-ins-mixed-opp'].edge.direction, 'inhibit');
  assert.equal(res.edgeResults['e-ins-mixed-opp'].transmittedEffect, '−');

  // Verified '+' + same-direction candidate promote unanimously derives '+' with unverified flag
  assert.equal(res.nodeResults['ep_mixed_same'].state, '+');
  assert.equal(res.nodeResults['ep_mixed_same'].hasUnverifiedEvidence, true);
  assert.equal(res.edgeResults['e-ins-mixed-same'].edge.direction, 'promote');
  assert.equal(res.edgeResults['e-ins-mixed-same'].transmittedEffect, '+');

  // Downstream node receiving mixed '?' + verified '+' stays '?'
  assert.equal(res.nodeResults['ep_downstream'].state, 'undetermined');

  // Inactive (condition-unmet) edge does NOT create a mixed response
  assert.equal(res.nodeResults['ep_inactive_insuff'].state, '+');
  assert.equal(res.edgeResults['e-ins-inactive'].active, false);

  // Unverified edge (distinct from insufficient) still derives '+' with hasUnverifiedEvidence = true
  assert.equal(res.nodeResults['ep_unverified'].state, '+');
  assert.equal(res.nodeResults['ep_unverified'].hasUnverifiedEvidence, true);
  assert.equal(res.edgeResults['e-unv-ep'].transmittedEffect, '+');
});

test('Multi-input opposing & insufficient combinations preserve both conflict and insufficient reasons, and guard baroreflex-beta1', () => {
  const nodesCatalog: CausalNode[] = [
    {
      id: 't_pos',
      name: 'Verified Pos',
      abbreviation: 'TP',
      nodeClass: 'enzyme',
      site: 'Heart',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Verified positive driver',
    },
    {
      id: 't_neg',
      name: 'Verified Neg',
      abbreviation: 'TN',
      nodeClass: 'enzyme',
      site: 'Heart',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Verified negative driver',
    },
    {
      id: 't_ins',
      name: 'Insufficient Driver',
      abbreviation: 'TI',
      nodeClass: 'enzyme',
      site: 'Heart',
      systems: ['cardiovascular'],
      sourceId: 'src-primekg',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Feeds insufficient edge',
    },
    {
      id: 't_unv_pos',
      name: 'Unverified Pos',
      abbreviation: 'TUP',
      nodeClass: 'enzyme',
      site: 'Heart',
      systems: ['cardiovascular'],
      sourceId: 'src-chembl-34',
      reviewStatus: 'unverified',
      kind: 'mechanism',
      descriptionZh: 'Unverified positive driver',
    },
    {
      id: 't_unv_neg',
      name: 'Unverified Neg',
      abbreviation: 'TUN',
      nodeClass: 'enzyme',
      site: 'Heart',
      systems: ['cardiovascular'],
      sourceId: 'src-chembl-34',
      reviewStatus: 'unverified',
      kind: 'mechanism',
      descriptionZh: 'Unverified negative driver',
    },
    {
      id: 'ep_tri_conflict',
      name: 'Tri-Input Conflict',
      abbreviation: 'TC',
      nodeClass: 'endpoint',
      site: 'Heart',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Verified + AND verified − AND insufficient input',
    },
    {
      id: 'ep_ver_neg_unv_neg',
      name: 'Verified & Unverified Neg',
      abbreviation: 'VUN',
      nodeClass: 'endpoint',
      site: 'Heart',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Unanimous verified − and unverified −',
    },
    {
      id: 'ep_ver_neg_unv_pos',
      name: 'Verified Neg vs Unverified Pos',
      abbreviation: 'VNUP',
      nodeClass: 'endpoint',
      site: 'Heart',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Opposing verified − and unverified +',
    },
    {
      id: 'b1_guarded',
      name: 'Guarded Beta1',
      abbreviation: 'B1G',
      nodeClass: 'gpcr',
      conflictRule: 'baroreflex-beta1',
      site: 'Cardiac',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'baroreflex-beta1 target with insufficient feedback edge',
    },
  ];
  const comboDrug: DrugDefinition = {
    id: 'drug_combo_multi',
    name: 'Combo Multi Drug',
    abbreviation: 'CMD',
    drugClass: 'Test class',
    drugClassZh: '測試類別',
    descriptionZh: 'Drives multi-input conflict checks',
    systems: ['cardiovascular'],
    sourceId: 'src-curated-raas',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 't_pos',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'AGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Activates t_pos',
      },
      {
        targetNodeId: 't_neg',
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Inhibits t_neg',
      },
      {
        targetNodeId: 't_ins',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'AGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-primekg',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Activates t_ins',
      },
      {
        targetNodeId: 't_unv_pos',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'AGONIST',
        sourceDatabase: 'ChEMBL',
        sourceId: 'src-chembl-34',
        reviewStatus: 'unverified',
        mechanismNoteZh: 'Activates t_unv_pos',
      },
      {
        targetNodeId: 't_unv_neg',
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        sourceDatabase: 'ChEMBL',
        sourceId: 'src-chembl-34',
        reviewStatus: 'unverified',
        mechanismNoteZh: 'Inhibits t_unv_neg',
      },
      {
        targetNodeId: 'b1_guarded',
        direction: 'inhibit',
        verb: 'antagonise',
        rawActionType: 'ANTAGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Directly blocks beta1',
      },
    ],
  };
  const edgesCatalog: CausalEdge[] = [
    // Verified + AND Verified − AND Insufficient
    {
      id: 'e-tri-pos',
      from: 't_pos',
      to: 'ep_tri_conflict',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Heart',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified +',
    },
    {
      id: 'e-tri-neg',
      from: 't_neg',
      to: 'ep_tri_conflict',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Heart',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified −',
    },
    {
      id: 'e-tri-ins',
      from: 't_ins',
      to: 'ep_tri_conflict',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Heart',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Insufficient third input',
    },
    // Verified − AND Unverified − (unanimous)
    {
      id: 'e-v-neg-1',
      from: 't_neg',
      to: 'ep_ver_neg_unv_neg',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Heart',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified −',
    },
    {
      id: 'e-u-neg-1',
      from: 't_unv_neg',
      to: 'ep_ver_neg_unv_neg',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Heart',
      sourceId: 'src-chembl-34',
      reviewStatus: 'unverified',
      mechanismDetailZh: 'Unverified −',
    },
    // Verified − AND Unverified + (opposing)
    {
      id: 'e-v-neg-2',
      from: 't_neg',
      to: 'ep_ver_neg_unv_pos',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Heart',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified −',
    },
    {
      id: 'e-u-pos-2',
      from: 't_unv_pos',
      to: 'ep_ver_neg_unv_pos',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Heart',
      sourceId: 'src-chembl-34',
      reviewStatus: 'unverified',
      mechanismDetailZh: 'Unverified +',
    },
    // baroreflex-beta1 receiving direct drug − plus an insufficient self-feedback edge
    {
      id: 'e-b1-to-tins',
      from: 'b1_guarded',
      to: 't_ins',
      direction: 'promote',
      verb: 'signal',
      isFeedback: false,
      tissue: 'Heart',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Feeds reflex path',
    },
    {
      id: 'e-tins-fb-b1',
      from: 't_ins',
      to: 'b1_guarded',
      direction: 'promote',
      verb: 'signal',
      isFeedback: true,
      tissue: 'Heart',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Insufficient self-feedback candidate',
    },
  ];

  const res = runQualitativeInference({
    drugIds: [comboDrug.id],
    context: EMPTY_CONTEXT,
    drugsCatalog: { [comboDrug.id]: comboDrug },
    nodesCatalog,
    edgesCatalog,
  });

  // 1. Tri-input (+, −, +) -> '?' with opposing conflict reason
  const tri = res.nodeResults['ep_tri_conflict'];
  assert.equal(tri.state, 'undetermined');
  assert.ok(tri.uncertaintyReasonsZh.some((r) => r.includes('Opposing')), `Expected opposing reason in ${JSON.stringify(tri.uncertaintyReasonsZh)}`);

  // 2. Unanimous verified − + unverified − -> '−' with unverified flag
  assert.equal(res.nodeResults['ep_ver_neg_unv_neg'].state, '−');
  assert.equal(res.nodeResults['ep_ver_neg_unv_neg'].hasUnverifiedEvidence, true);

  // 3. Opposing verified − + unverified + -> '?' (never 0) with opposing reason
  const opp = res.nodeResults['ep_ver_neg_unv_pos'];
  assert.equal(opp.state, 'undetermined');
  assert.equal(opp.hasUnverifiedEvidence, true);
  assert.ok(opp.uncertaintyReasonsZh.some((r) => r.includes('Opposing')));

  // 4. An unknown feedback input remains '?', without claiming a proven conflict.
  const b1 = res.nodeResults['b1_guarded'];
  assert.equal(b1.state, 'undetermined');
  assert.ok(b1.contributions.some((c) => c.isFeedback && c.impliedEffect === 'undetermined'));
  assert.ok(b1.uncertaintyReasonsZh.some((r) => r.includes('undetermined')));
});

test('baroreflex-beta1 mixed response: Propranolol beta1_cardiac shows ? while preserving direct - contribution; export preserves reasonZh/uncertainty/evidenceLabelZh', () => {
  // 1. Propranolol monotherapy under normal baroreflex: mixed vascular_tone (+ vs −) propagates ? into baroreflex loop.
  //    beta1_cardiac shows '?' while preserving direct '−' contribution.
  const proRes = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present', volume: 'normal', baroreflex: 'normal' },
  });
  assert.equal(proRes.nodeResults.sympathetic_tone.state, 'undetermined');
  assert.equal(proRes.nodeResults.beta1_cardiac.state, 'undetermined');
  // beta1_cardiac definition is verified, yet its feedback loop depends transitively on unverified beta2_vascular -> vascular_tone -> svr -> bp -> sympathetic_tone
  assert.equal(proRes.nodeResults.beta1_cardiac.hasUnverifiedEvidence, true);
  assert.equal(proRes.nodeResults.beta1_cardiac.hasUnverifiedInputDependency, true);
  assert.equal(proRes.nodeResults.beta1_cardiac.hasInsufficientInputDependency, false);
  assert.equal(
    getDerivedEvidenceLabelZh(
      'verified',
      proRes.nodeResults.beta1_cardiac.hasUnverifiedInputDependency,
      proRes.nodeResults.beta1_cardiac.hasInsufficientInputDependency,
    ),
    'Derivation includes unverified data',
  );
  const directPro = proRes.nodeResults.beta1_cardiac.contributions.find((c) => c.drugAbbreviation === 'PRO');
  assert.equal(directPro?.impliedEffect, '−');
  assert.ok(
    proRes.nodeResults.beta1_cardiac.reasonZh.includes('feedback input') &&
      proRes.nodeResults.beta1_cardiac.reasonZh.includes('undetermined'),
    `Expected unknown-feedback explanation in reasonZh, got: ${proRes.nodeResults.beta1_cardiac.reasonZh}`,
  );
  assert.ok(proRes.nodeResults.beta1_cardiac.uncertaintyReasonsZh.length > 0);

  // 2. Known-direction verified feedback from an upstream '?' caused by TRUE insufficient evidence
  //    -> baroreflex-beta1 MUST NOT suppress it; target shows '?' and export preserves reason & uncertainty.
  const nodes: CausalNode[] = [
    {
      id: 'b1_tainted',
      name: 'Beta1 Tainted Test',
      abbreviation: 'β1',
      nodeClass: 'gpcr',
      conflictRule: 'baroreflex-beta1',
      site: 'Cardiac',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Beta1 with baroreflex-beta1 rule',
    },
    {
      id: 'b1_unruled',
      name: 'Beta1 Unruled Test',
      abbreviation: 'β1u',
      nodeClass: 'gpcr',
      site: 'Cardiac',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Beta1 WITHOUT baroreflex-beta1 rule',
    },
    {
      id: 'mid_x',
      name: 'Intermediate X',
      abbreviation: 'MX',
      nodeClass: 'physiology',
      site: 'Systemic',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Intermediate node',
    },
    {
      id: 'sns_tainted',
      name: 'SNS Tainted',
      abbreviation: 'SNSt',
      nodeClass: 'downstream',
      site: 'Autonomic',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Upstream node tainted by insufficient edge',
    },
    {
      id: 'ext_drv',
      name: 'External Driver',
      abbreviation: 'EXT',
      nodeClass: 'enzyme',
      site: 'Vessel',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Targeted by second drug',
    },
  ];
  const blocker: DrugDefinition = {
    id: 'test_b1_blocker',
    name: 'Test B1 Blocker',
    abbreviation: 'TB1',
    drugClass: 'Beta blocker',
    drugClassZh: 'β 阻斷劑',
    descriptionZh: 'Direct beta1 blocker',
    systems: ['cardiovascular'],
    sourceId: 'src-curated-cv',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 'b1_tainted',
        direction: 'inhibit',
        verb: 'antagonise',
        rawActionType: 'ANTAGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-cv',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Directly blocks b1_tainted',
      },
      {
        targetNodeId: 'b1_unruled',
        direction: 'inhibit',
        verb: 'antagonise',
        rawActionType: 'ANTAGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-cv',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Directly blocks b1_unruled',
      },
    ],
  };
  const externalDrug: DrugDefinition = {
    id: 'test_ext_drug',
    name: 'External Drug',
    abbreviation: 'EXD',
    drugClass: 'External class',
    drugClassZh: '外部藥物',
    descriptionZh: 'Independently disturbs sns_tainted',
    systems: ['cardiovascular'],
    sourceId: 'src-curated-cv',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 'ext_drv',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'AGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-cv',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Activates ext_drv',
      },
    ],
  };

  // Case A: verified feedback edge (direction known: promote), upstream '?' caused by undetermined-direction edge
  const edgesTainted: CausalEdge[] = [
    {
      id: 'e-b1-mid',
      from: 'b1_tainted',
      to: 'mid_x',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified forward',
    },
    {
      id: 'e-mid-sns-insuff',
      from: 'mid_x',
      to: 'sns_tainted',
      direction: 'undetermined',
      verb: 'modulate',
      isFeedback: false,
      tissue: 'Autonomic',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Upstream mixed link',
    },
    {
      id: 'e-sns-fb-tainted',
      from: 'sns_tainted',
      to: 'b1_tainted',
      direction: 'promote',
      verb: 'signal',
      isFeedback: true,
      tissue: 'Cardiac',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified known-direction feedback from mixed-tainted upstream',
    },
    {
      id: 'e-sns-fb-unruled',
      from: 'sns_tainted',
      to: 'b1_unruled',
      direction: 'promote',
      verb: 'signal',
      isFeedback: true,
      tissue: 'Cardiac',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified known-direction feedback into unruled node',
    },
  ];
  const taintedCatalog = { [blocker.id]: blocker };
  const taintedRes = runQualitativeInference({
    drugIds: [blocker.id],
    context: EMPTY_CONTEXT,
    drugsCatalog: taintedCatalog,
    nodesCatalog: nodes,
    edgesCatalog: edgesTainted,
  });
  assert.equal(taintedRes.nodeResults['sns_tainted'].state, 'undetermined');
  assert.equal(taintedRes.nodeResults['b1_tainted'].state, 'undetermined');
  assert.equal(taintedRes.nodeResults['b1_unruled'].state, 'undetermined');
  assert.ok(taintedRes.nodeResults['b1_tainted'].uncertaintyReasonsZh.length > 0);
  assert.ok(taintedRes.nodeResults['b1_unruled'].uncertaintyReasonsZh.length > 0);

  // Verify export preserves reasonZh & uncertaintyReasonsZh for both '?' nodes
  const layout = buildOrthogonalLayout({
    nodes: taintedRes.activeNodeIds
      .map((id) => resolveNodeDefinition(id, taintedCatalog, nodes)!)
      .filter(Boolean),
    edges: taintedRes.activeEdgeIds.map((id) => taintedRes.edgeResults[id].edge),
  });
  const tab: WorkspaceTab = {
    id: 'tab-b1-audit',
    label: 'B1 audit',
    drugIds: [blocker.id],
    context: EMPTY_CONTEXT,
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const bundle = buildExportBundle(tab, taintedRes, layout, {
    drugsCatalog: taintedCatalog,
    nodesCatalog: nodes,
  });
  const expB1 = bundle.results.physiology.find((n) => n.id === 'b1_tainted')!;
  assert.equal(expB1.state, 'undetermined');
  assert.equal(expB1.reviewStatus, 'verified');
  assert.equal(expB1.hasUnverifiedEvidence, true);
  assert.equal(expB1.hasUnverifiedInputDependency, true);
  assert.equal(expB1.hasInsufficientInputDependency, true);
  assert.equal(expB1.evidenceLabelZh, 'Derivation includes insufficient data');
  assert.ok(expB1.uncertaintyReasonsZh.length > 0);
  assert.ok(expB1.reasonZh.includes('?'));

  // Case B: ALL verified edges, NO insufficient data, BUT external drug disturbs sns_tainted -> '?'
  const edgesExternalVerified: CausalEdge[] = [
    {
      id: 'e-b1-mid-v',
      from: 'b1_tainted',
      to: 'mid_x',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified forward',
    },
    {
      id: 'e-mid-sns-v',
      from: 'mid_x',
      to: 'sns_tainted',
      direction: 'inhibit',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Autonomic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified opposing path',
    },
    {
      id: 'e-ext-sns-v',
      from: 'ext_drv',
      to: 'sns_tainted',
      direction: 'inhibit',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Autonomic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'External drug pushes sns down',
    },
    {
      id: 'e-sns-fb-v',
      from: 'sns_tainted',
      to: 'b1_tainted',
      direction: 'promote',
      verb: 'signal',
      isFeedback: true,
      tissue: 'Cardiac',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Known-direction feedback carrying external-drug ?',
    },
  ];
  const extRes = runQualitativeInference({
    drugIds: [blocker.id, externalDrug.id],
    context: EMPTY_CONTEXT,
    drugsCatalog: { [blocker.id]: blocker, [externalDrug.id]: externalDrug },
    nodesCatalog: nodes,
    edgesCatalog: edgesExternalVerified,
  });
  assert.equal(extRes.nodeResults['sns_tainted'].state, 'undetermined');
  assert.equal(
    extRes.nodeResults['b1_tainted'].state,
    'undetermined',
    'baroreflex-beta1 must NOT override verified feedback when an external drug also feeds it',
  );
});

test('Custom nodesCatalog tissue lookup, missing target Unknown fallback (never Systemic), and export catalog consistency', () => {
  const customSource: SourceReference = {
    id: 'src-custom-hepatology',
    database: 'Curated Literature',
    title: 'Custom Hep Source',
    version: '1.0',
    license: 'Internal test',
    reviewStatus: 'unverified',
    notesZh: 'Test custom source',
    requiresNetwork: false,
  };
  const customTarget: CausalNode = {
    id: 'hep_enzyme_x',
    name: 'Hepatic Enzyme X',
    abbreviation: 'HEX',
    nodeClass: 'enzyme',
    site: 'Hepatocyte',
    systems: ['renal'],
    sourceId: customSource.id,
    reviewStatus: 'unverified',
    kind: 'mechanism',
    descriptionZh: 'Custom hepatocyte target',
  };
  const customDrug: DrugDefinition = {
    id: 'custom_hep_drug',
    name: 'Custom Hep Drug',
    abbreviation: 'CHD',
    drugClass: 'Hep test',
    drugClassZh: '肝臟測試藥',
    descriptionZh: 'Tests custom catalog and missing target fallback',
    systems: ['renal'],
    sourceId: customSource.id,
    reviewStatus: 'unverified',
    actions: [
      {
        targetNodeId: 'hep_enzyme_x',
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        sourceDatabase: 'Curated Literature',
        sourceId: customSource.id,
        reviewStatus: 'unverified',
        mechanismNoteZh: 'Targets hepatocyte enzyme',
      },
      {
        targetNodeId: 'missing_target_999',
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        sourceDatabase: 'Curated Literature',
        sourceId: customSource.id,
        reviewStatus: 'unverified',
        mechanismNoteZh: 'Missing from nodesCatalog',
      },
    ],
  };

  // Direct helper test: uses passed node map and never defaults missing targets to Systemic
  const actionEdges = createDrugActionEdges(customDrug, { [customTarget.id]: customTarget });
  assert.equal(actionEdges[0].tissue, 'Hepatocyte');
  assert.equal(actionEdges[1].tissue, 'Unknown');
  assert.notEqual(actionEdges[1].tissue, 'Systemic');

  const customPhys: CausalNode = {
    id: 'hep_clearance_x',
    name: 'Hepatic Clearance X',
    abbreviation: 'HCX',
    nodeClass: 'physiology',
    site: 'Hepatocyte',
    systems: ['renal'],
    sourceId: customSource.id,
    reviewStatus: 'unverified',
    kind: 'physiology',
    descriptionZh: 'Custom hepatocyte physiology node',
  };
  const customPhysEdge: CausalEdge = {
    id: 'e-hep-enz-phys',
    from: 'hep_enzyme_x',
    to: 'hep_clearance_x',
    direction: 'promote',
    verb: 'regulate',
    isFeedback: false,
    tissue: 'Hepatocyte',
    sourceId: customSource.id,
    reviewStatus: 'unverified',
    mechanismDetailZh: 'Hepatic enzyme drives clearance',
  };

  const drugsCatalog = { [customDrug.id]: customDrug };
  const nodesCatalog = [customTarget, customPhys];
  const sourcesCatalog = { ...SOURCE_MAP, [customSource.id]: customSource };

  const res = runQualitativeInference({
    drugIds: [customDrug.id],
    context: EMPTY_CONTEXT,
    drugsCatalog,
    nodesCatalog,
    edgesCatalog: [customPhysEdge],
  });

  assert.equal(res.edgeResults['drug-edge:custom_hep_drug:hep_enzyme_x:0'].edge.tissue, 'Hepatocyte');
  assert.equal(res.edgeResults['drug-edge:custom_hep_drug:missing_target_999:1'].edge.tissue, 'Unknown');
  assert.ok(
    res.warningsZh.some((w) => w.includes('missing_target_999')),
    `Expected warning about missing_target_999, got ${JSON.stringify(res.warningsZh)}`,
  );

  // Export bundle must match custom catalogs (site, reviewStatus, tissue, source)
  const layout = buildOrthogonalLayout({
    nodes: res.activeNodeIds
      .map((id) => resolveNodeDefinition(id, drugsCatalog, nodesCatalog)!)
      .filter(Boolean),
    edges: res.activeEdgeIds.map((id) => res.edgeResults[id].edge),
  });
  const tab: WorkspaceTab = {
    id: 'tab-custom',
    label: 'Custom catalog test',
    drugIds: [customDrug.id],
    context: EMPTY_CONTEXT,
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const bundle = buildExportBundle(tab, res, layout, { drugsCatalog, nodesCatalog, sourcesCatalog });
  const expPhys = bundle.results.physiology.find((n) => n.id === 'hep_clearance_x')!;
  assert.equal(expPhys.site, 'Hepatocyte');
  assert.equal(expPhys.reviewStatus, 'unverified');
  const expDrugEdge = bundle.results.edges.find((e) => e.id === 'drug-edge:custom_hep_drug:hep_enzyme_x:0')!;
  assert.equal(expDrugEdge.tissue, 'Hepatocyte');
  assert.ok(bundle.sources.some((s) => s.id === customSource.id));
});

test('Recorded reactionRole=substrate visibility retains recorded substrate without fabricating unrecorded ang_i', () => {
  // Case A: custom enzyme + substrate edges -> substrate retained in activeNodeIds and focus isolation
  const enz: CausalNode = {
    id: 'enz_x',
    name: 'Enzyme X',
    abbreviation: 'EX',
    nodeClass: 'enzyme',
    site: 'Lung',
    systems: ['respiratory'],
    sourceId: 'src-curated-raas',
    reviewStatus: 'verified',
    kind: 'mechanism',
    descriptionZh: 'Test enzyme',
  };
  const sub: CausalNode = {
    id: 'sub_x',
    name: 'Substrate X',
    abbreviation: 'SX',
    nodeClass: 'mediator',
    site: 'Plasma',
    systems: ['respiratory'],
    sourceId: 'src-curated-raas',
    reviewStatus: 'verified',
    kind: 'mechanism',
    descriptionZh: 'Test substrate',
  };
  const prod: CausalNode = {
    id: 'prod_x',
    name: 'Product X',
    abbreviation: 'PX',
    nodeClass: 'mediator',
    site: 'Plasma',
    systems: ['respiratory'],
    sourceId: 'src-curated-raas',
    reviewStatus: 'verified',
    kind: 'mechanism',
    descriptionZh: 'Test product',
  };
  const ep: CausalNode = {
    id: 'ep_x',
    name: 'Endpoint X',
    abbreviation: 'EPX',
    nodeClass: 'endpoint',
    site: 'Plasma',
    systems: ['respiratory'],
    sourceId: 'src-curated-raas',
    reviewStatus: 'verified',
    kind: 'endpoint',
    descriptionZh: 'Test endpoint',
  };
  const drugX: DrugDefinition = {
    id: 'drug_x',
    name: 'Drug X',
    abbreviation: 'DX',
    drugClass: 'Enzyme blocker',
    drugClassZh: '酶抑制劑',
    descriptionZh: 'Blocks enzyme X',
    systems: ['respiratory'],
    sourceId: 'src-curated-raas',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 'enz_x',
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Inhibits Enzyme X',
      },
    ],
  };
  const edgesWithSub: CausalEdge[] = [
    {
      id: 'e-enz-prod',
      from: 'enz_x',
      to: 'prod_x',
      direction: 'promote',
      verb: 'convert',
      reactionRole: 'enzyme',
      isFeedback: false,
      tissue: 'Plasma',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Enzyme X catalyzes Substrate X -> Product X',
    },
    {
      id: 'e-sub-prod',
      from: 'sub_x',
      to: 'prod_x',
      direction: 'promote',
      verb: 'convert',
      reactionRole: 'substrate',
      isFeedback: false,
      tissue: 'Plasma',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Substrate X converted to Product X',
    },
    {
      id: 'e-prod-ep',
      from: 'prod_x',
      to: 'ep_x',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Plasma',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Product X increases Endpoint X',
    },
  ];
  const resWithSub = runQualitativeInference({
    drugIds: ['drug_x'],
    context: EMPTY_CONTEXT,
    drugsCatalog: { drug_x: drugX },
    nodesCatalog: [enz, sub, prod, ep],
    edgesCatalog: edgesWithSub,
  });
  assert.ok(resWithSub.activeNodeIds.includes('sub_x'), 'Recorded substrate node must be retained');
  const iso = computeVisibleSubgraph({
    fullInference: resWithSub,
    isolatedBranchIds: ['ep_x'],
  });
  assert.ok(iso.visibleNodeIds.includes('sub_x'), 'Focus isolation must retain recorded substrate node');

  // Case B1: e-angi-angii removed (renin->ang_i still present) -> focus isolation on GFR must NOT pull in ang_i
  const edgesWithoutSubstrate = PHYSIOLOGY_EDGES.filter((e) => e.id !== 'e-angi-angii');
  const resNoSubstrate = runQualitativeInference({
    drugIds: ['lisinopril'],
    context: { ...EMPTY_CONTEXT, volume: 'normal' },
    nodesCatalog: CAUSAL_NODES,
    edgesCatalog: edgesWithoutSubstrate,
  });
  const isoNoSubstrate = computeVisibleSubgraph({
    fullInference: resNoSubstrate,
    isolatedBranchIds: ['gfr'],
  });
  assert.equal(
    isoNoSubstrate.visibleNodeIds.includes('ang_i'),
    false,
    'focus.ts must NOT pull in ang_i when no recorded substrate edge leads to ang_ii',
  );

  // Case B2: Zero recorded edges referencing ang_i -> inference must NOT fabricate ang_i
  const edgesWithoutAngI = PHYSIOLOGY_EDGES.filter((e) => e.from !== 'ang_i' && e.to !== 'ang_i');
  const resNoAngI = runQualitativeInference({
    drugIds: ['lisinopril'],
    context: { ...EMPTY_CONTEXT, volume: 'normal' },
    nodesCatalog: CAUSAL_NODES,
    edgesCatalog: edgesWithoutAngI,
  });
  assert.equal(
    resNoAngI.activeNodeIds.includes('ang_i'),
    false,
    'ang_i must NOT be fabricated when no recorded edge references ang_i',
  );
});

test('Data-driven column placement for new mediator, downstream receptor (columnRole), and multi-tissue target without editing layout.ts', () => {
  const newDrug: DrugDefinition = {
    id: 'novel_blocker',
    name: 'Novel Blocker',
    abbreviation: 'NB',
    drugClass: 'Novel class',
    drugClassZh: '新類別藥物',
    descriptionZh: 'Tests purely data-driven 5-column placement',
    systems: ['renal'],
    sourceId: 'src-curated-raas',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 'novel_tgt_a',
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Blocks tissue A target',
      },
      {
        targetNodeId: 'novel_tgt_b',
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-raas',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Blocks tissue B target',
      },
    ],
  };
  const nodes: CausalNode[] = [
    {
      id: 'novel_tgt_a',
      name: 'Novel Target',
      abbreviation: 'NT',
      nodeClass: 'enzyme',
      groupKey: 'novel_tgt',
      groupName: 'Novel Target (Multi-tissue)',
      site: 'Tissue A',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Tissue A isoform',
    },
    {
      id: 'novel_tgt_b',
      name: 'Novel Target',
      abbreviation: 'NT',
      nodeClass: 'enzyme',
      groupKey: 'novel_tgt',
      groupName: 'Novel Target (Multi-tissue)',
      site: 'Tissue B',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Tissue B isoform',
    },
    {
      id: 'novel_mediator',
      name: 'Novel Mediator',
      abbreviation: 'NM',
      nodeClass: 'mediator',
      site: 'Plasma',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'New mediator placed via nodeClass',
    },
    {
      id: 'novel_receptor',
      name: 'Novel Receptor',
      abbreviation: 'NR',
      nodeClass: 'gpcr',
      columnRole: 'mediator_receptor',
      site: 'Vessel',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'New downstream receptor placed in Col 3 via columnRole',
    },
    {
      id: 'novel_phys',
      name: 'Novel Tone',
      abbreviation: 'NTn',
      nodeClass: 'downstream',
      site: 'Vessel',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Physiology response',
    },
    {
      id: 'novel_ep',
      name: 'Novel Risk',
      abbreviation: 'NRk',
      nodeClass: 'endpoint',
      site: 'Systemic',
      systems: ['renal'],
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Clinical endpoint',
    },
  ];
  const edges: CausalEdge[] = [
    {
      id: 'e-nt-med',
      from: 'novel_tgt_a',
      to: 'novel_mediator',
      direction: 'promote',
      verb: 'synthesise',
      isFeedback: false,
      tissue: 'Plasma',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Target A -> Mediator',
    },
    {
      id: 'e-med-rec',
      from: 'novel_mediator',
      to: 'novel_receptor',
      direction: 'promote',
      verb: 'signal',
      isFeedback: false,
      tissue: 'Vessel',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Mediator -> Receptor',
    },
    {
      id: 'e-rec-phys',
      from: 'novel_receptor',
      to: 'novel_phys',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Vessel',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Receptor -> Physiology',
    },
    {
      id: 'e-phys-ep',
      from: 'novel_phys',
      to: 'novel_ep',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Systemic',
      sourceId: 'src-curated-raas',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Physiology -> Endpoint',
    },
  ];

  const drugsCatalog = { [newDrug.id]: newDrug };
  const res = runQualitativeInference({
    drugIds: [newDrug.id],
    context: EMPTY_CONTEXT,
    drugsCatalog,
    nodesCatalog: nodes,
    edgesCatalog: edges,
  });
  const layout = buildOrthogonalLayout({
    nodes: res.activeNodeIds
      .map((id) => resolveNodeDefinition(id, drugsCatalog, nodes)!)
      .filter(Boolean),
    edges: res.activeEdgeIds.map((id) => res.edgeResults[id].edge),
  });

  assert.equal(layout.validationIssues.length, 0, layout.validationIssues.join('; '));
  const tgtBox = layout.boxes.find((b) => b.groupKey === 'novel_tgt')!;
  assert.ok(tgtBox?.isGroup && tgtBox.members.length === 2);
  assert.equal(tgtBox.layer, 1, 'Multi-tissue target sits in Col 2 (layer 1)');

  const medBox = layout.boxes.find((b) => b.id === 'box:novel_mediator')!;
  const recBox = layout.boxes.find((b) => b.id === 'box:novel_receptor')!;
  assert.equal(medBox.layer, 2, 'New mediator sits in Col 3 (layer 2)');
  assert.equal(recBox.layer, 2, 'New receptor with columnRole=mediator_receptor sits in Col 3 (layer 2)');
  assert.ok(medBox.y < recBox.y, 'Mediator must sit strictly above its downstream receptor in Col 3');

  const physBox = layout.boxes.find((b) => b.id === 'box:novel_phys')!;
  const epBox = layout.boxes.find((b) => b.id === 'box:novel_ep')!;
  assert.equal(physBox.layer, 3, 'Downstream physiology sits in Col 4 (layer 3)');
  assert.equal(epBox.layer, 4, 'Endpoint sits in Col 5 (layer 4)');
});

test('Drug input order independence: permuting Triple Whammy drugIds produces identical states and active nodes', () => {
  const ctx = CASE_MAP['case-triple-whammy'].context;
  const req = CASE_MAP['case-triple-whammy'].requiredNodeIds;
  const orders = [
    ['lisinopril', 'furosemide', 'ibuprofen'],
    ['ibuprofen', 'furosemide', 'lisinopril'],
    ['furosemide', 'lisinopril', 'ibuprofen'],
  ];

  const runs = orders.map((drugIds) =>
    runQualitativeInference({ drugIds, context: ctx, requiredNodeIds: req }),
  );
  const snapshot = (r: (typeof runs)[number]) => ({
    hasUnverifiedLinks: r.hasUnverifiedLinks,
    nodes: r.activeNodeIds
      .slice()
      .sort()
      .map((id) => [id, r.nodeResults[id].state]),
  });

  assert.deepEqual(snapshot(runs[1]), snapshot(runs[0]));
  assert.deepEqual(snapshot(runs[2]), snapshot(runs[0]));
});

test('baroreflex-beta1 opposing verified self-induced feedback returns ? while keeping direct drug action visible as -', () => {
  const nodes: CausalNode[] = [
    {
      id: 'b1_self',
      name: 'Beta1 Self Test',
      abbreviation: 'β1s',
      nodeClass: 'gpcr',
      conflictRule: 'baroreflex-beta1',
      site: 'Cardiac',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Beta1 test node',
    },
    {
      id: 'bp_self',
      name: 'BP Self Test',
      abbreviation: 'BPs',
      nodeClass: 'physiology',
      site: 'Systemic',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'BP intermediate node',
    },
    {
      id: 'sns_self',
      name: 'SNS Self Test',
      abbreviation: 'SNSs',
      nodeClass: 'downstream',
      site: 'Autonomic',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Self-induced opposing feedback node',
    },
  ];
  const drug: DrugDefinition = {
    id: 'self_b1_drug',
    name: 'Self B1 Drug',
    abbreviation: 'SBD',
    drugClass: 'Beta blocker',
    drugClassZh: 'β 阻斷劑',
    descriptionZh: 'Direct beta1 blocker with pure self-induced opposing feedback',
    systems: ['cardiovascular'],
    sourceId: 'src-curated-cv',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 'b1_self',
        direction: 'inhibit',
        verb: 'antagonise',
        rawActionType: 'ANTAGONIST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-cv',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Direct antagonism',
      },
    ],
  };
  const edges: CausalEdge[] = [
    {
      id: 'e-b1-bp-self',
      from: 'b1_self',
      to: 'bp_self',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'b1 -> bp',
    },
    {
      id: 'e-bp-sns-self',
      from: 'bp_self',
      to: 'sns_self',
      direction: 'inhibit',
      verb: 'regulate',
      isFeedback: true,
      tissue: 'Autonomic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'bp ↓ -> sns ↑',
    },
    {
      id: 'e-sns-b1-self',
      from: 'sns_self',
      to: 'b1_self',
      direction: 'promote',
      verb: 'signal',
      isFeedback: true,
      tissue: 'Cardiac',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'sns ↑ -> b1 ↑',
    },
  ];
  const res = runQualitativeInference({
    drugIds: [drug.id],
    context: EMPTY_CONTEXT,
    drugsCatalog: { [drug.id]: drug },
    nodesCatalog: nodes,
    edgesCatalog: edges,
  });

  const b1 = res.nodeResults['b1_self'];
  const direct = b1.contributions.find((c) => c.drugAbbreviation === 'SBD');
  assert.equal(direct?.impliedEffect, '−', 'Direct drug contribution must remain visible as −');
  assert.equal(b1.state, 'undetermined', 'Self-induced opposing feedback must yield mixed ?');
  assert.ok(b1.contributions.some((c) => c.isFeedback && c.impliedEffect === 'undetermined'));
  assert.ok(b1.reasonZh.includes('undetermined'));
  assert.ok(b1.uncertaintyReasonsZh.length > 0);
});

test('Inactive condition-unmet and unreachable insufficient edges do NOT contaminate results or evidence badges', () => {
  const nodes: CausalNode[] = [
    {
      id: 't_clean',
      name: 'Clean Target',
      abbreviation: 'TC',
      nodeClass: 'enzyme',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-renal',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Verified target',
    },
    {
      id: 'mid_clean',
      name: 'Clean Physiology',
      abbreviation: 'MC',
      nodeClass: 'physiology',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-renal',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Verified physiology node',
    },
    {
      id: 'ep_clean',
      name: 'Clean Endpoint',
      abbreviation: 'EC',
      nodeClass: 'endpoint',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-renal',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Verified endpoint node',
    },
    {
      id: 'unreach_src',
      name: 'Unreachable Source',
      abbreviation: 'US',
      nodeClass: 'enzyme',
      site: 'Heart',
      systems: ['cardiovascular'],
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      kind: 'mechanism',
      descriptionZh: 'Not reachable from selected drug',
    },
  ];
  const drug: DrugDefinition = {
    id: 'clean_drug',
    name: 'Clean Drug',
    abbreviation: 'CLN',
    drugClass: 'Test agent',
    drugClassZh: '測試藥',
    descriptionZh: 'Verified drug',
    systems: ['renal'],
    sourceId: 'src-curated-renal',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 't_clean',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'ACTIVATOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-renal',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Verified activation',
      },
    ],
  };
  const edges: CausalEdge[] = [
    {
      id: 'e-clean-1',
      from: 't_clean',
      to: 'mid_clean',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-curated-renal',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified path',
    },
    {
      id: 'e-clean-2',
      from: 'mid_clean',
      to: 'ep_clean',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-curated-renal',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified path to endpoint',
    },
    {
      id: 'e-inactive-insuff',
      from: 't_clean',
      to: 'mid_clean',
      direction: 'inhibit',
      verb: 'inhibit',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Condition-gated insufficient edge (inactive when asthma=absent)',
      condition: {
        contextKey: 'asthma',
        allowedValues: ['present'],
        unmetBehavior: 'inactive',
        noteZh: 'Inactive when asthma absent',
      },
    },
    {
      id: 'e-unreach-insuff',
      from: 'unreach_src',
      to: 'mid_clean',
      direction: 'inhibit',
      verb: 'inhibit',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-primekg',
      reviewStatus: 'insufficient',
      mechanismDetailZh: 'Unreachable insufficient edge',
    },
  ];

  const res = runQualitativeInference({
    drugIds: [drug.id],
    context: { ...EMPTY_CONTEXT, asthma: 'absent' },
    drugsCatalog: { [drug.id]: drug },
    nodesCatalog: nodes,
    edgesCatalog: edges,
  });

  assert.equal(res.hasUnverifiedLinks, false, 'Inactive/unreachable insufficient edges must not set hasUnverifiedLinks');
  for (const id of ['mid_clean', 'ep_clean']) {
    const r = res.nodeResults[id];
    assert.equal(r.state, '+', `${id} must stay +`);
    assert.equal(r.hasUnverifiedEvidence, false, `${id} must not be marked unverified`);
    assert.equal(r.hasUnverifiedInputDependency, false, `${id} must have no unverified input dependency`);
    assert.equal(r.hasInsufficientInputDependency, false, `${id} must have no insufficient input dependency`);
    assert.equal(getDerivedEvidenceLabelZh('verified', r.hasUnverifiedInputDependency, r.hasInsufficientInputDependency), null);
  }
  assert.equal(res.activeEdgeIds.includes('e-inactive-insuff'), false);
  assert.equal(res.activeEdgeIds.includes('e-unreach-insuff'), false);
});

test('Transitive derived evidence badge distinguishes verified definition from unverified/insufficient inputs across inference and export', () => {
  const nodes: CausalNode[] = [
    {
      id: 't_v',
      name: 'Verified Target',
      abbreviation: 'TV',
      nodeClass: 'enzyme',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-renal',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Verified target',
    },
    {
      id: 'mid_unv_in',
      name: 'Verified Mid (Unverified Input)',
      abbreviation: 'MU',
      nodeClass: 'physiology',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-renal',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Verified definition fed by unverified edge',
    },
    {
      id: 'ep_unv_chain',
      name: 'Verified Endpoint (Transitive Unverified)',
      abbreviation: 'EU',
      nodeClass: 'endpoint',
      site: 'Kidney',
      systems: ['renal'],
      sourceId: 'src-curated-renal',
      reviewStatus: 'verified',
      kind: 'endpoint',
      descriptionZh: 'Verified definition fed transitively via verified edge from unverified input',
    },
  ];
  const drug: DrugDefinition = {
    id: 'drv_unv_edge',
    name: 'Test Drug',
    abbreviation: 'TDR',
    drugClass: 'Test class',
    drugClassZh: '測試類',
    descriptionZh: 'Verified drug',
    systems: ['renal'],
    sourceId: 'src-curated-renal',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 't_v',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'ACTIVATOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-renal',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Verified drug edge',
      },
    ],
  };
  const edges: CausalEdge[] = [
    {
      id: 'e-unv-1',
      from: 't_v',
      to: 'mid_unv_in',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-primekg',
      reviewStatus: 'unverified',
      mechanismDetailZh: 'Unverified active edge',
    },
    {
      id: 'e-ver-2',
      from: 'mid_unv_in',
      to: 'ep_unv_chain',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Kidney',
      sourceId: 'src-curated-renal',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified downstream edge carrying transitive unverified dependency',
    },
  ];
  const drugsCatalog = { [drug.id]: drug };
  const res = runQualitativeInference({
    drugIds: [drug.id],
    context: EMPTY_CONTEXT,
    drugsCatalog,
    nodesCatalog: nodes,
    edgesCatalog: edges,
  });

  // Upstream target stays completely clean
  assert.equal(res.nodeResults['t_v'].hasUnverifiedInputDependency, false);
  assert.equal(res.nodeResults['t_v'].hasUnverifiedEvidence, false);

  // Direct and transitive downstream nodes keep verified definition but flag derived input dependency
  for (const id of ['mid_unv_in', 'ep_unv_chain']) {
    const r = res.nodeResults[id];
    assert.equal(r.state, '+');
    assert.equal(r.hasUnverifiedEvidence, true);
    assert.equal(r.hasUnverifiedInputDependency, true);
    assert.equal(r.hasInsufficientInputDependency, false);
  }

  const layout = buildOrthogonalLayout({
    nodes: res.activeNodeIds.map((id) => resolveNodeDefinition(id, drugsCatalog, nodes)!).filter(Boolean),
    edges: res.activeEdgeIds.map((id) => res.edgeResults[id].edge),
  });
  const tab: WorkspaceTab = {
    id: 'tab-transitive-badge',
    label: 'Transitive badge',
    drugIds: [drug.id],
    context: EMPTY_CONTEXT,
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const bundle = buildExportBundle(tab, res, layout, { drugsCatalog, nodesCatalog: nodes });
  const expMid = bundle.results.physiology.find((n) => n.id === 'mid_unv_in')!;
  const expEp = bundle.results.endpoints.find((n) => n.id === 'ep_unv_chain')!;
  assert.equal(expMid.reviewStatus, 'verified');
  assert.equal(expMid.hasUnverifiedInputDependency, true);
  assert.equal(expMid.hasInsufficientInputDependency, false);
  assert.equal(expMid.evidenceLabelZh, 'Derivation includes unverified data');
  assert.equal(expEp.reviewStatus, 'verified');
  assert.equal(expEp.hasUnverifiedInputDependency, true);
  assert.equal(expEp.evidenceLabelZh, 'Derivation includes unverified data');
});

test('Unknown context does NOT equal unmet condition: retains uncertainty for unmetBehavior inactive and undetermined alike', () => {
  const nodes: CausalNode[] = [
    {
      id: 't_cond',
      name: 'Conditional Target',
      abbreviation: 'TC',
      nodeClass: 'enzyme',
      site: 'Airway',
      systems: ['respiratory'],
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Verified target',
    },
    {
      id: 'mid_inact_rule',
      name: 'Mid (unmetBehavior inactive)',
      abbreviation: 'MI',
      nodeClass: 'physiology',
      site: 'Airway',
      systems: ['respiratory'],
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Verified node receiving verified base + conditional(inactive) edge',
    },
    {
      id: 'mid_undet_rule',
      name: 'Mid (unmetBehavior undetermined)',
      abbreviation: 'MU',
      nodeClass: 'physiology',
      site: 'Airway',
      systems: ['respiratory'],
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Verified node receiving verified base + conditional(undetermined) edge',
    },
  ];
  const drug: DrugDefinition = {
    id: 'cond_test_drug',
    name: 'Cond Test Drug',
    abbreviation: 'CTD',
    drugClass: 'Test class',
    drugClassZh: '測試類',
    descriptionZh: 'Verified test drug',
    systems: ['respiratory'],
    sourceId: 'src-curated-resp',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 't_cond',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'ACTIVATOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-resp',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Activates t_cond',
      },
    ],
  };
  const edges: CausalEdge[] = [
    {
      id: 'e-base-mi',
      from: 't_cond',
      to: 'mid_inact_rule',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Airway',
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified unconditional promote edge',
    },
    {
      id: 'e-cond-inact',
      from: 't_cond',
      to: 'mid_inact_rule',
      direction: 'inhibit',
      verb: 'inhibit',
      isFeedback: false,
      tissue: 'Airway',
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Conditional inhibit edge (inactive only when explicitly absent)',
      condition: {
        contextKey: 'nsaidSensitivity',
        allowedValues: ['present'],
        unmetBehavior: 'inactive',
        noteZh: '僅於 NSAID 氣道敏感時成立。',
      },
    },
    {
      id: 'e-base-mu',
      from: 't_cond',
      to: 'mid_undet_rule',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Airway',
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Verified unconditional promote edge',
    },
    {
      id: 'e-cond-undet',
      from: 't_cond',
      to: 'mid_undet_rule',
      direction: 'inhibit',
      verb: 'inhibit',
      isFeedback: false,
      tissue: 'Airway',
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Conditional inhibit edge (undetermined when unmet)',
      condition: {
        contextKey: 'nsaidSensitivity',
        allowedValues: ['present'],
        unmetBehavior: 'undetermined',
        noteZh: '無法排除敏感時須保留不確定性。',
      },
    },
  ];
  const drugsCatalog = { [drug.id]: drug };

  // 1. Explicitly absent: conditional edges stay inactive -> '+'
  const absRes = runQualitativeInference({
    drugIds: [drug.id],
    context: { ...EMPTY_CONTEXT, nsaidSensitivity: 'absent' },
    drugsCatalog,
    nodesCatalog: nodes,
    edgesCatalog: edges,
  });
  assert.equal(absRes.edgeResults['e-cond-inact'].active, false);
  assert.equal(absRes.edgeResults['e-cond-inact'].conditionStatus, 'unmet-inactive');
  assert.equal(absRes.nodeResults['mid_inact_rule'].state, '+');
  assert.equal(absRes.edgeResults['e-cond-undet'].active, false);
  assert.equal(absRes.edgeResults['e-cond-undet'].conditionStatus, 'unmet-inactive');
  assert.equal(absRes.nodeResults['mid_undet_rule'].state, '+');

  // 2. Context unknown: conditional edges stay inactive (conditionStatus='unknown'), '?' strictly for mixed responses
  const unkRes = runQualitativeInference({
    drugIds: [drug.id],
    context: { ...EMPTY_CONTEXT, nsaidSensitivity: 'unknown' },
    drugsCatalog,
    nodesCatalog: nodes,
    edgesCatalog: edges,
  });
  assert.equal(unkRes.edgeResults['e-cond-inact'].active, false);
  assert.equal(unkRes.edgeResults['e-cond-inact'].conditionMet, false);
  assert.equal(unkRes.edgeResults['e-cond-inact'].conditionStatus, 'unknown');
  assert.equal(unkRes.nodeResults['mid_inact_rule'].state, '+');
  assert.equal(unkRes.edgeResults['e-cond-undet'].active, false);
  assert.equal(unkRes.edgeResults['e-cond-undet'].conditionStatus, 'unknown');
  assert.equal(unkRes.nodeResults['mid_undet_rule'].state, '+');
  assert.equal(unkRes.nodeResults['mid_inact_rule'].hasInsufficientInputDependency, false);
  assert.equal(unkRes.nodeResults['mid_inact_rule'].hasUnverifiedInputDependency, false);

  // Verify export preserves internalReviewStatus & conditionStatus='unknown' without externalEvidence fields
  const layout = buildOrthogonalLayout({
    nodes: unkRes.activeNodeIds.map((id) => resolveNodeDefinition(id, drugsCatalog, nodes)!).filter(Boolean),
    edges: unkRes.activeEdgeIds.map((id) => unkRes.edgeResults[id].edge),
  });
  const tab: WorkspaceTab = {
    id: 'tab-unk-cond',
    label: 'Unknown condition',
    drugIds: [drug.id],
    context: { ...EMPTY_CONTEXT, nsaidSensitivity: 'unknown' },
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const bundle = buildExportBundle(tab, unkRes, layout, { drugsCatalog, nodesCatalog: nodes });
  const expEdge = bundle.results.edges.find((e) => e.id === 'e-base-mi')!;
  const expNode = bundle.results.physiology.find((n) => n.id === 'mid_inact_rule')!;
  assert.equal(bundle.results.edges.some((e) => e.id === 'e-cond-inact'), false);
  assert.equal(unkRes.edgeResults['e-cond-inact'].conditionStatus, 'unknown');
  assert.equal(expEdge.internalReviewStatus, 'verified');
  assert.equal('externalEvidenceStatus' in expEdge, false);
  assert.equal(expNode.internalReviewStatus, 'verified');
  assert.equal('externalEvidenceStatus' in expNode, false);
});

test('Restores candidate directions (+/-) with unverified markers while reserving ? strictly for mixed responses', () => {
  const aml = CASE_MAP['case-amlodipine'];
  assert.equal(aml.context.baroreflex, 'normal');
  assert.equal(aml.compareContext?.baroreflex, 'attenuated');
  assert.equal(aml.contextPendingNoteZh, undefined);

  const amlRes = runQualitativeInference({ drugIds: aml.drugIds, context: aml.context });
  assert.equal(amlRes.nodeResults.cav12_vascular.state, '−');
  assert.equal(amlRes.nodeResults.tachycardia_risk.state, '+');
  assert.equal(amlRes.nodeResults.tachycardia_risk.hasUnverifiedInputDependency, true);
  assert.equal(amlRes.nodeResults.tachycardia_risk.hasInsufficientInputDependency, false);
  assert.equal(amlRes.edgeResults['e-hr-tachy'].edge.direction, 'promote', 'Raw candidate direction preserved');
  assert.equal(amlRes.edgeResults['e-hr-tachy'].edge.reviewStatus, 'unverified');
  assert.equal(amlRes.edgeResults['e-hr-tachy'].transmittedEffect, '+');

  // Triple Whammy has hr='+', so unverified e-hr-tachy participates and derives tachycardia_risk='+' labeled unverified
  const tw = CASE_MAP['case-triple-whammy'];
  const twRes = runQualitativeInference({ drugIds: tw.drugIds, context: tw.context });
  assert.equal(twRes.nodeResults.hr.state, '+');
  assert.equal(twRes.nodeResults.tachycardia_risk.state, '+');
  assert.equal(twRes.nodeResults.tachycardia_risk.hasUnverifiedEvidence, true);
  assert.equal(twRes.nodeResults.tachycardia_risk.hasUnverifiedInputDependency, true);
  assert.equal(
    getDerivedEvidenceLabelZh(
      resolveNodeDefinition('tachycardia_risk')!.reviewStatus,
      twRes.nodeResults.tachycardia_risk.hasUnverifiedInputDependency,
      twRes.nodeResults.tachycardia_risk.hasInsufficientInputDependency,
    ),
    'Derivation includes unverified data',
  );

  const proUnk = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present', volume: 'normal', baroreflex: 'normal', diabetes: 'unknown' },
  });
  assert.equal(proUnk.edgeResults['e-glucose-hypoglyc'].conditionStatus, 'unknown');
  assert.equal(proUnk.edgeResults['e-glucose-hypoglyc'].conditionMet, false);
  assert.equal(proUnk.nodeResults.blood_glucose.state, '−');
  assert.equal(proUnk.nodeResults.blood_glucose.hasUnverifiedEvidence, true);
  assert.equal(proUnk.nodeResults.hypoglycemia_risk.state, '0');

  const proDm = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present', volume: 'normal', baroreflex: 'normal', diabetes: 'present' },
  });
  assert.equal(proDm.edgeResults['e-glucose-hypoglyc'].conditionStatus, 'met');
  assert.equal(proDm.edgeResults['e-beta2v-glucose'].edge.direction, 'promote', 'Raw candidate direction preserved');
  assert.equal(proDm.edgeResults['e-beta2v-glucose'].edge.reviewStatus, 'unverified');
  assert.equal(proDm.edgeResults['e-beta2v-glucose'].transmittedEffect, '−');
  assert.equal(proDm.nodeResults.blood_glucose.state, '−');
  assert.equal(proDm.nodeResults.blood_glucose.hasUnverifiedEvidence, true);
  assert.equal(proDm.nodeResults.hypoglycemia_risk.state, '+');
  assert.equal(proDm.nodeResults.hypoglycemia_risk.hasUnverifiedEvidence, true);
});

test('diabetes=present only enables e-glucose-hypoglyc condition and never forces hypoglycemia_risk=+ on its own', () => {
  // 1. No drug suppressing blood_glucose (blood_glucose = '0') under diabetes='present'
  const lisDm = runQualitativeInference({
    drugIds: ['lisinopril'],
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'normal', diabetes: 'present' },
  });
  assert.equal(lisDm.nodeResults.blood_glucose.state, '0');
  assert.equal(lisDm.edgeResults['e-glucose-hypoglyc'].conditionStatus, 'met');
  assert.equal(lisDm.edgeResults['e-glucose-hypoglyc'].transmittedEffect, '0');
  assert.equal(lisDm.nodeResults.hypoglycemia_risk.state, '0');

  // 2. Synthetic drug with mixed (undetermined) effect on blood_glucose under diabetes='present' propagates '?'
  const synthDrug: DrugDefinition = {
    id: 'synth-gluc-undet',
    name: 'Synth Gluc Undet',
    abbreviation: 'SGU',
    drugClass: 'Test',
    drugClassZh: '測試',
    descriptionZh: 'Synthetic drug with mixed glucose direction',
    systems: ['metabolic'],
    sourceId: 'src-curated-unverified-ext',
    reviewStatus: 'unverified',
    actions: [
      {
        targetNodeId: 'blood_glucose',
        direction: 'undetermined',
        verb: 'modulate',
        rawActionType: 'MODULATOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-unverified-ext',
        reviewStatus: 'insufficient',
        mechanismNoteZh: 'Mixed candidate effect on blood glucose',
      },
    ],
  };
  const synthRes = runQualitativeInference({
    drugIds: [synthDrug.id],
    context: { ...EMPTY_CONTEXT, diabetes: 'present' },
    drugsCatalog: { [synthDrug.id]: synthDrug },
  });
  assert.equal(synthRes.nodeResults.blood_glucose.state, 'undetermined');
  assert.equal(synthRes.edgeResults['e-glucose-hypoglyc'].conditionStatus, 'met');
  assert.equal(synthRes.edgeResults['e-glucose-hypoglyc'].transmittedEffect, 'undetermined');
  assert.equal(synthRes.nodeResults.hypoglycemia_risk.state, 'undetermined');

  // 3. Synthetic unverified drug with blood_glucose = '−' under diabetes='present' yields '+' (and marks unverified)
  const synthGlucDown: DrugDefinition = {
    ...synthDrug,
    id: 'synth-gluc-down',
    actions: [
      {
        ...synthDrug.actions[0],
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        reviewStatus: 'unverified',
        mechanismNoteZh: 'Unverified direct glucose suppression',
      },
    ],
  };
  const synthDownRes = runQualitativeInference({
    drugIds: [synthGlucDown.id],
    context: { ...EMPTY_CONTEXT, diabetes: 'present' },
    drugsCatalog: { [synthGlucDown.id]: synthDownResInputDrug(synthGlucDown) },
  });
  assert.equal(synthDownRes.nodeResults.blood_glucose.state, '−');
  assert.equal(synthDownRes.edgeResults['e-glucose-hypoglyc'].conditionStatus, 'met');
  assert.equal(synthDownRes.nodeResults.hypoglycemia_risk.state, '+');
  assert.equal(synthDownRes.nodeResults.hypoglycemia_risk.hasUnverifiedEvidence, true);

  const proDm = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present', volume: 'normal', baroreflex: 'normal', diabetes: 'present' },
  });
  assert.equal(proDm.nodeResults.blood_glucose.state, '−');
  assert.equal(proDm.nodeResults.blood_glucose.hasUnverifiedEvidence, true);
  assert.equal(proDm.edgeResults['e-glucose-hypoglyc'].conditionStatus, 'met');
  assert.equal(proDm.nodeResults.hypoglycemia_risk.state, '+');
  assert.equal(proDm.nodeResults.hypoglycemia_risk.hasUnverifiedEvidence, true);
  assert.equal(proDm.edgeResults['e-beta2v-glucose'].edge.reviewStatus, 'unverified');
});

function synthDownResInputDrug(d: DrugDefinition): DrugDefinition {
  return d;
}

test('baroreflex context (normal / attenuated / unknown): resolves +/-/0 cleanly across reflex conditions with zero stale states', () => {
  const aml = CASE_MAP['case-amlodipine'];
  const assertNoStaleContribs = (res: ReturnType<typeof runQualitativeInference>) => {
    for (const nr of Object.values(res.nodeResults)) {
      for (const c of nr.contributions) {
        if (!c.fromNodeId.startsWith('drug:')) {
          assert.equal(
            c.fromState,
            res.nodeResults[c.fromNodeId].state,
            `Stale contribution in ${nr.nodeId} <- ${c.fromNodeId}`,
          );
        }
      }
    }
  };

  // 1. Normal: e-bp-sns-fb condition met; full convergence derives sympathetic_tone/beta1_cardiac/hr/tachycardia_risk = '+' and renin = '+'
  const norm = runQualitativeInference({
    drugIds: aml.drugIds,
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'normal' },
  });
  assertNoStaleContribs(norm);
  assert.equal(norm.edgeResults['e-bp-sns-fb'].conditionStatus, 'met');
  assert.equal(norm.edgeResults['e-bp-sns-fb'].conditionMet, true);
  assert.equal(norm.nodeResults.cav12_vascular.state, '−');
  assert.equal(norm.nodeResults.svr.state, '−');
  assert.equal(norm.nodeResults.bp.state, '−');
  assert.equal(norm.nodeResults.renin.state, '+');
  assert.equal(norm.nodeResults.sympathetic_tone.state, '+');
  assert.equal(norm.nodeResults.beta1_cardiac.state, '+');
  assert.equal(norm.nodeResults.hr.state, '+');
  assert.equal(norm.nodeResults.tachycardia_risk.state, '+');

  // 2. Attenuated: e-bp-sns-fb inactive -> reflex sympathetic/HR/tachycardia_risk remain 0 while bp stays −
  const att = runQualitativeInference({
    drugIds: aml.drugIds,
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'attenuated' },
  });
  assertNoStaleContribs(att);
  assert.equal(att.edgeResults['e-bp-sns-fb'].active, false);
  assert.equal(att.edgeResults['e-bp-sns-fb'].conditionStatus, 'unmet-inactive');
  assert.equal(att.edgeResults['e-bp-sns-fb'].conditionMet, false);
  assert.equal(att.nodeResults.cav12_vascular.state, '−');
  assert.equal(att.nodeResults.bp.state, '−');
  assert.equal(att.nodeResults.sympathetic_tone.state, '0');
  assert.equal(att.nodeResults.beta1_cardiac.state, '0');
  assert.equal(att.nodeResults.hr.state, '0');
  assert.equal(att.nodeResults.tachycardia_risk.state, '0');
  assert.ok(att.nodeResults.sympathetic_tone.contextShiftZh?.includes('Attenuated baroreflex'));

  // 3. Unknown: conditionStatus='unknown', inactive (0), logged in defaultsUsedZh & export
  const unk = runQualitativeInference({
    drugIds: aml.drugIds,
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'unknown' },
  });
  assertNoStaleContribs(unk);
  assert.equal(unk.edgeResults['e-bp-sns-fb'].active, false);
  assert.equal(unk.edgeResults['e-bp-sns-fb'].conditionStatus, 'unknown');
  assert.equal(unk.edgeResults['e-bp-sns-fb'].conditionMet, false);
  assert.equal(unk.nodeResults.sympathetic_tone.state, '0');
  assert.ok(unk.defaultsUsedZh.some((d) => d.includes('Baroreflex status unspecified')));

  // 4. Triple Whammy: efferent=−, gfr=−, aki=+ cleanly across normal / attenuated / unknown
  const tw = CASE_MAP['case-triple-whammy'];
  const twNorm = runQualitativeInference({ drugIds: tw.drugIds, context: { ...tw.context, baroreflex: 'normal' } });
  const twAtt = runQualitativeInference({ drugIds: tw.drugIds, context: { ...tw.context, baroreflex: 'attenuated' } });
  const twUnk = runQualitativeInference({ drugIds: tw.drugIds, context: { ...tw.context, baroreflex: 'unknown' } });
  assertNoStaleContribs(twNorm);
  assertNoStaleContribs(twAtt);
  assertNoStaleContribs(twUnk);
  for (const r of [twNorm, twAtt, twUnk]) {
    assert.equal(r.nodeResults.efferent_tone.state, '−');
    assert.equal(r.nodeResults.gfr.state, '−');
    assert.equal(r.nodeResults.aki_risk.state, '+');
  }

  const layout = buildOrthogonalLayout({
    nodes: unk.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean),
    edges: unk.activeEdgeIds.map((id) => unk.edgeResults[id].edge),
  });
  const tab: WorkspaceTab = {
    id: 'tab-baro-unk',
    label: 'Amlodipine unknown baroreflex',
    drugIds: aml.drugIds,
    context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'unknown' },
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const bundle = buildExportBundle(tab, unk, layout);
  const expToneEdge = bundle.results.edges.find((e) => e.id === 'e-cav12v-tone')!;
  assert.equal(bundle.results.edges.some((e) => e.id === 'e-bp-sns-fb'), false);
  assert.equal(unk.edgeResults['e-bp-sns-fb'].conditionStatus, 'unknown');
  assert.equal(expToneEdge.internalReviewStatus, 'verified');
  assert.equal('externalEvidenceStatus' in expToneEdge, false);
  assert.equal(bundle.inputs.defaultsUsedZh.some((d) => d.includes('Baroreflex status unspecified')), true);
});

test('Feedback iteration cap stops cleanly on non-convergence, records reason, marks affected/downstream nodes as ?, and spares converged branches', () => {
  const testDrug: DrugDefinition = {
    id: 'drug-cap-test',
    name: 'Cap Test Drug',
    abbreviation: 'CTD',
    drugClass: 'Test',
    drugClassZh: '測試',
    descriptionZh: 'Test drug for feedback iteration cap',
    systems: ['cardiovascular'],
    sourceId: 'src-curated-cv',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 't_loop',
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-cv',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Suppresses t_loop',
      },
      {
        targetNodeId: 't_indep',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'ACTIVATOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-cv',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Independent branch stays converged',
      },
    ],
  };
  const nodes: CausalNode[] = [
    {
      id: 't_loop',
      name: 'Loop Target',
      abbreviation: null,
      nodeClass: 'enzyme',
      site: 'Vascular',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Loop target',
    },
    {
      id: 'm_a',
      name: 'Mediator A',
      abbreviation: null,
      nodeClass: 'physiology',
      site: 'Systemic',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Hop A',
    },
    {
      id: 'm_b',
      name: 'Mediator B',
      abbreviation: null,
      nodeClass: 'physiology',
      site: 'Systemic',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Hop B',
    },
    {
      id: 'm_c',
      name: 'Mediator C',
      abbreviation: null,
      nodeClass: 'physiology',
      site: 'Systemic',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'physiology',
      descriptionZh: 'Hop C (feedback source)',
    },
    {
      id: 'ep_down',
      name: 'Downstream Risk',
      abbreviation: null,
      nodeClass: 'endpoint',
      site: 'Systemic',
      systems: ['cardiovascular'],
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      kind: 'endpoint',
      isClinicalRisk: true,
      descriptionZh: 'Endpoint downstream of loop',
    },
    {
      id: 't_indep',
      name: 'Independent Target',
      abbreviation: null,
      nodeClass: 'gpcr',
      site: 'Airway',
      systems: ['respiratory'],
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      kind: 'mechanism',
      descriptionZh: 'Independent branch',
    },
    {
      id: 'ep_indep',
      name: 'Independent Endpoint',
      abbreviation: null,
      nodeClass: 'endpoint',
      site: 'Airway',
      systems: ['respiratory'],
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      kind: 'endpoint',
      isClinicalRisk: true,
      descriptionZh: 'Unaffected converged branch',
    },
  ];
  const edges: CausalEdge[] = [
    {
      id: 'e-loop-a',
      from: 't_loop',
      to: 'm_a',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 't_loop -> m_a',
    },
    {
      id: 'e-a-b',
      from: 'm_a',
      to: 'm_b',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: true,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Delayed multi-hop feedback hop m_a -> m_b',
    },
    {
      id: 'e-b-c',
      from: 'm_b',
      to: 'm_c',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'm_b -> m_c',
    },
    {
      id: 'e-c-down',
      from: 'm_c',
      to: 'ep_down',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'm_c -> ep_down',
    },
    {
      id: 'e-c-fb-a',
      from: 'm_c',
      to: 'm_a',
      direction: 'inhibit',
      verb: 'regulate',
      isFeedback: true,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Opposing feedback m_c -| m_a',
    },
    {
      id: 'e-indep-ep',
      from: 't_indep',
      to: 'ep_indep',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Airway',
      sourceId: 'src-curated-resp',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Independent converged edge',
    },
  ];
  const drugsCatalog = { [testDrug.id]: testDrug };

  // With cap = 1, m_b changes to '−' on pass 1 before m_c -> ep_down -> m_a feedback settles.
  // Hitting the cap must force m_b AND its downstream nodes (m_c, ep_down) to '?' rather than returning intermediate '−'/'0'.
  const capped = runQualitativeInference({
    drugIds: [testDrug.id],
    context: { ...EMPTY_CONTEXT },
    drugsCatalog,
    nodesCatalog: nodes,
    edgesCatalog: edges,
    maxFeedbackIterations: 1,
  });

  assert.equal(capped.nodeResults['m_b'].state, 'undetermined');
  assert.equal(capped.nodeResults['m_c'].state, 'undetermined');
  assert.equal(capped.nodeResults['ep_down'].state, 'undetermined');
  assert.ok(capped.nodeResults['m_b'].reasonZh.includes('maximum iteration'));
  assert.ok(capped.nodeResults['ep_down'].reasonZh.includes('maximum iteration'));
  assert.ok(capped.nodeResults['ep_down'].uncertaintyReasonsZh.some((r) => r.includes('maximum iteration')));
  assert.ok(capped.warningsZh.some((w) => w.includes('maximum iteration') && w.includes('without convergence')));

  // Zero stale contribution fromState values even after hitting cap
  for (const nr of Object.values(capped.nodeResults)) {
    for (const c of nr.contributions) {
      if (!c.fromNodeId.startsWith('drug:')) {
        assert.equal(c.fromState, capped.nodeResults[c.fromNodeId].state);
      }
    }
  }

  // Independent converged branch is NOT polluted
  assert.equal(capped.nodeResults['t_indep'].state, '+');
  assert.equal(capped.nodeResults['ep_indep'].state, '+');

  // Verify export preserves the non-convergence warning and reason
  const layout = buildOrthogonalLayout({
    nodes: capped.activeNodeIds.map((id) => resolveNodeDefinition(id, drugsCatalog, nodes)!).filter(Boolean),
    edges: capped.activeEdgeIds.map((id) => capped.edgeResults[id].edge),
  });
  const tab: WorkspaceTab = {
    id: 'tab-cap-test',
    label: 'Cap Test',
    drugIds: [testDrug.id],
    context: { ...EMPTY_CONTEXT },
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const bundle = buildExportBundle(tab, capped, layout, { drugsCatalog, nodesCatalog: nodes });
  assert.ok(bundle.warningsZh.some((w) => w.includes('maximum iteration')));
  const expDown = bundle.results.endpoints.find((e) => e.id === 'ep_down')!;
  assert.equal(expDown.state, 'undetermined');
  assert.ok(expDown.reasonZh.includes('maximum iteration'));

  // Under default cap, if an isolated negative feedback loop genuinely oscillates +/-, oscillation guard catches it -> '?'
  const oscDrug: DrugDefinition = {
    ...testDrug,
    id: 'drug-osc',
    actions: [
      {
        targetNodeId: 'm_a',
        direction: 'promote',
        verb: 'activate',
        rawActionType: 'ACTIVATOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-curated-cv',
        reviewStatus: 'verified',
        mechanismNoteZh: 'Drives m_a +',
      },
    ],
  };
  const oscEdges: CausalEdge[] = [
    {
      id: 'e-osc-fwd',
      from: 'm_a',
      to: 'm_b',
      direction: 'inhibit',
      verb: 'regulate',
      isFeedback: true,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Inhibitory feedback loop',
    },
    {
      id: 'e-osc-back',
      from: 'm_b',
      to: 'm_a',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: true,
      tissue: 'Systemic',
      sourceId: 'src-curated-cv',
      reviewStatus: 'verified',
      mechanismDetailZh: 'Return leg',
    },
  ];
  const oscRes = runQualitativeInference({
    drugIds: [oscDrug.id],
    context: { ...EMPTY_CONTEXT },
    drugsCatalog: { [oscDrug.id]: oscDrug },
    nodesCatalog: nodes.filter((n) => n.id === 'm_a' || n.id === 'm_b'),
    edgesCatalog: oscEdges,
  });
  assert.equal(oscRes.nodeResults['m_a'].state, 'undetermined');
  assert.equal(oscRes.nodeResults['m_b'].state, 'undetermined');

  // A stable fixed point reached after several feedback passes is not a cycle.
  // In particular, it must not turn either independent drug target into '?'.
  const delayedChain = runQualitativeInference({
    drugIds: [testDrug.id],
    context: { ...EMPTY_CONTEXT },
    drugsCatalog,
    nodesCatalog: nodes,
    edgesCatalog: edges
      .filter((e) => ['e-loop-a', 'e-a-b', 'e-b-c', 'e-c-down', 'e-indep-ep'].includes(e.id))
      .map((e) => (e.id === 'e-indep-ep' ? e : { ...e, isFeedback: true })),
  });
  assert.equal(delayedChain.nodeResults.t_loop.state, '−');
  assert.equal(delayedChain.nodeResults.t_indep.state, '+');
  assert.equal(delayedChain.nodeResults.ep_down.state, '−');
  assert.equal(delayedChain.nodeResults.ep_indep.state, '+');
  assert.ok(!delayedChain.warningsZh.some((w) => w.includes('oscillation')));
});

test('Propranolol direct beta2 inhibition is not contaminated by other feedback loops', () => {
  for (const baroreflex of ['normal', 'attenuated', 'unknown'] as const) {
    const result = runQualitativeInference({
      drugIds: ['propranolol'],
      context: { ...EMPTY_CONTEXT, volume: 'normal', asthma: 'present', baroreflex },
    });
    for (const id of ['beta2_airway', 'beta2_vascular']) {
      assert.equal(result.nodeResults[id].state, '−', `${id}: ${baroreflex}`);
      assert.ok(!result.nodeResults[id].reasonZh.includes('oscillation'), `${id}: ${baroreflex}`);
    }
  }
});

test('Preserves internal reviewStatus, keeps direct actions visible under mixed ?, and removes external verification fields from export', () => {
  const proRes = runQualitativeInference({
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present', volume: 'normal', baroreflex: 'normal', diabetes: 'present' },
  });

  // 1. Internal reviewStatus preserved across Propranolol & baroreflex edges
  assert.equal(proRes.edgeResults['drug-edge:propranolol:beta1_cardiac:0'].edge.reviewStatus, 'verified');
  assert.equal(proRes.edgeResults['drug-edge:propranolol:beta2_vascular:3'].edge.reviewStatus, 'unverified');

  // 2. Combined beta1_cardiac = '?' does NOT erase Propranolol's direct action '−'
  const beta1Node = proRes.nodeResults.beta1_cardiac;
  assert.equal(beta1Node.state, 'undetermined');
  const proContrib = beta1Node.contributions.find((c) => c.edgeId === 'drug-edge:propranolol:beta1_cardiac:0');
  assert.ok(proContrib, 'Propranolol direct contribution to beta1_cardiac must remain recorded');
  assert.equal(proContrib!.impliedEffect, '−');
  assert.equal(proContrib!.reviewStatus, 'verified');

  // 3. beta2_vascular remains unsplit, e-beta2v-glucose derives blood_glucose='−' clearly flagged as unverified
  assert.ok(resolveNodeDefinition('beta2_vascular'), 'beta2_vascular node must remain unsplit');
  assert.equal(resolveNodeDefinition('beta2_metabolic'), undefined);
  const glucEdge = proRes.edgeResults['e-beta2v-glucose'];
  assert.equal(glucEdge.edge.reviewStatus, 'unverified');
  assert.equal(glucEdge.edge.direction, 'promote', 'Raw candidate direction preserved');
  assert.ok(glucEdge.edge.mechanismDetailZh.includes('glycogenolysis'));
  assert.equal(glucEdge.transmittedEffect, '−');

  for (const dm of ['present', 'absent', 'unknown'] as const) {
    const r = runQualitativeInference({
      drugIds: ['propranolol'],
      context: { ...EMPTY_CONTEXT, volume: 'normal', baroreflex: 'normal', diabetes: dm },
    });
    assert.equal(r.nodeResults.blood_glucose.state, '−');
    assert.equal(r.nodeResults.blood_glucose.hasUnverifiedEvidence, true);
    assert.equal(r.nodeResults.blood_glucose.hasUnverifiedInputDependency, true);
    if (dm === 'present') {
      assert.equal(r.nodeResults.hypoglycemia_risk.state, '+');
    } else {
      assert.equal(r.nodeResults.hypoglycemia_risk.state, '0');
    }
    assert.equal(
      getDerivedEvidenceLabelZh(
        resolveNodeDefinition('blood_glucose')!.reviewStatus,
        r.nodeResults.blood_glucose.hasUnverifiedInputDependency,
        r.nodeResults.blood_glucose.hasInsufficientInputDependency,
      ),
      'Definition unverified',
    );
    assert.equal(
      getDerivedEvidenceLabelZh(
        resolveNodeDefinition('hypoglycemia_risk')!.reviewStatus,
        r.nodeResults.hypoglycemia_risk.hasUnverifiedInputDependency,
        r.nodeResults.hypoglycemia_risk.hasInsufficientInputDependency,
      ),
      'Definition unverified',
    );
  }

  // 4. Export bundle preserves internalReviewStatus and omits externalEvidenceStatus / externalEvidence
  const layout = buildOrthogonalLayout({
    nodes: proRes.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean),
    edges: proRes.activeEdgeIds.map((id) => proRes.edgeResults[id].edge),
  });
  const tab: WorkspaceTab = {
    id: 'tab-pro-audit',
    label: 'Propranolol Audit',
    drugIds: ['propranolol'],
    context: { ...EMPTY_CONTEXT, asthma: 'present', volume: 'normal', baroreflex: 'normal', diabetes: 'present' },
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const bundle = buildExportBundle(tab, proRes, layout);
  const expDirectBeta1 = bundle.results.edges.find((e) => e.id === 'drug-edge:propranolol:beta1_cardiac:0')!;
  const expGlucEdge = bundle.results.edges.find((e) => e.id === 'e-beta2v-glucose')!;
  const expGlucNode = bundle.results.physiology.find((n) => n.id === 'blood_glucose')!;
  assert.equal(expDirectBeta1.internalReviewStatus, 'verified');
  assert.equal('externalEvidenceStatus' in expDirectBeta1, false);
  assert.equal('externalEvidence' in expDirectBeta1, false);
  assert.equal(expGlucEdge.internalReviewStatus, 'unverified');
  assert.equal(expGlucNode.state, '−');
  assert.equal(expGlucNode.hasUnverifiedInputDependency, true);
});

test('Cardiovascular library: prazosin lowers vascular tone and blood pressure; GTN lowers preload; ivabradine lowers heart rate', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const prz = runQualitativeInference({ drugIds: ['prazosin'], context, calculationMode: 'primary' });
  assert.equal(prz.nodeResults.alpha1_vascular.state, '−');
  assert.equal(prz.nodeResults.vascular_tone.state, '−');
  assert.equal(prz.nodeResults.bp.state, '−');

  const clo = runQualitativeInference({ drugIds: ['clonidine'], context, calculationMode: 'primary' });
  assert.equal(clo.nodeResults.alpha2_cns.state, '+');
  assert.equal(clo.nodeResults.sympathetic_tone.state, '−');
  assert.equal(clo.nodeResults.hr.state, '−');
  assert.equal(clo.nodeResults.bp.state, '−');

  const gtn = runQualitativeInference({ drugIds: ['glyceryl_trinitrate'], context, calculationMode: 'primary' });
  assert.equal(gtn.nodeResults.nitric_oxide.state, '+');
  assert.equal(gtn.nodeResults.cgmp.state, '+');
  assert.equal(gtn.nodeResults.venous_tone.state, '−');
  assert.equal(gtn.nodeResults.preload.state, '−');
  assert.equal(gtn.nodeResults.myocardial_ischemia_risk.state, '−');

  const iva = runQualitativeInference({ drugIds: ['ivabradine'], context, calculationMode: 'primary' });
  assert.equal(iva.nodeResults.hcn_sa.state, '−');
  assert.equal(iva.nodeResults.hr.state, '−');
  assert.equal(iva.nodeResults.contractility?.state ?? '0', '0');
});

test('Cardiovascular library: digoxin raises contractility; amiodarone prolongs QT; alteplase raises bleeding risk', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const dig = runQualitativeInference({ drugIds: ['digoxin'], context, calculationMode: 'primary' });
  assert.equal(dig.nodeResults.nak_atpase_cardiac.state, '−');
  assert.equal(dig.nodeResults.contractility.state, '+');
  assert.equal(dig.nodeResults.hr.state, '−');
  assert.equal(dig.nodeResults.digoxin_toxicity_risk.state, '+');

  const ami = runQualitativeInference({ drugIds: ['amiodarone'], context, calculationMode: 'primary' });
  assert.equal(ami.nodeResults.ikr_cardiac.state, '−');
  assert.equal(ami.nodeResults.qt_interval.state, '+');
  assert.equal(ami.nodeResults.qt_prolongation_risk.state, '+');

  const alt = runQualitativeInference({ drugIds: ['alteplase'], context, calculationMode: 'primary' });
  assert.equal(alt.nodeResults.plasmin.state, '+');
  assert.equal(alt.nodeResults.fibrin_clot.state, '−');
  assert.equal(alt.nodeResults.reperfusion_benefit.state, '+');
  assert.equal(alt.nodeResults.bleeding_risk.state, '+');
});


test('Diuretic-renal library: bumetanide raises natriuresis and lowers volume; indapamide lowers serum potassium; amiloride raises serum potassium', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const bum = runQualitativeInference({ drugIds: ['bumetanide'], context, calculationMode: 'primary' });
  assert.equal(bum.nodeResults.nkcc2.state, '−');
  assert.equal(bum.nodeResults.natriuresis.state, '+');
  assert.equal(bum.nodeResults.ecfv.state, '−');
  assert.equal(bum.nodeResults.volume_depletion_risk.state, '+');

  const ind = runQualitativeInference({ drugIds: ['indapamide'], context, calculationMode: 'primary' });
  assert.equal(ind.nodeResults.ncc.state, '−');
  assert.equal(ind.nodeResults.natriuresis.state, '+');
  assert.equal(ind.nodeResults.serum_k.state, '−');
  assert.equal(ind.nodeResults.hypokalemia_risk.state, '+');

  const ami = runQualitativeInference({ drugIds: ['amiloride'], context, calculationMode: 'primary' });
  assert.equal(ami.nodeResults.enac.state, '−');
  assert.equal(ami.nodeResults.natriuresis.state, '+');
  assert.equal(ami.nodeResults.serum_k.state, '+');
  assert.equal(ami.nodeResults.hyperkalemia_risk.state, '+');
});

test('Diuretic-renal library: eplerenone raises serum potassium; mannitol raises urine output with undetermined volume', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const epl = runQualitativeInference({ drugIds: ['eplerenone'], context, calculationMode: 'primary' });
  assert.equal(epl.nodeResults.mr.state, '−');
  assert.equal(epl.nodeResults.serum_k.state, '+');
  assert.equal(epl.nodeResults.natriuresis.state, '+');

  const man = runQualitativeInference({ drugIds: ['mannitol'], context, calculationMode: 'primary' });
  assert.equal(man.nodeResults.plasma_osmolality.state, '+');
  assert.equal(man.nodeResults.tubular_osmotic_load.state, '+');
  assert.equal(man.nodeResults.urine_output.state, '+');
  assert.equal(man.nodeResults.ecfv.state, 'undetermined');
});


test('Lipid library: atorvastatin and ezetimibe lower LDL-C; gemfibrozil lowers triglyceride', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const ato = runQualitativeInference({ drugIds: ['atorvastatin'], context, calculationMode: 'primary' });
  assert.equal(ato.nodeResults.hmgcr.state, '−');
  assert.equal(ato.nodeResults.hepatic_cholesterol_synthesis.state, '−');
  assert.equal(ato.nodeResults.ldl_c.state, '−');
  assert.equal(ato.nodeResults.ldl_lowering_benefit.state, '+');
  assert.equal(ato.nodeResults.myopathy_risk.state, '+');

  const eze = runQualitativeInference({ drugIds: ['ezetimibe'], context, calculationMode: 'primary' });
  assert.equal(eze.nodeResults.npc1l1.state, '−');
  assert.equal(eze.nodeResults.intestinal_cholesterol_absorption.state, '−');
  assert.equal(eze.nodeResults.ldl_c.state, '−');

  const gem = runQualitativeInference({ drugIds: ['gemfibrozil'], context, calculationMode: 'primary' });
  assert.equal(gem.nodeResults.ppar_alpha.state, '+');
  assert.equal(gem.nodeResults.triglyceride.state, '−');
});

test('Lipid library: alirocumab raises LDL receptor activity; cholestyramine lowers LDL-C', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const ali = runQualitativeInference({ drugIds: ['alirocumab'], context, calculationMode: 'primary' });
  assert.equal(ali.nodeResults.pcsk9.state, '−');
  assert.equal(ali.nodeResults.ldl_receptor.state, '+');
  assert.equal(ali.nodeResults.ldl_c.state, '−');

  const cho = runQualitativeInference({ drugIds: ['cholestyramine'], context, calculationMode: 'primary' });
  assert.equal(cho.nodeResults.intestinal_bile_acid.state, '−');
  assert.equal(cho.nodeResults.ldl_c.state, '−');
  assert.equal(cho.nodeResults.ldl_lowering_benefit.state, '+');
});


test('Coagulation library: warfarin and apixaban lower fibrin clot and raise bleeding risk; heparin raises antithrombin activity', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const war = runQualitativeInference({ drugIds: ['warfarin'], context, calculationMode: 'primary' });
  assert.equal(war.nodeResults.vkor.state, '−');
  assert.equal(war.nodeResults.vitamin_k_factors.state, '−');
  assert.equal(war.nodeResults.fibrin_clot.state, '−');
  assert.equal(war.nodeResults.bleeding_risk.state, '+');
  assert.equal(war.nodeResults.thrombosis_risk.state, '−');

  const api = runQualitativeInference({ drugIds: ['apixaban'], context, calculationMode: 'primary' });
  assert.equal(api.nodeResults.factor_xa.state, '−');
  assert.equal(api.nodeResults.thrombin.state, '−');
  assert.equal(api.nodeResults.bleeding_risk.state, '+');

  const hep = runQualitativeInference({ drugIds: ['heparin'], context, calculationMode: 'primary' });
  assert.equal(hep.nodeResults.antithrombin.state, '+');
  assert.equal(hep.nodeResults.thrombin.state, '−');
  assert.equal(hep.nodeResults.fibrin_clot.state, '−');
});

test('Coagulation library: aspirin and clopidogrel lower platelet function; tranexamic acid lowers bleeding risk', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const asa = runQualitativeInference({ drugIds: ['aspirin'], context, calculationMode: 'primary' });
  assert.equal(asa.nodeResults.cox_platelet.state, '−');
  assert.equal(asa.nodeResults.platelet_function.state, '−');
  assert.equal(asa.nodeResults.bleeding_risk.state, '+');

  const clo = runQualitativeInference({ drugIds: ['clopidogrel'], context, calculationMode: 'primary' });
  assert.equal(clo.nodeResults.p2y12.state, '−');
  assert.equal(clo.nodeResults.platelet_function.state, '−');

  const txa = runQualitativeInference({ drugIds: ['tranexamic_acid'], context, calculationMode: 'primary' });
  assert.equal(txa.nodeResults.plasminogen_activator.state, '−');
  assert.equal(txa.nodeResults.plasmin.state, '−');
  assert.equal(txa.nodeResults.fibrin_clot.state, '+');
  assert.equal(txa.nodeResults.bleeding_risk.state, '−');
});


test('Respiratory library: ipratropium and theophylline lower airway tone; montelukast antagonises CysLT1', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const, asthma: 'present' as const };
  const ipr = runQualitativeInference({ drugIds: ['ipratropium'], context, calculationMode: 'primary' });
  assert.equal(ipr.nodeResults.m3_airway.state, '−');
  assert.equal(ipr.nodeResults.airway_tone.state, '−');
  assert.equal(ipr.nodeResults.bronchospasm_risk.state, '−');

  const theo = runQualitativeInference({ drugIds: ['theophylline'], context, calculationMode: 'primary' });
  assert.equal(theo.nodeResults.pde_airway.state, '−');
  assert.equal(theo.nodeResults.airway_tone.state, '−');

  const mon = runQualitativeInference({ drugIds: ['montelukast'], context, calculationMode: 'primary' });
  assert.equal(mon.nodeResults.cyslt1.state, '−');
  assert.equal(mon.nodeResults.airway_tone.state, '−');
});

test('Respiratory library: acetylcysteine lowers mucus viscosity; codeine lowers cough reflex; caffeine raises respiratory drive', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const nac = runQualitativeInference({ drugIds: ['acetylcysteine'], context, calculationMode: 'primary' });
  assert.equal(nac.nodeResults.airway_mucus_viscosity.state, '−');
  assert.equal(nac.nodeResults.mucus_clearance_benefit.state, '+');

  const cod = runQualitativeInference({ drugIds: ['codeine_phosphate'], context, calculationMode: 'primary' });
  assert.equal(cod.nodeResults.mu_opioid_cough.state, '+');
  assert.equal(cod.nodeResults.cough_reflex.state, '−');
  assert.equal(cod.nodeResults.cough_suppression_benefit.state, '+');

  const caf = runQualitativeInference({ drugIds: ['caffeine'], context, calculationMode: 'primary' });
  assert.equal(caf.nodeResults.respiratory_drive.state, '+');
  assert.equal(caf.nodeResults.apnoea_benefit.state, '+');

  const ber = runQualitativeInference({ drugIds: ['beractant'], context, calculationMode: 'primary' });
  assert.equal(ber.nodeResults.alveolar_surface_tension.state, '−');
  assert.equal(ber.nodeResults.neonatal_rds_benefit.state, '+');
});


test('Endocrine-diabetes library: insulin and gliclazide lower glucose; empagliflozin increases natriuresis; glucagon raises glucose', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const, diabetes: 'present' as const };
  const ins = runQualitativeInference({ drugIds: ['insulin_neutral_human'], context, calculationMode: 'primary' });
  assert.equal(ins.nodeResults.insulin_receptor.state, '+');
  assert.equal(ins.nodeResults.blood_glucose.state, '−');
  assert.equal(ins.nodeResults.serum_k.state, '−');
  assert.equal(ins.nodeResults.hypoglycemia_risk.state, '+');

  const glz = runQualitativeInference({ drugIds: ['gliclazide'], context, calculationMode: 'primary' });
  assert.equal(glz.nodeResults.katp_beta_cell.state, '−');
  assert.equal(glz.nodeResults.insulin_secretion.state, '+');
  assert.equal(glz.nodeResults.blood_glucose.state, '−');

  const empa = runQualitativeInference({ drugIds: ['empagliflozin'], context, calculationMode: 'primary' });
  assert.equal(empa.nodeResults.sglt2.state, '−');
  assert.equal(empa.nodeResults.blood_glucose.state, '−');
  assert.equal(empa.nodeResults.natriuresis.state, '+');

  const glu = runQualitativeInference({ drugIds: ['glucagon'], context, calculationMode: 'primary' });
  assert.equal(glu.nodeResults.glucagon_receptor.state, '+');
  assert.equal(glu.nodeResults.blood_glucose.state, '+');
  assert.equal(glu.nodeResults.hyperglycemia_risk.state, '+');
});

test('Endocrine-diabetes library: thyroxine raises heart rate; carbimazole lowers thyroid hormone; desmopressin lowers serum sodium', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const t4 = runQualitativeInference({ drugIds: ['thyroxine'], context, calculationMode: 'primary' });
  assert.equal(t4.nodeResults.circulating_thyroid_hormone.state, '+');
  assert.equal(t4.nodeResults.hr.state, '+');

  const carb = runQualitativeInference({ drugIds: ['carbimazole'], context, calculationMode: 'primary' });
  assert.equal(carb.nodeResults.thyroid_peroxidase.state, '−');
  assert.equal(carb.nodeResults.circulating_thyroid_hormone.state, '−');
  assert.equal(carb.nodeResults.hr.state, '−');

  const pred = runQualitativeInference({ drugIds: ['prednisolone'], context, calculationMode: 'primary' });
  assert.equal(pred.nodeResults.glucocorticoid_receptor.state, '+');
  assert.equal(pred.nodeResults.blood_glucose.state, '+');

  const flu = runQualitativeInference({ drugIds: ['fludrocortisone'], context, calculationMode: 'primary' });
  assert.equal(flu.nodeResults.mr.state, '+');
  assert.equal(flu.nodeResults.serum_k.state, '−');

  const dda = runQualitativeInference({ drugIds: ['desmopressin'], context, calculationMode: 'primary' });
  assert.equal(dda.nodeResults.v2_receptor.state, '+');
  assert.equal(dda.nodeResults.urine_output.state, '−');
  assert.equal(dda.nodeResults.serum_na.state, '−');
  assert.equal(dda.nodeResults.hyponatremia_risk.state, '+');

  const cab = runQualitativeInference({ drugIds: ['cabergoline'], context, calculationMode: 'primary' });
  assert.equal(cab.nodeResults.d2_pituitary.state, '+');
  assert.equal(cab.nodeResults.prolactin.state, '−');
  assert.equal(cab.nodeResults.prolactin_suppression_benefit.state, '+');
});


test('Fluid-electrolyte library: sodium chloride raises volume and serum sodium; potassium chloride raises serum potassium; polystyrene sulphonate lowers serum potassium', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const nacl = runQualitativeInference({ drugIds: ['sodium_chloride'], context, calculationMode: 'primary' });
  assert.equal(nacl.nodeResults.extracellular_sodium_load.state, '+');
  assert.equal(nacl.nodeResults.ecfv.state, '+');
  assert.equal(nacl.nodeResults.serum_na.state, '+');
  assert.equal(nacl.nodeResults.fluid_overload_risk.state, '+');

  const kcl = runQualitativeInference({ drugIds: ['potassium_chloride'], context, calculationMode: 'primary' });
  assert.equal(kcl.nodeResults.extracellular_potassium_load.state, '+');
  assert.equal(kcl.nodeResults.serum_k.state, '+');
  assert.equal(kcl.nodeResults.hyperkalemia_risk.state, '+');

  const sps = runQualitativeInference({ drugIds: ['polystyrene_sulphonate'], context, calculationMode: 'primary' });
  assert.equal(sps.nodeResults.intestinal_potassium_binding.state, '+');
  assert.equal(sps.nodeResults.serum_k.state, '−');
  assert.equal(sps.nodeResults.hypokalemia_risk.state, '+');
});

test('Fluid-electrolyte library: calcium gluconate raises serum calcium; cinacalcet lowers serum calcium; sevelamer lowers serum phosphate', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const ca = runQualitativeInference({ drugIds: ['calcium_gluconate'], context, calculationMode: 'primary' });
  assert.equal(ca.nodeResults.serum_calcium.state, '+');
  assert.equal(ca.nodeResults.hypercalcemia_risk.state, '+');

  const cina = runQualitativeInference({ drugIds: ['cinacalcet'], context, calculationMode: 'primary' });
  assert.equal(cina.nodeResults.calcium_sensing_receptor.state, '+');
  assert.equal(cina.nodeResults.pth.state, '−');
  assert.equal(cina.nodeResults.serum_calcium.state, '−');

  const sev = runQualitativeInference({ drugIds: ['sevelamer_carbonate'], context, calculationMode: 'primary' });
  assert.equal(sev.nodeResults.intestinal_phosphate_binding.state, '+');
  assert.equal(sev.nodeResults.serum_phosphate.state, '−');

  const mg = runQualitativeInference({ drugIds: ['magnesium_sulphate'], context, calculationMode: 'primary' });
  assert.equal(mg.nodeResults.serum_magnesium.state, '+');
  assert.equal(mg.nodeResults.vascular_tone.state, '−');
  assert.equal(mg.nodeResults.hypermagnesemia_risk.state, '+');
});


test('GI library: pantoprazole and famotidine lower gastric acidity; sucralfate raises mucosal defense', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const ppi = runQualitativeInference({ drugIds: ['pantoprazole'], context, calculationMode: 'primary' });
  assert.equal(ppi.nodeResults.hk_atpase.state, '−');
  assert.equal(ppi.nodeResults.gastric_acid_secretion.state, '−');
  assert.equal(ppi.nodeResults.luminal_gastric_acidity.state, '−');
  assert.equal(ppi.nodeResults.dyspepsia_relief_benefit.state, '+');
  assert.equal(ppi.nodeResults.gi_bleeding_risk.state, '−');

  const h2 = runQualitativeInference({ drugIds: ['famotidine'], context, calculationMode: 'primary' });
  assert.equal(h2.nodeResults.h2_parietal.state, '−');
  assert.equal(h2.nodeResults.gastric_acid_secretion.state, '−');
  assert.equal(h2.nodeResults.reflux_relief_benefit.state, '+');

  const suc = runQualitativeInference({ drugIds: ['sucralfate'], context, calculationMode: 'primary' });
  assert.equal(suc.nodeResults.sucralfate_barrier.state, '+');
  assert.equal(suc.nodeResults.gastric_mucosal_defense.state, '+');
  assert.equal(suc.nodeResults.ulcer_protection_benefit.state, '+');
  assert.equal(suc.nodeResults.gi_bleeding_risk.state, '−');
});

test('GI library: loperamide lowers gut motility; lactulose raises stool water; ondansetron lowers vomiting-centre activity', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const lop = runQualitativeInference({ drugIds: ['loperamide'], context, calculationMode: 'primary' });
  assert.equal(lop.nodeResults.mu_opioid_gut.state, '+');
  assert.equal(lop.nodeResults.gut_motility.state, '−');
  assert.equal(lop.nodeResults.diarrhoea_control_benefit.state, '+');
  assert.equal(lop.nodeResults.constipation_risk.state, '+');
  assert.equal(lop.nodeResults.cough_reflex?.state ?? '0', '0');

  const lac = runQualitativeInference({ drugIds: ['lactulose'], context, calculationMode: 'primary' });
  assert.equal(lac.nodeResults.osmotic_colonic_load.state, '+');
  assert.equal(lac.nodeResults.stool_water.state, '+');
  assert.equal(lac.nodeResults.bowel_frequency.state, '+');
  assert.equal(lac.nodeResults.laxation_benefit.state, '+');

  const ond = runQualitativeInference({ drugIds: ['ondansetron'], context, calculationMode: 'primary' });
  assert.equal(ond.nodeResults.ht3_emetic.state, '−');
  assert.equal(ond.nodeResults.vomiting_centre.state, '−');
  assert.equal(ond.nodeResults.antiemetic_benefit.state, '+');
  assert.equal(ond.nodeResults.qt_interval.state, '+');
  assert.equal(ond.nodeResults.qt_prolongation_risk.state, '+');
});

test('Psychiatric library: haloperidol lowers psychosis drive; olanzapine raises glucose and dry-mouth risk; lithium lowers mania drive', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const hal = runQualitativeInference({ drugIds: ['haloperidol'], context, calculationMode: 'primary' });
  assert.equal(hal.nodeResults.d2_mesolimbic.state, '−');
  assert.equal(hal.nodeResults.psychosis_symptom_drive.state, '−');
  assert.equal(hal.nodeResults.antipsychotic_benefit.state, '+');
  assert.equal(hal.nodeResults.extrapyramidal_risk.state, '+');
  assert.equal(hal.nodeResults.prolactin.state, '+');
  assert.equal(hal.nodeResults.hyperprolactinemia_risk.state, '+');
  assert.equal(hal.nodeResults.qt_interval.state, '+');

  const ola = runQualitativeInference({ drugIds: ['olanzapine'], context, calculationMode: 'primary' });
  assert.equal(ola.nodeResults.ht2a_cns.state, '−');
  assert.equal(ola.nodeResults.antipsychotic_benefit.state, '+');
  assert.equal(ola.nodeResults.blood_glucose.state, '+');
  assert.equal(ola.nodeResults.hyperglycemia_risk.state, '+');
  assert.equal(ola.nodeResults.dry_mouth_risk.state, '+');
  assert.equal(ola.nodeResults.sedation_risk.state, '+');
  assert.equal(ola.nodeResults.bp.state, '−');

  const li = runQualitativeInference({ drugIds: ['lithium_carbonate'], context, calculationMode: 'primary' });
  assert.equal(li.nodeResults.lithium_cellular_signalling.state, '+');
  assert.equal(li.nodeResults.mania_symptom_drive.state, '−');
  assert.equal(li.nodeResults.mood_stabilisation_benefit.state, '+');
});

test('Psychiatric library: sertraline and moclobemide raise antidepressant benefit; diazepam lowers anxiety drive; methylphenidate raises attention', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const ser = runQualitativeInference({ drugIds: ['sertraline'], context, calculationMode: 'primary' });
  assert.equal(ser.nodeResults.sert.state, '−');
  assert.equal(ser.nodeResults.synaptic_serotonin.state, '+');
  assert.equal(ser.nodeResults.depressive_symptom_drive.state, '−');
  assert.equal(ser.nodeResults.antidepressant_benefit.state, '+');
  assert.equal(ser.nodeResults.serum_na.state, 'undetermined');

  const moc = runQualitativeInference({ drugIds: ['moclobemide'], context, calculationMode: 'primary' });
  assert.equal(moc.nodeResults.maoa.state, '−');
  assert.equal(moc.nodeResults.synaptic_serotonin.state, '+');
  assert.equal(moc.nodeResults.antidepressant_benefit.state, '+');

  const ami = runQualitativeInference({ drugIds: ['amitriptyline'], context, calculationMode: 'primary' });
  assert.equal(ami.nodeResults.net_cns.state, '−');
  assert.equal(ami.nodeResults.dry_mouth_risk.state, '+');
  assert.equal(ami.nodeResults.constipation_risk.state, '+');

  const dzp = runQualitativeInference({ drugIds: ['diazepam'], context, calculationMode: 'primary' });
  assert.equal(dzp.nodeResults.gaba_a.state, '+');
  assert.equal(dzp.nodeResults.anxiety_drive.state, '−');
  assert.equal(dzp.nodeResults.anxiolytic_benefit.state, '+');
  assert.equal(dzp.nodeResults.sleep_propensity.state, '+');
  assert.equal(dzp.nodeResults.hypnotic_benefit.state, '+');
  assert.equal(dzp.nodeResults.sedation_risk.state, '+');

  const mph = runQualitativeInference({ drugIds: ['methylphenidate'], context, calculationMode: 'primary' });
  assert.equal(mph.nodeResults.dat.state, '−');
  assert.equal(mph.nodeResults.attention_control.state, '+');
  assert.equal(mph.nodeResults.adhd_control_benefit.state, '+');
  assert.equal(mph.nodeResults.hr.state, '+');
  assert.equal(mph.nodeResults.tachycardia_risk.state, '+');
});

test('Psychiatric library: naltrexone lowers reward drive; nicotine lowers withdrawal drive; donepezil and memantine raise cognitive benefit', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const ntx = runQualitativeInference({ drugIds: ['naltrexone'], context, calculationMode: 'primary' });
  assert.equal(ntx.nodeResults.mu_opioid_cns.state, '−');
  assert.equal(ntx.nodeResults.reward_drive.state, '−');
  assert.equal(ntx.nodeResults.substance_use_reduction_benefit.state, '+');

  const nic = runQualitativeInference({ drugIds: ['nicotine'], context, calculationMode: 'primary' });
  assert.equal(nic.nodeResults.nachr_alpha4beta2.state, '+');
  assert.equal(nic.nodeResults.nicotine_withdrawal_drive.state, '−');
  assert.equal(nic.nodeResults.nicotine_withdrawal_relief_benefit.state, '+');

  const vcz = runQualitativeInference({ drugIds: ['varenicline'], context, calculationMode: 'primary' });
  assert.equal(vcz.nodeResults.nachr_alpha4beta2.state, 'undetermined');
  assert.equal(vcz.nodeResults.nicotine_withdrawal_drive.state, 'undetermined');

  const don = runQualitativeInference({ drugIds: ['donepezil'], context, calculationMode: 'primary' });
  assert.equal(don.nodeResults.ache_cns.state, '−');
  assert.equal(don.nodeResults.central_cholinergic_transmission.state, '+');
  assert.equal(don.nodeResults.cognitive_function.state, '+');
  assert.equal(don.nodeResults.cognitive_benefit.state, '+');
  assert.equal(don.nodeResults.hr.state, '−');
  assert.equal(don.nodeResults.bradycardia_risk.state, '+');
  assert.equal(don.nodeResults.diarrhoea_risk.state, '+');

  const mem = runQualitativeInference({ drugIds: ['memantine'], context, calculationMode: 'primary' });
  assert.equal(mem.nodeResults.nmda_cns.state, '−');
  assert.equal(mem.nodeResults.cognitive_function.state, '+');
  assert.equal(mem.nodeResults.cognitive_benefit.state, '+');
});

test('Neurology library: phenytoin and levetiracetam lower seizure drive; valproate raises seizure-control benefit', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const pht = runQualitativeInference({ drugIds: ['phenytoin'], context, calculationMode: 'primary' });
  assert.equal(pht.nodeResults.nav_cns.state, '−');
  assert.equal(pht.nodeResults.seizure_drive.state, '−');
  assert.equal(pht.nodeResults.seizure_control_benefit.state, '+');
  assert.equal(pht.activeNodeIds.includes('nav15_cardiac'), false);

  const lev = runQualitativeInference({ drugIds: ['levetiracetam'], context, calculationMode: 'primary' });
  assert.equal(lev.nodeResults.sv2a.state, '−');
  assert.equal(lev.nodeResults.seizure_drive.state, '−');
  assert.equal(lev.nodeResults.seizure_control_benefit.state, '+');

  const vpa = runQualitativeInference({ drugIds: ['valproate_sodium'], context, calculationMode: 'primary' });
  assert.equal(vpa.nodeResults.valproate_cellular_action.state, '+');
  assert.equal(vpa.nodeResults.seizure_drive.state, '−');
  assert.equal(vpa.nodeResults.seizure_control_benefit.state, '+');
});

test('Neurology library: madopar and selegiline raise striatal dopamine; ropinirole lowers parkinsonian drive', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const mad = runQualitativeInference({ drugIds: ['madopar'], context, calculationMode: 'primary' });
  assert.equal(mad.nodeResults.levodopa_cns_delivery.state, '+');
  assert.equal(mad.nodeResults.striatal_dopamine_transmission.state, '+');
  assert.equal(mad.nodeResults.d2_nigrostriatal.state, '+');
  assert.equal(mad.nodeResults.parkinsonian_motor_drive.state, '−');
  assert.equal(mad.nodeResults.parkinsonism_control_benefit.state, '+');
  assert.equal(mad.activeNodeIds.includes('synaptic_dopamine'), false);

  const sel = runQualitativeInference({ drugIds: ['selegiline'], context, calculationMode: 'primary' });
  assert.equal(sel.nodeResults.maob.state, '−');
  assert.equal(sel.nodeResults.striatal_dopamine_transmission.state, '+');
  assert.equal(sel.nodeResults.parkinsonism_control_benefit.state, '+');
  assert.equal(sel.activeNodeIds.includes('maoa'), false);

  const rop = runQualitativeInference({ drugIds: ['ropinirole'], context, calculationMode: 'primary' });
  assert.equal(rop.nodeResults.d2_nigrostriatal.state, '+');
  assert.equal(rop.nodeResults.parkinsonian_motor_drive.state, '−');
  assert.equal(rop.nodeResults.parkinsonism_control_benefit.state, '+');
  assert.equal(rop.nodeResults.prolactin.state, '−');
  assert.equal(rop.nodeResults.extrapyramidal_risk.state, '−');
});

test('Neurology library: pyridostigmine raises muscle strength; baclofen lowers spasticity; pyritinol cognition stays undetermined', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const pyd = runQualitativeInference({ drugIds: ['pyridostigmine'], context, calculationMode: 'primary' });
  assert.equal(pyd.nodeResults.ache_nmj.state, '−');
  assert.equal(pyd.nodeResults.nmj_cholinergic_transmission.state, '+');
  assert.equal(pyd.nodeResults.muscle_strength.state, '+');
  assert.equal(pyd.nodeResults.myasthenia_control_benefit.state, '+');
  assert.equal(pyd.nodeResults.hr.state, '−');
  assert.equal(pyd.nodeResults.bradycardia_risk.state, '+');
  assert.equal(pyd.nodeResults.diarrhoea_risk.state, '+');
  assert.equal(pyd.activeNodeIds.includes('ache_cns'), false);
  assert.equal(pyd.activeNodeIds.includes('cognitive_function'), false);

  const bac = runQualitativeInference({ drugIds: ['baclofen'], context, calculationMode: 'primary' });
  assert.equal(bac.nodeResults.gaba_b.state, '+');
  assert.equal(bac.nodeResults.spasticity_drive.state, '−');
  assert.equal(bac.nodeResults.spasticity_control_benefit.state, '+');
  assert.equal(bac.nodeResults.alertness.state, '−');
  assert.equal(bac.nodeResults.sedation_risk.state, '+');

  const pyr = runQualitativeInference({ drugIds: ['pyritinol'], context, calculationMode: 'primary' });
  assert.equal(pyr.nodeResults.pyritinol_cns_activity.state, '+');
  assert.equal(pyr.nodeResults.cognitive_function.state, 'undetermined');
  assert.equal(pyr.nodeResults.cognitive_benefit.state, 'undetermined');
});

test('Pain-anaesthesia library: morphine lowers nociceptive drive; paracetamol raises analgesia without COX nodes; sumatriptan lowers migraine drive', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const mor = runQualitativeInference({ drugIds: ['morphine'], context, calculationMode: 'primary' });
  assert.equal(mor.nodeResults.mu_opioid_analgesia.state, '+');
  assert.equal(mor.nodeResults.nociceptive_drive.state, '−');
  assert.equal(mor.nodeResults.analgesia_benefit.state, '+');
  assert.equal(mor.nodeResults.respiratory_drive.state, '−');
  assert.equal(mor.nodeResults.respiratory_depression_risk.state, '+');
  assert.equal(mor.nodeResults.mu_opioid_gut.state, '+');
  assert.equal(mor.nodeResults.gut_motility.state, '−');
  assert.equal(mor.nodeResults.constipation_risk.state, '+');
  assert.equal(mor.activeNodeIds.includes('mu_opioid_cough'), false);
  assert.equal(mor.activeNodeIds.includes('mu_opioid_cns'), false);

  const pcm = runQualitativeInference({ drugIds: ['paracetamol'], context, calculationMode: 'primary' });
  assert.equal(pcm.nodeResults.paracetamol_cns_action.state, '+');
  assert.equal(pcm.nodeResults.nociceptive_drive.state, '−');
  assert.equal(pcm.nodeResults.analgesia_benefit.state, '+');
  assert.equal(pcm.activeNodeIds.includes('cox_kidney'), false);
  assert.equal(pcm.activeNodeIds.includes('cox_gi'), false);
  assert.equal(pcm.activeNodeIds.includes('respiratory_drive'), false);

  const sum = runQualitativeInference({ drugIds: ['sumatriptan'], context, calculationMode: 'primary' });
  assert.equal(sum.nodeResults.ht1bd_cranial.state, '+');
  assert.equal(sum.nodeResults.migraine_drive.state, '−');
  assert.equal(sum.nodeResults.migraine_relief_benefit.state, '+');
  assert.equal(sum.nodeResults.coronary_flow.state, '−');
  assert.equal(sum.nodeResults.myocardial_ischemia_risk.state, '+');
  assert.equal(sum.activeNodeIds.includes('ht2a_cns'), false);
});

test('Pain-anaesthesia library: propofol and sevoflurane raise anaesthetic depth; rocuronium lowers muscle strength', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const pro = runQualitativeInference({ drugIds: ['propofol'], context, calculationMode: 'primary' });
  assert.equal(pro.nodeResults.gaba_anaesthesia.state, '+');
  assert.equal(pro.nodeResults.anaesthetic_depth.state, '+');
  assert.equal(pro.nodeResults.general_anaesthesia_benefit.state, '+');
  assert.equal(pro.nodeResults.alertness.state, '−');
  assert.equal(pro.nodeResults.sedation_risk.state, '+');
  assert.equal(pro.nodeResults.respiratory_drive.state, '−');
  assert.equal(pro.nodeResults.respiratory_depression_risk.state, '+');
  assert.equal(pro.nodeResults.vascular_tone.state, '−');
  assert.equal(pro.nodeResults.bp.state, '−');
  assert.equal(pro.activeNodeIds.includes('gaba_a'), false);

  const sev = runQualitativeInference({ drugIds: ['sevoflurane'], context, calculationMode: 'primary' });
  assert.equal(sev.nodeResults.volatile_anaesthetic_action.state, '+');
  assert.equal(sev.nodeResults.anaesthetic_depth.state, '+');
  assert.equal(sev.nodeResults.general_anaesthesia_benefit.state, '+');
  assert.equal(sev.nodeResults.respiratory_depression_risk.state, '+');
  assert.equal(sev.activeNodeIds.includes('gaba_a'), false);
  assert.equal(sev.activeNodeIds.includes('gaba_anaesthesia'), false);

  const roc = runQualitativeInference({ drugIds: ['rocuronium_bromide'], context, calculationMode: 'primary' });
  assert.equal(roc.nodeResults.nachr_nmj.state, '−');
  assert.equal(roc.nodeResults.muscle_strength.state, '−');
  assert.equal(roc.nodeResults.neuromuscular_block_benefit.state, '+');
  assert.equal(roc.nodeResults.myasthenia_control_benefit.state, '−');
  assert.equal(roc.activeNodeIds.includes('nachr_alpha4beta2'), false);
  assert.equal(roc.activeNodeIds.includes('nmj_cholinergic_transmission'), false);
  assert.equal(roc.activeNodeIds.includes('gut_motility'), false);
});

test('Pain-anaesthesia library: lignocaine and amethocaine lower nerve conduction; inhaled nitric oxide lowers pulmonary vascular resistance', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const lig = runQualitativeInference({ drugIds: ['lignocaine'], context, calculationMode: 'primary' });
  assert.equal(lig.nodeResults.nav_peripheral.state, '−');
  assert.equal(lig.nodeResults.peripheral_nerve_conduction.state, '−');
  assert.equal(lig.nodeResults.local_anaesthesia_benefit.state, '+');
  assert.equal(lig.nodeResults.nociceptive_drive.state, '−');
  assert.equal(lig.nodeResults.analgesia_benefit.state, '+');
  assert.equal(lig.activeNodeIds.includes('nav_cns'), false);
  assert.equal(lig.activeNodeIds.includes('nav15_cardiac'), false);

  const ame = runQualitativeInference({ drugIds: ['amethocaine_eye'], context, calculationMode: 'primary' });
  assert.equal(ame.nodeResults.nav_peripheral.state, '−');
  assert.equal(ame.nodeResults.local_anaesthesia_benefit.state, '+');
  assert.equal(ame.activeNodeIds.includes('nav_cns'), false);

  const ino = runQualitativeInference({ drugIds: ['nitric_oxide_mixture_medical'], context, calculationMode: 'primary' });
  assert.equal(ino.nodeResults.inhaled_nitric_oxide_activity.state, '+');
  assert.equal(ino.nodeResults.pulmonary_vascular_resistance.state, '−');
  assert.equal(ino.nodeResults.pulmonary_hypertension_relief_benefit.state, '+');
  assert.equal(ino.activeNodeIds.includes('nitric_oxide'), false);
  assert.equal(ino.activeNodeIds.includes('cgmp'), false);
});

test('Uro-obgyn library: oxybutynin lowers detrusor tone; tamsulosin lowers outlet resistance without blood pressure; tadalafil lowers cavernosal tone', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const oxy = runQualitativeInference({ drugIds: ['oxybutynin'], context, calculationMode: 'primary' });
  assert.equal(oxy.nodeResults.m3_bladder.state, '−');
  assert.equal(oxy.nodeResults.detrusor_tone.state, '−');
  assert.equal(oxy.nodeResults.overactive_bladder_drive.state, '−');
  assert.equal(oxy.nodeResults.overactive_bladder_control_benefit.state, '+');
  assert.equal(oxy.nodeResults.urinary_retention_risk.state, '+');
  assert.equal(oxy.nodeResults.m3_salivary.state, '−');
  assert.equal(oxy.nodeResults.dry_mouth_risk.state, '+');
  assert.equal(oxy.nodeResults.m3_gi.state, '−');
  assert.equal(oxy.nodeResults.gut_motility.state, '−');
  assert.equal(oxy.nodeResults.constipation_risk.state, '+');
  assert.equal(oxy.activeNodeIds.includes('m3_airway'), false);

  const tam = runQualitativeInference({ drugIds: ['tamsulosin'], context, calculationMode: 'primary' });
  assert.equal(tam.nodeResults.alpha1_prostate.state, '−');
  assert.equal(tam.nodeResults.prostate_smooth_muscle_tone.state, '−');
  assert.equal(tam.nodeResults.bladder_outlet_resistance.state, '−');
  assert.equal(tam.nodeResults.bph_voiding_benefit.state, '+');
  assert.equal(tam.activeNodeIds.includes('alpha1_vascular'), false);
  assert.equal(tam.activeNodeIds.includes('bp'), false);

  const tad = runQualitativeInference({ drugIds: ['tadalafil'], context, calculationMode: 'primary' });
  assert.equal(tad.nodeResults.pde5_vascular.state, '−');
  assert.equal(tad.nodeResults.cgmp.state, '+');
  assert.equal(tad.nodeResults.cavernosal_smooth_muscle_tone.state, '−');
  assert.equal(tad.nodeResults.erectile_function_benefit.state, '+');
  assert.equal(tad.nodeResults.pulmonary_vascular_resistance.state, '−');
  assert.equal(tad.nodeResults.bp.state, '−');
  assert.equal(tad.nodeResults.headache_risk.state, '+');
});

test('Uro-obgyn library: oxytocin and dinoprostone raise uterine contraction; atosiban raises tocolysis benefit', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const oxt = runQualitativeInference({ drugIds: ['oxytocin'], context, calculationMode: 'primary' });
  assert.equal(oxt.nodeResults.oxytocin_receptor.state, '+');
  assert.equal(oxt.nodeResults.uterine_contraction.state, '+');
  assert.equal(oxt.nodeResults.labour_induction_benefit.state, '+');
  assert.equal(oxt.nodeResults.postpartum_haemorrhage_control_benefit.state, '+');
  assert.equal(oxt.nodeResults.uterine_hyperstimulation_risk.state, '+');
  assert.equal(oxt.nodeResults.tocolysis_benefit.state, '−');
  assert.equal(oxt.activeNodeIds.includes('bp'), false);

  const din = runQualitativeInference({ drugIds: ['dinoprostone'], context, calculationMode: 'primary' });
  assert.equal(din.nodeResults.ep_uterine.state, '+');
  assert.equal(din.nodeResults.uterine_contraction.state, '+');
  assert.equal(din.nodeResults.cervical_ripening.state, '+');
  assert.equal(din.nodeResults.cervical_ripening_benefit.state, '+');
  assert.equal(din.nodeResults.labour_induction_benefit.state, '+');
  assert.equal(din.activeNodeIds.includes('pge2'), false);
  assert.equal(din.activeNodeIds.includes('cox_kidney'), false);

  const ato = runQualitativeInference({ drugIds: ['atosiban'], context, calculationMode: 'primary' });
  assert.equal(ato.nodeResults.oxytocin_receptor.state, '−');
  assert.equal(ato.nodeResults.uterine_contraction.state, '−');
  assert.equal(ato.nodeResults.tocolysis_benefit.state, '+');
  assert.equal(ato.nodeResults.labour_induction_benefit.state, '−');
  assert.equal(ato.activeNodeIds.includes('beta2_airway'), false);
});

test('Uro-obgyn library: ethinyloestradiol raises thrombosis risk; progestogens lower ovulation; finasteride lowers prostate volume; vaginal agents stay local', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const ee = runQualitativeInference({ drugIds: ['ethinyloestradiol'], context, calculationMode: 'primary' });
  assert.equal(ee.nodeResults.estrogen_receptor.state, '+');
  assert.equal(ee.nodeResults.oestrogen_activity.state, '+');
  assert.equal(ee.nodeResults.thrombosis_risk.state, '+');
  assert.equal(ee.nodeResults.oestrogen_replacement_benefit.state, '+');
  assert.equal(ee.nodeResults.ovulation_drive.state, '−');
  assert.equal(ee.nodeResults.contraception_benefit.state, '+');

  const net = runQualitativeInference({ drugIds: ['norethisterone'], context, calculationMode: 'primary' });
  assert.equal(net.nodeResults.progesterone_receptor.state, '+');
  assert.equal(net.nodeResults.progesterone_activity.state, '+');
  assert.equal(net.nodeResults.ovulation_drive.state, '−');
  assert.equal(net.nodeResults.contraception_benefit.state, '+');
  assert.equal(net.activeNodeIds.includes('estrogen_receptor'), false);

  const fin = runQualitativeInference({ drugIds: ['finasteride'], context, calculationMode: 'primary' });
  assert.equal(fin.nodeResults.srd5a.state, '−');
  assert.equal(fin.nodeResults.dihydrotestosterone.state, '−');
  assert.equal(fin.nodeResults.prostate_volume.state, '−');
  assert.equal(fin.nodeResults.bladder_outlet_resistance.state, '−');
  assert.equal(fin.nodeResults.bph_voiding_benefit.state, '+');

  const mgn = runQualitativeInference({ drugIds: ['microgynon_30_ed'], context, calculationMode: 'primary' });
  assert.equal(mgn.nodeResults.estrogen_receptor.state, '+');
  assert.equal(mgn.nodeResults.progesterone_receptor.state, '+');
  assert.equal(mgn.nodeResults.ovulation_drive.state, '−');
  assert.equal(mgn.nodeResults.contraception_benefit.state, '+');
  assert.equal(mgn.nodeResults.thrombosis_risk.state, '+');

  const lng = runQualitativeInference({ drugIds: ['levonorgestrel'], context, calculationMode: 'primary' });
  assert.equal(lng.nodeResults.progesterone_receptor.state, '+');
  assert.equal(lng.nodeResults.contraception_benefit.state, '+');

  const mpa = runQualitativeInference({ drugIds: ['medroxyprogesterone_acetate'], context, calculationMode: 'primary' });
  assert.equal(mpa.nodeResults.progesterone_receptor.state, '+');
  assert.equal(mpa.nodeResults.ovulation_drive.state, '−');

  const clt = runQualitativeInference({ drugIds: ['clotrimazole_vaginal'], context, calculationMode: 'primary' });
  assert.equal(clt.nodeResults.fungal_cyp51.state, '−');
  assert.equal(clt.nodeResults.fungal_membrane_integrity.state, '−');
  assert.equal(clt.nodeResults.vaginal_candidiasis_control_benefit.state, '+');

  const ocv = runQualitativeInference({ drugIds: ['oestrogens_conjugated_vaginal'], context, calculationMode: 'primary' });
  assert.equal(ocv.nodeResults.vaginal_oestrogen_activity.state, '+');
  assert.equal(ocv.nodeResults.vaginal_epithelial_trophism.state, '+');
  assert.equal(ocv.nodeResults.vaginal_atrophy_relief_benefit.state, '+');
  assert.equal(ocv.activeNodeIds.includes('estrogen_receptor'), false);
  assert.equal(ocv.activeNodeIds.includes('thrombosis_risk'), false);
});

test('Bone-rheum library: alendronate and denosumab lower bone resorption; teriparatide raises bone formation without serum calcium', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const aln = runQualitativeInference({ drugIds: ['alendronate'], context, calculationMode: 'primary' });
  assert.equal(aln.nodeResults.fpps_osteoclast.state, '−');
  assert.equal(aln.nodeResults.osteoclast_activity.state, '−');
  assert.equal(aln.nodeResults.bone_resorption.state, '−');
  assert.equal(aln.nodeResults.serum_calcium.state, '−');
  assert.equal(aln.nodeResults.hypocalcemia_risk.state, '+');
  assert.equal(aln.nodeResults.fracture_risk.state, '−');
  assert.equal(aln.nodeResults.fracture_prevention_benefit.state, '+');
  assert.equal(aln.activeNodeIds.includes('pth'), false);
  assert.equal(aln.activeNodeIds.includes('bp'), false);

  const dnm = runQualitativeInference({ drugIds: ['denosumab_prolia'], context, calculationMode: 'primary' });
  assert.equal(dnm.nodeResults.rankl.state, '−');
  assert.equal(dnm.nodeResults.osteoclast_activity.state, '−');
  assert.equal(dnm.nodeResults.bone_resorption.state, '−');
  assert.equal(dnm.nodeResults.hypocalcemia_risk.state, '+');
  assert.equal(dnm.nodeResults.fracture_prevention_benefit.state, '+');
  assert.equal(dnm.activeNodeIds.includes('fpps_osteoclast'), false);

  const tptd = runQualitativeInference({ drugIds: ['teriparatide'], context, calculationMode: 'primary' });
  assert.equal(tptd.nodeResults.pth1_receptor.state, '+');
  assert.equal(tptd.nodeResults.bone_formation.state, '+');
  assert.equal(tptd.nodeResults.fracture_risk.state, '−');
  assert.equal(tptd.nodeResults.fracture_prevention_benefit.state, '+');
  assert.equal(tptd.activeNodeIds.includes('pth'), false);
  assert.equal(tptd.activeNodeIds.includes('serum_calcium'), false);
  assert.equal(tptd.activeNodeIds.includes('bone_resorption'), false);

  const ibu = runQualitativeInference({ drugIds: ['ibuprofen'], context, calculationMode: 'primary' });
  assert.equal(ibu.activeNodeIds.includes('cox_joint'), false);
  assert.equal(ibu.activeNodeIds.includes('joint_inflammation'), false);
});

test('Bone-rheum library: naproxen lowers joint inflammation without blood pressure; allopurinol lowers urate; methotrexate raises myelosuppression risk', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const npx = runQualitativeInference({ drugIds: ['naproxen'], context, calculationMode: 'primary' });
  assert.equal(npx.nodeResults.cox_joint.state, '−');
  assert.equal(npx.nodeResults.musculoskeletal_prostanoids.state, '−');
  assert.equal(npx.nodeResults.joint_inflammation.state, '−');
  assert.equal(npx.nodeResults.rheumatic_control_benefit.state, '+');
  assert.equal(npx.nodeResults.gout_inflammation.state, '−');
  assert.equal(npx.nodeResults.gout_control_benefit.state, '+');
  assert.equal(npx.nodeResults.cox_kidney.state, '−');
  assert.equal(npx.nodeResults.pge2.state, '−');
  assert.equal(npx.nodeResults.aki_risk.state, '+');
  assert.equal(npx.nodeResults.gi_bleeding_risk.state, '+');
  assert.equal(npx.activeNodeIds.includes('bp'), false);
  assert.equal(npx.activeNodeIds.includes('serum_urate'), false);

  const allo = runQualitativeInference({ drugIds: ['allopurinol'], context, calculationMode: 'primary' });
  assert.equal(allo.nodeResults.xanthine_oxidase.state, '−');
  assert.equal(allo.nodeResults.serum_urate.state, '−');
  assert.equal(allo.nodeResults.gout_inflammation.state, '−');
  assert.equal(allo.nodeResults.gout_control_benefit.state, '+');
  assert.equal(allo.activeNodeIds.includes('joint_inflammation'), false);
  assert.equal(allo.activeNodeIds.includes('cox_joint'), false);

  const mtx = runQualitativeInference({ drugIds: ['methotrexate'], context, calculationMode: 'primary' });
  assert.equal(mtx.nodeResults.dihydrofolate_reductase.state, '−');
  assert.equal(mtx.nodeResults.joint_inflammation.state, '−');
  assert.equal(mtx.nodeResults.rheumatic_control_benefit.state, '+');
  assert.equal(mtx.nodeResults.marrow_function.state, '−');
  assert.equal(mtx.nodeResults.myelosuppression_risk.state, '+');
  assert.equal(mtx.activeNodeIds.includes('gout_inflammation'), false);

  const pred = runQualitativeInference({ drugIds: ['prednisolone'], context, calculationMode: 'primary' });
  assert.equal(pred.nodeResults.glucocorticoid_receptor.state, '+');
  assert.equal(pred.nodeResults.joint_inflammation.state, '−');
  assert.equal(pred.nodeResults.rheumatic_control_benefit.state, '+');
  assert.equal(pred.nodeResults.blood_glucose.state, '+');
});

test('Bone-rheum library: topical diclofenac and methyl salicylate stay local; ibuprofen does not gain soft-tissue actions', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const dcf = runQualitativeInference({ drugIds: ['diclofenac_topical'], context, calculationMode: 'primary' });
  assert.equal(dcf.nodeResults.cox_soft_tissue.state, '−');
  assert.equal(dcf.nodeResults.soft_tissue_prostanoids.state, '−');
  assert.equal(dcf.nodeResults.soft_tissue_inflammation.state, '−');
  assert.equal(dcf.nodeResults.soft_tissue_relief_benefit.state, '+');
  assert.equal(dcf.activeNodeIds.includes('cox_kidney'), false);
  assert.equal(dcf.activeNodeIds.includes('cox_gi'), false);
  assert.equal(dcf.activeNodeIds.includes('cox_joint'), false);
  assert.equal(dcf.activeNodeIds.includes('aki_risk'), false);
  assert.equal(dcf.activeNodeIds.includes('bp'), false);

  const msc = runQualitativeInference({ drugIds: ['methyl_salicylate_compound_topical'], context, calculationMode: 'primary' });
  assert.equal(msc.nodeResults.cox_soft_tissue.state, '−');
  assert.equal(msc.nodeResults.soft_tissue_relief_benefit.state, '+');
  assert.equal(msc.activeNodeIds.includes('cox_kidney'), false);

  const ibu = runQualitativeInference({ drugIds: ['ibuprofen'], context, calculationMode: 'primary' });
  assert.equal(ibu.activeNodeIds.includes('cox_soft_tissue'), false);
  assert.equal(ibu.activeNodeIds.includes('soft_tissue_inflammation'), false);
  assert.equal(ibu.nodeResults.cox_kidney.state, '−');
});

test('Allergy-immune library: chlorpheniramine lowers allergy drive and raises sedation; loratadine stays peripheral', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const cpm = runQualitativeInference({ drugIds: ['chlorpheniramine'], context, calculationMode: 'primary' });
  assert.equal(cpm.nodeResults.h1_peripheral.state, '−');
  assert.equal(cpm.nodeResults.allergic_symptom_drive.state, '−');
  assert.equal(cpm.nodeResults.allergy_control_benefit.state, '+');
  assert.equal(cpm.nodeResults.h1_cns.state, '−');
  assert.equal(cpm.nodeResults.alertness.state, '−');
  assert.equal(cpm.nodeResults.sedation_risk.state, '+');
  assert.equal(cpm.activeNodeIds.includes('bp'), false);

  const lor = runQualitativeInference({ drugIds: ['loratadine'], context, calculationMode: 'primary' });
  assert.equal(lor.nodeResults.h1_peripheral.state, '−');
  assert.equal(lor.nodeResults.allergy_control_benefit.state, '+');
  assert.equal(lor.activeNodeIds.includes('h1_cns'), false);
  assert.equal(lor.activeNodeIds.includes('sedation_risk'), false);
  assert.equal(lor.activeNodeIds.includes('bp'), false);

  const adr = runQualitativeInference({ drugIds: ['adrenaline'], context, calculationMode: 'primary' });
  assert.equal(adr.activeNodeIds.includes('h1_peripheral'), false);
  assert.equal(adr.activeNodeIds.includes('allergic_symptom_drive'), false);
  assert.equal(adr.nodeResults.alpha1_vascular.state, '+');
  assert.equal(adr.nodeResults.beta2_airway.state, '+');
});

test('Allergy-immune library: cyclosporin A lowers adaptive immunity without blood pressure; azathioprine and mycophenolate raise myelosuppression risk', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const csa = runQualitativeInference({ drugIds: ['cyclosporin_a'], context, calculationMode: 'primary' });
  assert.equal(csa.nodeResults.calcineurin.state, '−');
  assert.equal(csa.nodeResults.interleukin_2.state, '−');
  assert.equal(csa.nodeResults.adaptive_immune_activity.state, '−');
  assert.equal(csa.nodeResults.immune_control_benefit.state, '+');
  assert.equal(csa.nodeResults.infection_risk.state, '+');
  assert.equal(csa.activeNodeIds.includes('marrow_function'), false);
  assert.equal(csa.activeNodeIds.includes('bp'), false);
  assert.equal(csa.activeNodeIds.includes('gfr'), false);

  const aza = runQualitativeInference({ drugIds: ['azathioprine'], context, calculationMode: 'primary' });
  assert.equal(aza.nodeResults.lymphocyte_purine_synthesis.state, '−');
  assert.equal(aza.nodeResults.adaptive_immune_activity.state, '−');
  assert.equal(aza.nodeResults.infection_risk.state, '+');
  assert.equal(aza.nodeResults.marrow_function.state, '−');
  assert.equal(aza.nodeResults.myelosuppression_risk.state, '+');
  assert.equal(aza.activeNodeIds.includes('dihydrofolate_reductase'), false);

  const mmf = runQualitativeInference({ drugIds: ['mycophenolate'], context, calculationMode: 'primary' });
  assert.equal(mmf.nodeResults.impdh.state, '−');
  assert.equal(mmf.nodeResults.adaptive_immune_activity.state, '−');
  assert.equal(mmf.nodeResults.myelosuppression_risk.state, '+');
  assert.equal(mmf.activeNodeIds.includes('calcineurin'), false);

  const mtx = runQualitativeInference({ drugIds: ['methotrexate'], context, calculationMode: 'primary' });
  assert.equal(mtx.activeNodeIds.includes('adaptive_immune_activity'), false);
  assert.equal(mtx.nodeResults.myelosuppression_risk.state, '+');

  const pred = runQualitativeInference({ drugIds: ['prednisolone'], context, calculationMode: 'primary' });
  assert.equal(pred.activeNodeIds.includes('adaptive_immune_activity'), false);
  assert.equal(pred.activeNodeIds.includes('allergic_symptom_drive'), false);
});

test('Allergy-immune library: normal immunoglobulin raises IgG and lowers infection risk; specific immunoglobulins are absent', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const igg = runQualitativeInference({ drugIds: ['normal_immunoglobulin'], context, calculationMode: 'primary' });
  assert.equal(igg.nodeResults.circulating_igg.state, '+');
  assert.equal(igg.nodeResults.humoral_immune_defence.state, '+');
  assert.equal(igg.nodeResults.antibody_replacement_benefit.state, '+');
  assert.equal(igg.nodeResults.infection_risk.state, '−');
  assert.equal(igg.activeNodeIds.includes('adaptive_immune_activity'), false);
  assert.equal(igg.activeNodeIds.includes('bp'), false);

  assert.equal(DRUG_MAP['anti_d_immunoglobulin'], undefined);
  assert.equal(DRUG_MAP['hepatitis_b_immunoglobulin'], undefined);
  assert.equal(DRUG_MAP['adrenaline']?.actions.some((a) => a.targetNodeId === 'h1_peripheral'), false);
});

test('Anti-infective library: amoxycillin, gentamicin and ciprofloxacin lower bacterial viability without host signs or blood pressure', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const amx = runQualitativeInference({ drugIds: ['amoxycillin'], context, calculationMode: 'primary' });
  assert.equal(amx.nodeResults.bacterial_pbp.state, '−');
  assert.equal(amx.nodeResults.bacterial_cell_wall_integrity.state, '−');
  assert.equal(amx.nodeResults.bacterial_viability.state, '−');
  assert.equal(amx.nodeResults.bacterial_infection_control_benefit.state, '+');
  assert.equal(amx.activeNodeIds.includes('bp'), false);
  assert.equal(amx.activeNodeIds.includes('infection_risk'), false);
  assert.equal(amx.activeNodeIds.includes('fungal_cyp51'), false);

  const gen = runQualitativeInference({ drugIds: ['gentamicin'], context, calculationMode: 'primary' });
  assert.equal(gen.nodeResults.bacterial_30s.state, '−');
  assert.equal(gen.nodeResults.bacterial_protein_synthesis.state, '−');
  assert.equal(gen.nodeResults.bacterial_viability.state, '−');
  assert.equal(gen.nodeResults.bacterial_infection_control_benefit.state, '+');
  assert.equal(gen.activeNodeIds.includes('gfr'), true);
  assert.equal(gen.nodeResults.gfr.state, '−');
  assert.equal(gen.nodeResults.aki_risk.state, '+');
  assert.equal(gen.activeNodeIds.includes('bp'), false);

  const cip = runQualitativeInference({ drugIds: ['ciprofloxacin'], context, calculationMode: 'primary' });
  assert.equal(cip.nodeResults.bacterial_dna_gyrase.state, '−');
  assert.equal(cip.nodeResults.bacterial_dna_replication.state, '−');
  assert.equal(cip.nodeResults.bacterial_infection_control_benefit.state, '+');
  assert.equal(cip.activeNodeIds.includes('ikr_cardiac'), false);
  assert.equal(cip.activeNodeIds.includes('qt_interval'), false);
  assert.equal(cip.activeNodeIds.includes('bp'), false);

  const mtx = runQualitativeInference({ drugIds: ['methotrexate'], context, calculationMode: 'primary' });
  assert.equal(mtx.activeNodeIds.includes('bacterial_pbp'), false);
  assert.equal(mtx.nodeResults.dihydrofolate_reductase.state, '−');
});

test('Anti-infective library: antivirals lower viral replication; fluconazole reuses fungal CYP51; clotrimazole keeps vaginal benefit', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const acv = runQualitativeInference({ drugIds: ['acyclovir'], context, calculationMode: 'primary' });
  assert.equal(acv.nodeResults.viral_dna_polymerase.state, '−');
  assert.equal(acv.nodeResults.viral_genome_synthesis.state, '−');
  assert.equal(acv.nodeResults.viral_replication.state, '−');
  assert.equal(acv.nodeResults.viral_infection_control_benefit.state, '+');
  assert.equal(acv.activeNodeIds.includes('bp'), false);

  const ose = runQualitativeInference({ drugIds: ['oseltamivir'], context, calculationMode: 'primary' });
  assert.equal(ose.nodeResults.viral_neuraminidase.state, '−');
  assert.equal(ose.nodeResults.viral_particle_release.state, '−');
  assert.equal(ose.nodeResults.viral_replication.state, '−');
  assert.equal(ose.nodeResults.viral_infection_control_benefit.state, '+');
  assert.equal(ose.activeNodeIds.includes('viral_dna_polymerase'), false);

  const tc = runQualitativeInference({ drugIds: ['lamivudine_3tc'], context, calculationMode: 'primary' });
  assert.equal(tc.nodeResults.viral_reverse_transcriptase.state, '−');
  assert.equal(tc.nodeResults.viral_genome_synthesis.state, '−');
  assert.equal(tc.nodeResults.viral_infection_control_benefit.state, '+');

  const flcz = runQualitativeInference({ drugIds: ['fluconazole'], context, calculationMode: 'primary' });
  assert.equal(flcz.nodeResults.fungal_cyp51.state, '−');
  assert.equal(flcz.nodeResults.fungal_membrane_integrity.state, '−');
  assert.equal(flcz.nodeResults.vaginal_candidiasis_control_benefit.state, '+');
  assert.equal(flcz.nodeResults.fungal_infection_control_benefit.state, '+');
  assert.equal(flcz.activeNodeIds.includes('fungal_glucan_synthase'), false);
  assert.equal(flcz.activeNodeIds.includes('bp'), false);

  const clt = runQualitativeInference({ drugIds: ['clotrimazole_vaginal'], context, calculationMode: 'primary' });
  assert.equal(clt.nodeResults.fungal_cyp51.state, '−');
  assert.equal(clt.nodeResults.fungal_membrane_integrity.state, '−');
  assert.equal(clt.nodeResults.vaginal_candidiasis_control_benefit.state, '+');
  assert.equal(clt.nodeResults.fungal_infection_control_benefit.state, '+');

  const amb = runQualitativeInference({ drugIds: ['amphotericin_b'], context, calculationMode: 'primary' });
  assert.equal(amb.nodeResults.fungal_ergosterol.state, '−');
  assert.equal(amb.nodeResults.fungal_membrane_integrity.state, '−');
  assert.equal(amb.nodeResults.fungal_infection_control_benefit.state, '+');
  assert.equal(amb.activeNodeIds.includes('fungal_cyp51'), false);
  assert.equal(amb.activeNodeIds.includes('gfr'), false);

  const ani = runQualitativeInference({ drugIds: ['anidulafungin'], context, calculationMode: 'primary' });
  assert.equal(ani.nodeResults.fungal_glucan_synthase.state, '−');
  assert.equal(ani.nodeResults.fungal_cell_wall_integrity.state, '−');
  assert.equal(ani.nodeResults.fungal_infection_control_benefit.state, '+');
  assert.equal(ani.activeNodeIds.includes('fungal_membrane_integrity'), false);
});

test('Anti-infective library: antiprotozoals and anthelmintics lower pathogen viability; earlier immune drugs stay unchanged', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const artn = runQualitativeInference({ drugIds: ['artesunate'], context, calculationMode: 'primary' });
  assert.equal(artn.nodeResults.plasmodial_artemisinin_activation.state, '+');
  assert.equal(artn.nodeResults.protozoal_viability.state, '−');
  assert.equal(artn.nodeResults.protozoal_infection_control_benefit.state, '+');
  assert.equal(artn.activeNodeIds.includes('bp'), false);

  const cqp = runQualitativeInference({ drugIds: ['chloroquine_phosphate'], context, calculationMode: 'primary' });
  assert.equal(cqp.nodeResults.plasmodial_haem_polymerisation.state, '−');
  assert.equal(cqp.nodeResults.protozoal_viability.state, '−');
  assert.equal(cqp.nodeResults.protozoal_infection_control_benefit.state, '+');
  assert.equal(cqp.activeNodeIds.includes('ikr_cardiac'), false);

  const qnn = runQualitativeInference({ drugIds: ['quinine'], context, calculationMode: 'primary' });
  assert.equal(qnn.nodeResults.plasmodial_haem_polymerisation.state, '−');
  assert.equal(qnn.nodeResults.protozoal_infection_control_benefit.state, '+');
  assert.equal(qnn.activeNodeIds.includes('blood_glucose'), false);

  const albz = runQualitativeInference({ drugIds: ['albendazole'], context, calculationMode: 'primary' });
  assert.equal(albz.nodeResults.helminth_beta_tubulin.state, '−');
  assert.equal(albz.nodeResults.helminth_microtubule_function.state, '−');
  assert.equal(albz.nodeResults.helminth_viability.state, '−');
  assert.equal(albz.nodeResults.helminth_infection_control_benefit.state, '+');

  const ivm = runQualitativeInference({ drugIds: ['ivermectin'], context, calculationMode: 'primary' });
  assert.equal(ivm.nodeResults.helminth_glucl.state, '+');
  assert.equal(ivm.nodeResults.helminth_viability.state, '−');
  assert.equal(ivm.nodeResults.helminth_infection_control_benefit.state, '+');
  assert.equal(ivm.activeNodeIds.includes('gaba_a'), false);
  assert.equal(ivm.activeNodeIds.includes('helminth_beta_tubulin'), false);

  const pzq = runQualitativeInference({ drugIds: ['praziquantel'], context, calculationMode: 'primary' });
  assert.equal(pzq.nodeResults.helminth_calcium_permeability.state, '+');
  assert.equal(pzq.nodeResults.helminth_viability.state, '−');
  assert.equal(pzq.nodeResults.helminth_infection_control_benefit.state, '+');

  const csa = runQualitativeInference({ drugIds: ['cyclosporin_a'], context, calculationMode: 'primary' });
  assert.equal(csa.nodeResults.infection_risk.state, '+');
  assert.equal(csa.activeNodeIds.includes('bacterial_viability'), false);

  assert.equal(DRUG_MAP['nirsevimab'], undefined);
  assert.equal(DRUG_MAP['palivizumab'], undefined);
  assert.equal(DRUG_MAP['clotrimazole_vaginal']?.actions.some((a) => a.targetNodeId === 'fungal_ergosterol'), false);
});

test('Oncology library: cyclophosphamide, fluorouracil and doxorubicin lower tumour viability and raise myelosuppression without blood pressure', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const ctx = runQualitativeInference({ drugIds: ['cyclophosphamide'], context, calculationMode: 'primary' });
  assert.equal(ctx.nodeResults.dna_alkylation.state, '+');
  assert.equal(ctx.nodeResults.tumour_dna_synthesis.state, '−');
  assert.equal(ctx.nodeResults.tumour_cell_division.state, '−');
  assert.equal(ctx.nodeResults.tumour_cell_viability.state, '−');
  assert.equal(ctx.nodeResults.cytotoxic_tumour_control_benefit.state, '+');
  assert.equal(ctx.nodeResults.marrow_function.state, '−');
  assert.equal(ctx.nodeResults.myelosuppression_risk.state, '+');
  assert.equal(ctx.activeNodeIds.includes('bp'), false);
  assert.equal(ctx.activeNodeIds.includes('dihydrofolate_reductase'), false);

  const fu = runQualitativeInference({ drugIds: ['fluorouracil'], context, calculationMode: 'primary' });
  assert.equal(fu.nodeResults.thymidylate_synthase.state, '−');
  assert.equal(fu.nodeResults.tumour_dna_synthesis.state, '−');
  assert.equal(fu.nodeResults.tumour_cell_viability.state, '−');
  assert.equal(fu.nodeResults.cytotoxic_tumour_control_benefit.state, '+');
  assert.equal(fu.nodeResults.myelosuppression_risk.state, '+');
  assert.equal(fu.activeNodeIds.includes('dna_alkylation'), false);
  assert.equal(fu.activeNodeIds.includes('bp'), false);

  const dxr = runQualitativeInference({ drugIds: ['doxorubicin'], context, calculationMode: 'primary' });
  assert.equal(dxr.nodeResults.topoisomerase_ii.state, '−');
  assert.equal(dxr.nodeResults.tumour_cell_division.state, '−');
  assert.equal(dxr.nodeResults.tumour_cell_viability.state, '−');
  assert.equal(dxr.nodeResults.cytotoxic_tumour_control_benefit.state, '+');
  assert.equal(dxr.nodeResults.myelosuppression_risk.state, '+');
  assert.equal(dxr.activeNodeIds.includes('lvef'), false);
  assert.equal(dxr.activeNodeIds.includes('contractility'), false);
  assert.equal(dxr.activeNodeIds.includes('bp'), false);
});

test('Oncology library: tamoxifen, letrozole and bicalutamide lower hormone-dependent tumour drive; earlier drugs stay unchanged', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const tam = runQualitativeInference({ drugIds: ['tamoxifen'], context, calculationMode: 'primary' });
  assert.equal(tam.nodeResults.tumour_oestrogen_receptor.state, '−');
  assert.equal(tam.nodeResults.tumour_er_signalling.state, '−');
  assert.equal(tam.nodeResults.oestrogen_dependent_tumour_drive.state, '−');
  assert.equal(tam.nodeResults.oestrogen_dependent_tumour_control_benefit.state, '+');
  assert.equal(tam.activeNodeIds.includes('estrogen_receptor'), false);
  assert.equal(tam.activeNodeIds.includes('oestrogen_activity'), false);
  assert.equal(tam.activeNodeIds.includes('thrombosis_risk'), false);
  assert.equal(tam.activeNodeIds.includes('marrow_function'), false);
  assert.equal(tam.activeNodeIds.includes('bp'), false);

  const ltz = runQualitativeInference({ drugIds: ['letrozole'], context, calculationMode: 'primary' });
  assert.equal(ltz.nodeResults.aromatase.state, '−');
  assert.equal(ltz.nodeResults.breast_tissue_oestrogen.state, '−');
  assert.equal(ltz.nodeResults.tumour_er_signalling.state, '−');
  assert.equal(ltz.nodeResults.oestrogen_dependent_tumour_control_benefit.state, '+');
  assert.equal(ltz.activeNodeIds.includes('tumour_oestrogen_receptor'), false);
  assert.equal(ltz.activeNodeIds.includes('oestrogen_activity'), false);
  assert.equal(ltz.activeNodeIds.includes('bp'), false);

  const bic = runQualitativeInference({ drugIds: ['bicalutamide'], context, calculationMode: 'primary' });
  assert.equal(bic.nodeResults.androgen_receptor.state, '−');
  assert.equal(bic.nodeResults.androgen_receptor_signalling.state, '−');
  assert.equal(bic.nodeResults.androgen_dependent_tumour_drive.state, '−');
  assert.equal(bic.nodeResults.androgen_dependent_tumour_control_benefit.state, '+');
  assert.equal(bic.activeNodeIds.includes('dihydrotestosterone'), false);
  assert.equal(bic.activeNodeIds.includes('prostate_volume'), false);
  assert.equal(bic.activeNodeIds.includes('bp'), false);

  const mtx = runQualitativeInference({ drugIds: ['methotrexate'], context, calculationMode: 'primary' });
  assert.equal(mtx.nodeResults.dihydrofolate_reductase.state, '−');
  assert.equal(mtx.nodeResults.joint_inflammation.state, '−');
  assert.equal(mtx.nodeResults.rheumatic_control_benefit.state, '+');
  assert.equal(mtx.nodeResults.marrow_function.state, '−');
  assert.equal(mtx.nodeResults.myelosuppression_risk.state, '+');
  assert.equal(mtx.nodeResults.tumour_cell_viability.state, '−');
  assert.equal(mtx.activeNodeIds.includes('thymidylate_synthase'), false);
  assert.equal(DRUG_MAP['methotrexate']?.actions.length, 1);
  assert.equal(DRUG_MAP['methotrexate']?.actions[0]?.targetNodeId, 'dihydrofolate_reductase');

  const ee = runQualitativeInference({ drugIds: ['ethinyloestradiol'], context, calculationMode: 'primary' });
  assert.equal(ee.nodeResults.estrogen_receptor.state, '+');
  assert.equal(ee.nodeResults.thrombosis_risk.state, '+');
  assert.equal(ee.activeNodeIds.includes('tumour_oestrogen_receptor'), false);
  assert.equal(ee.activeNodeIds.includes('oestrogen_dependent_tumour_drive'), false);

  const mpa = runQualitativeInference({ drugIds: ['medroxyprogesterone_acetate'], context, calculationMode: 'primary' });
  assert.equal(mpa.nodeResults.progesterone_receptor.state, '+');
  assert.equal(mpa.nodeResults.ovulation_drive.state, '−');
  assert.equal(mpa.activeNodeIds.includes('oestrogen_dependent_tumour_drive'), false);
  assert.equal(DRUG_MAP['medroxyprogesterone_acetate']?.actions.length, 1);

  const fin = runQualitativeInference({ drugIds: ['finasteride'], context, calculationMode: 'primary' });
  assert.equal(fin.nodeResults.srd5a.state, '−');
  assert.equal(fin.nodeResults.prostate_volume.state, '−');
  assert.equal(fin.activeNodeIds.includes('androgen_receptor'), false);

  assert.equal(DRUG_MAP['goserelin'], undefined);
  assert.equal(DRUG_MAP['methotrexate_oncology'], undefined);
});

test('Eye-ENT library: timolol, latanoprost and acetazolamide lower intraocular pressure without cardiac beta or blood pressure', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const tim = runQualitativeInference({ drugIds: ['timolol'], context, calculationMode: 'primary' });
  assert.equal(tim.nodeResults.beta_ciliary.state, '−');
  assert.equal(tim.nodeResults.aqueous_humour_production.state, '−');
  assert.equal(tim.nodeResults.intraocular_pressure.state, '−');
  assert.equal(tim.nodeResults.glaucoma_iop_control_benefit.state, '+');
  assert.equal(tim.activeNodeIds.includes('beta1_cardiac'), false);
  assert.equal(tim.activeNodeIds.includes('beta2_airway'), false);
  assert.equal(tim.activeNodeIds.includes('hr'), false);
  assert.equal(tim.activeNodeIds.includes('bp'), false);

  const lat = runQualitativeInference({ drugIds: ['latanoprost'], context, calculationMode: 'primary' });
  assert.equal(lat.nodeResults.fp_receptor_uveoscleral.state, '+');
  assert.equal(lat.nodeResults.uveoscleral_outflow.state, '+');
  assert.equal(lat.nodeResults.intraocular_pressure.state, '−');
  assert.equal(lat.nodeResults.glaucoma_iop_control_benefit.state, '+');
  assert.equal(lat.activeNodeIds.includes('aqueous_humour_production'), false);
  assert.equal(lat.activeNodeIds.includes('bp'), false);

  const acz = runQualitativeInference({ drugIds: ['acetazolamide'], context, calculationMode: 'primary' });
  assert.equal(acz.nodeResults.carbonic_anhydrase_ciliary.state, '−');
  assert.equal(acz.nodeResults.carbonic_anhydrase_renal.state, '−');
  assert.equal(acz.nodeResults.aqueous_humour_production.state, '−');
  assert.equal(acz.nodeResults.intraocular_pressure.state, '−');
  assert.equal(acz.nodeResults.glaucoma_iop_control_benefit.state, '+');
  assert.equal(acz.nodeResults.plasma_bicarbonate.state, '−');
  assert.equal(acz.nodeResults.metabolic_acidosis_risk.state, '+');
  assert.equal(acz.activeNodeIds.includes('nkcc2'), false);
  assert.equal(acz.nodeResults.urine_output.state, '+');
  assert.equal(acz.nodeResults.bp.state, '−');
});

test('Eye-ENT library: tropicamide raises mydriasis and cycloplegia; phenylephrine eye raises pupil diameter without blood pressure', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const tro = runQualitativeInference({ drugIds: ['tropicamide'], context, calculationMode: 'primary' });
  assert.equal(tro.nodeResults.m_ocular.state, '−');
  assert.equal(tro.nodeResults.pupillary_sphincter_tone.state, '−');
  assert.equal(tro.nodeResults.pupil_diameter.state, '+');
  assert.equal(tro.nodeResults.mydriasis_benefit.state, '+');
  assert.equal(tro.nodeResults.ciliary_muscle_tone.state, '−');
  assert.equal(tro.nodeResults.accommodation.state, '−');
  assert.equal(tro.nodeResults.cycloplegia_benefit.state, '+');
  assert.equal(tro.activeNodeIds.includes('m2_cardiac'), false);
  assert.equal(tro.activeNodeIds.includes('m3_airway'), false);
  assert.equal(tro.activeNodeIds.includes('m3_gi'), false);
  assert.equal(tro.activeNodeIds.includes('hr'), false);

  const phe = runQualitativeInference({ drugIds: ['phenylephrine_eye'], context, calculationMode: 'primary' });
  assert.equal(phe.nodeResults.alpha1_iris.state, '+');
  assert.equal(phe.nodeResults.pupil_diameter.state, '+');
  assert.equal(phe.nodeResults.mydriasis_benefit.state, '+');
  assert.equal(phe.activeNodeIds.includes('alpha1_vascular'), false);
  assert.equal(phe.activeNodeIds.includes('bp'), false);
  assert.equal(phe.activeNodeIds.includes('accommodation'), false);
  assert.equal(phe.activeNodeIds.includes('cycloplegia_benefit'), false);

  const ame = runQualitativeInference({ drugIds: ['amethocaine_eye'], context, calculationMode: 'primary' });
  assert.equal(ame.nodeResults.nav_peripheral.state, '−');
  assert.equal(ame.nodeResults.local_anaesthesia_benefit.state, '+');
  assert.equal(ame.activeNodeIds.includes('m_ocular'), false);
  assert.equal(DRUG_MAP['amethocaine_eye']?.actions.length, 1);
  assert.equal(DRUG_MAP['amethocaine_eye']?.actions[0]?.targetNodeId, 'nav_peripheral');
  assert.equal(DRUG_MAP['atropine']?.actions.length, 1);
  assert.equal(DRUG_MAP['atropine']?.actions[0]?.targetNodeId, 'm2_cardiac');
});

test('Eye-ENT library: nasal and anti-VEGF representatives; earlier drugs stay unchanged', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const xyl = runQualitativeInference({ drugIds: ['xylometazoline'], context, calculationMode: 'primary' });
  assert.equal(xyl.nodeResults.alpha_nasal.state, '+');
  assert.equal(xyl.nodeResults.nasal_mucosal_congestion.state, '−');
  assert.equal(xyl.nodeResults.nasal_congestion_relief_benefit.state, '+');
  assert.equal(xyl.activeNodeIds.includes('alpha1_vascular'), false);
  assert.equal(xyl.activeNodeIds.includes('bp'), false);

  const mom = runQualitativeInference({ drugIds: ['mometasone_nasal'], context, calculationMode: 'primary' });
  assert.equal(mom.nodeResults.glucocorticoid_receptor_nasal.state, '+');
  assert.equal(mom.nodeResults.nasal_mucosal_inflammation.state, '−');
  assert.equal(mom.nodeResults.allergic_rhinitis_control_benefit.state, '+');
  assert.equal(mom.activeNodeIds.includes('glucocorticoid_receptor'), false);
  assert.equal(mom.activeNodeIds.includes('blood_glucose'), false);
  assert.equal(mom.activeNodeIds.includes('bowel_inflammation'), false);
  assert.equal(mom.activeNodeIds.includes('airway_inflammation'), false);

  const pse = runQualitativeInference({ drugIds: ['pseudoephedrine'], context, calculationMode: 'primary' });
  assert.equal(pse.nodeResults.alpha_nasal.state, '+');
  assert.equal(pse.nodeResults.nasal_congestion_relief_benefit.state, '+');
  assert.equal(pse.nodeResults.alpha1_vascular.state, '+');
  assert.equal(pse.nodeResults.vascular_tone.state, '+');
  assert.equal(pse.nodeResults.bp.state, '+');
  assert.equal(pse.activeNodeIds.includes('beta2_vascular'), false);
  assert.equal(pse.activeNodeIds.includes('beta1_cardiac'), false);

  const ran = runQualitativeInference({ drugIds: ['ranibizumab'], context, calculationMode: 'primary' });
  assert.equal(ran.nodeResults.vegf.state, '−');
  assert.equal(ran.nodeResults.vegf_receptor.state, '−');
  assert.equal(ran.nodeResults.choroidal_neovascular_drive.state, '−');
  assert.equal(ran.nodeResults.macular_neovascular_control_benefit.state, '+');
  assert.equal(ran.activeNodeIds.includes('bp'), false);

  const clo = runQualitativeInference({ drugIds: ['clonidine'], context, calculationMode: 'primary' });
  assert.equal(clo.nodeResults.alpha2_cns.state, '+');
  assert.equal(clo.activeNodeIds.includes('beta_ciliary'), false);
  assert.equal(DRUG_MAP['clonidine']?.actions.length, 1);

  const pred = runQualitativeInference({ drugIds: ['prednisolone'], context, calculationMode: 'primary' });
  assert.equal(pred.nodeResults.glucocorticoid_receptor.state, '+');
  assert.equal(pred.activeNodeIds.includes('glucocorticoid_receptor_nasal'), false);
  assert.equal(DRUG_MAP['prednisolone']?.actions.length, 1);

  const bud = runQualitativeInference({ drugIds: ['budesonide'], context, calculationMode: 'primary' });
  assert.equal(bud.nodeResults.glucocorticoid_receptor.state, '+');
  assert.equal(bud.activeNodeIds.includes('glucocorticoid_receptor_nasal'), false);
  assert.equal(DRUG_MAP['budesonide']?.actions.length, 1);

  const cpm = runQualitativeInference({ drugIds: ['chlorpheniramine'], context, calculationMode: 'primary' });
  assert.equal(cpm.nodeResults.h1_peripheral.state, '−');
  assert.equal(cpm.activeNodeIds.includes('nasal_mucosal_inflammation'), false);
  assert.equal(DRUG_MAP['chlorpheniramine']?.actions.length, 2);

  const prz = runQualitativeInference({ drugIds: ['prazosin'], context, calculationMode: 'primary' });
  assert.equal(prz.nodeResults.alpha1_vascular.state, '−');
  assert.equal(prz.activeNodeIds.includes('alpha1_iris'), false);
  assert.equal(prz.activeNodeIds.includes('alpha_nasal'), false);

  assert.equal(DRUG_MAP['chloramphenicol_eye'], undefined);
  assert.equal(DRUG_MAP['olive_oil_ear'], undefined);
  assert.equal(DRUG_MAP['nystatin']?.actions[0]?.targetNodeId, 'fungal_ergosterol');
  assert.equal(DRUG_MAP['hypromellose'], undefined);
});

test('Skin-topical library: topical steroids, calcineurin inhibitor and IL-17 antibody lower skin inflammation without glucose or systemic immunity', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const hc = runQualitativeInference({ drugIds: ['hydrocortisone_topical'], context, calculationMode: 'primary' });
  assert.equal(hc.nodeResults.glucocorticoid_receptor_skin.state, '+');
  assert.equal(hc.nodeResults.skin_inflammation.state, '−');
  assert.equal(hc.nodeResults.eczema_control_benefit.state, '+');
  assert.equal(hc.nodeResults.psoriasis_control_benefit.state, '+');
  assert.equal(hc.activeNodeIds.includes('glucocorticoid_receptor'), false);
  assert.equal(hc.activeNodeIds.includes('glucocorticoid_receptor_nasal'), false);
  assert.equal(hc.activeNodeIds.includes('blood_glucose'), false);
  assert.equal(hc.activeNodeIds.includes('hyperglycemia_risk'), false);
  assert.equal(hc.activeNodeIds.includes('bowel_inflammation'), false);
  assert.equal(hc.activeNodeIds.includes('bp'), false);

  const mom = runQualitativeInference({ drugIds: ['mometasone_topical'], context, calculationMode: 'primary' });
  assert.equal(mom.nodeResults.glucocorticoid_receptor_skin.state, '+');
  assert.equal(mom.nodeResults.eczema_control_benefit.state, '+');
  assert.equal(mom.activeNodeIds.includes('glucocorticoid_receptor'), false);
  assert.equal(mom.activeNodeIds.includes('glucocorticoid_receptor_nasal'), false);
  assert.equal(mom.activeNodeIds.includes('blood_glucose'), false);

  const tac = runQualitativeInference({ drugIds: ['tacrolimus_topical'], context, calculationMode: 'primary' });
  assert.equal(tac.nodeResults.calcineurin_skin.state, '−');
  assert.equal(tac.nodeResults.skin_inflammation.state, '−');
  assert.equal(tac.nodeResults.eczema_control_benefit.state, '+');
  assert.equal(tac.activeNodeIds.includes('calcineurin'), false);
  assert.equal(tac.activeNodeIds.includes('adaptive_immune_activity'), false);
  assert.equal(tac.activeNodeIds.includes('bp'), false);

  const sec = runQualitativeInference({ drugIds: ['secukinumab'], context, calculationMode: 'primary' });
  assert.equal(sec.nodeResults.interleukin_17.state, '−');
  assert.equal(sec.nodeResults.il17_receptor.state, '−');
  assert.equal(sec.nodeResults.skin_inflammation.state, '−');
  assert.equal(sec.nodeResults.psoriasis_control_benefit.state, '+');
  assert.equal(sec.activeNodeIds.includes('adaptive_immune_activity'), false);
  assert.equal(sec.activeNodeIds.includes('bp'), false);
});

test('Skin-topical library: calcipotriol and retinoids stay local; ocular and rectal items avoid systemic signs', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const cal = runQualitativeInference({ drugIds: ['calcipotriol'], context, calculationMode: 'primary' });
  assert.equal(cal.nodeResults.vitamin_d_receptor_skin.state, '+');
  assert.equal(cal.nodeResults.keratinocyte_proliferation.state, '−');
  assert.equal(cal.nodeResults.psoriasis_control_benefit.state, '+');
  assert.equal(cal.activeNodeIds.includes('serum_calcium'), false);
  assert.equal(cal.activeNodeIds.includes('skin_inflammation'), false);
  assert.equal(cal.activeNodeIds.includes('bp'), false);

  const ada = runQualitativeInference({ drugIds: ['adapalene'], context, calculationMode: 'primary' });
  assert.equal(ada.nodeResults.retinoid_receptor.state, '+');
  assert.equal(ada.nodeResults.follicular_hyperkeratinisation.state, '−');
  assert.equal(ada.nodeResults.sebaceous_gland_activity.state, '−');
  assert.equal(ada.nodeResults.acne_control_benefit.state, '+');
  assert.equal(ada.activeNodeIds.includes('keratinocyte_proliferation'), false);
  assert.equal(ada.activeNodeIds.includes('bp'), false);

  const iso = runQualitativeInference({ drugIds: ['isotretinoin'], context, calculationMode: 'primary' });
  assert.equal(iso.nodeResults.retinoid_receptor.state, '+');
  assert.equal(iso.nodeResults.acne_control_benefit.state, '+');
  assert.equal(iso.activeNodeIds.includes('bp'), false);

  const predEye = runQualitativeInference({ drugIds: ['prednisolone_eye'], context, calculationMode: 'primary' });
  assert.equal(predEye.nodeResults.glucocorticoid_receptor_ocular.state, '+');
  assert.equal(predEye.nodeResults.ocular_inflammation.state, '−');
  assert.equal(predEye.nodeResults.ocular_inflammation_control_benefit.state, '+');
  assert.equal(predEye.activeNodeIds.includes('glucocorticoid_receptor'), false);
  assert.equal(predEye.activeNodeIds.includes('glucocorticoid_receptor_skin'), false);
  assert.equal(predEye.activeNodeIds.includes('blood_glucose'), false);
  assert.equal(predEye.activeNodeIds.includes('intraocular_pressure'), false);
  assert.equal(predEye.activeNodeIds.includes('bp'), false);

  const olo = runQualitativeInference({ drugIds: ['olopatadine'], context, calculationMode: 'primary' });
  assert.equal(olo.nodeResults.h1_ocular.state, '−');
  assert.equal(olo.nodeResults.ocular_inflammation.state, '−');
  assert.equal(olo.nodeResults.ocular_inflammation_control_benefit.state, '+');
  assert.equal(olo.activeNodeIds.includes('h1_peripheral'), false);
  assert.equal(olo.activeNodeIds.includes('h1_cns'), false);
  assert.equal(olo.activeNodeIds.includes('allergic_symptom_drive'), false);
  assert.equal(olo.activeNodeIds.includes('sedation_risk'), false);

  const gtnR = runQualitativeInference({ drugIds: ['glyceryl_trinitrate_rectal'], context, calculationMode: 'primary' });
  assert.equal(gtnR.nodeResults.nitrate_bioactivation_anal.state, '+');
  assert.equal(gtnR.nodeResults.anal_sphincter_tone.state, '−');
  assert.equal(gtnR.nodeResults.anal_fissure_relief_benefit.state, '+');
  assert.equal(gtnR.activeNodeIds.includes('nitrate_bioactivation'), false);
  assert.equal(gtnR.activeNodeIds.includes('nitric_oxide'), false);
  assert.equal(gtnR.activeNodeIds.includes('venous_tone'), false);
  assert.equal(gtnR.activeNodeIds.includes('bp'), false);

  const mep = runQualitativeInference({ drugIds: ['mepyramine'], context, calculationMode: 'primary' });
  assert.equal(mep.nodeResults.h1_peripheral.state, '−');
  assert.equal(mep.nodeResults.allergic_symptom_drive.state, '−');
  assert.equal(mep.nodeResults.allergy_control_benefit.state, '+');
  assert.equal(mep.activeNodeIds.includes('h1_cns'), false);
  assert.equal(mep.activeNodeIds.includes('h1_ocular'), false);
  assert.equal(mep.activeNodeIds.includes('sedation_risk'), false);
});

test('Skin-topical library: earlier drugs stay unchanged and left-out items are absent', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const pred = runQualitativeInference({ drugIds: ['prednisolone'], context, calculationMode: 'primary' });
  assert.equal(pred.nodeResults.glucocorticoid_receptor.state, '+');
  assert.equal(pred.activeNodeIds.includes('glucocorticoid_receptor_skin'), false);
  assert.equal(pred.activeNodeIds.includes('glucocorticoid_receptor_ocular'), false);
  assert.equal(DRUG_MAP['prednisolone']?.actions.length, 1);

  const momN = runQualitativeInference({ drugIds: ['mometasone_nasal'], context, calculationMode: 'primary' });
  assert.equal(momN.nodeResults.glucocorticoid_receptor_nasal.state, '+');
  assert.equal(momN.activeNodeIds.includes('glucocorticoid_receptor_skin'), false);
  assert.equal(DRUG_MAP['mometasone_nasal']?.actions.length, 1);

  const gtn = runQualitativeInference({ drugIds: ['glyceryl_trinitrate'], context, calculationMode: 'primary' });
  assert.equal(gtn.nodeResults.nitrate_bioactivation.state, '+');
  assert.equal(gtn.activeNodeIds.includes('nitrate_bioactivation_anal'), false);
  assert.equal(gtn.activeNodeIds.includes('anal_sphincter_tone'), false);
  assert.equal(DRUG_MAP['glyceryl_trinitrate']?.actions.length, 1);

  const csa = runQualitativeInference({ drugIds: ['cyclosporin_a'], context, calculationMode: 'primary' });
  assert.equal(csa.nodeResults.calcineurin.state, '−');
  assert.equal(csa.activeNodeIds.includes('calcineurin_skin'), false);
  assert.equal(csa.activeNodeIds.includes('skin_inflammation'), false);
  assert.equal(DRUG_MAP['cyclosporin_a']?.actions.length, 1);

  const dcf = runQualitativeInference({ drugIds: ['diclofenac_topical'], context, calculationMode: 'primary' });
  assert.equal(dcf.nodeResults.cox_soft_tissue.state, '−');
  assert.equal(dcf.activeNodeIds.includes('skin_inflammation'), false);
  assert.equal(DRUG_MAP['diclofenac_topical']?.actions.length, 1);

  const msc = runQualitativeInference({ drugIds: ['methyl_salicylate_compound_topical'], context, calculationMode: 'primary' });
  assert.equal(msc.nodeResults.cox_soft_tissue.state, '−');
  assert.equal(DRUG_MAP['methyl_salicylate_compound_topical']?.actions.length, 1);

  const lig = runQualitativeInference({ drugIds: ['lignocaine'], context, calculationMode: 'primary' });
  assert.equal(lig.nodeResults.nav_peripheral.state, '−');
  assert.equal(DRUG_MAP['lignocaine']?.actions.length, 1);
  assert.equal(DRUG_MAP['lignocaine_topical'], undefined);

  const cpm = runQualitativeInference({ drugIds: ['chlorpheniramine'], context, calculationMode: 'primary' });
  assert.equal(cpm.nodeResults.h1_peripheral.state, '−');
  assert.equal(cpm.activeNodeIds.includes('h1_ocular'), false);
  assert.equal(DRUG_MAP['chlorpheniramine']?.actions.length, 2);

  const acv = runQualitativeInference({ drugIds: ['acyclovir'], context, calculationMode: 'primary' });
  assert.equal(acv.activeNodeIds.includes('skin_inflammation'), false);
  assert.equal(DRUG_MAP['acyclovir']?.actions.length, 1);
  assert.equal(DRUG_MAP['acyclovir_topical'], undefined);

  assert.equal(DRUG_MAP['aqueous_cream'], undefined);
  assert.equal(DRUG_MAP['mupirocin_topical'], undefined);
  assert.equal(DRUG_MAP['clotrimazole_topical'], undefined);
  assert.equal(DRUG_MAP['heparinoid'], undefined);
  assert.equal(DRUG_MAP['calamine'], undefined);
  assert.equal(DRUG_MAP['povidone_iodine'], undefined);
  assert.equal(DRUG_MAP['benzoyl_peroxide'], undefined);
  assert.equal(DRUG_MAP['clindamycin_topical'], undefined);
});

test('Mavacamten lowers LVEF and LVOT gradient without a blood-pressure effect; salbutamol raises heart rate', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const, asthma: 'absent' as const };
  const mav = runQualitativeInference({ drugIds: ['mavacamten'], context, calculationMode: 'primary' });
  assert.equal(mav.nodeResults.cardiac_myosin.state, '−');
  assert.equal(mav.nodeResults.lvef.state, '−');
  assert.equal(mav.nodeResults.lvot_gradient.state, '−');
  assert.equal(mav.nodeResults.hf_worsening_risk.state, '+');
  assert.equal(mav.nodeResults.bp?.state ?? '0', '0');
  assert.equal(mav.activeNodeIds.includes('bp'), false);
  assert.equal(mav.activeNodeIds.includes('contractility'), false);

  const sal = runQualitativeInference({ drugIds: ['salbutamol'], context, calculationMode: 'primary' });
  assert.equal(sal.nodeResults.beta2_airway.state, '+');
  assert.equal(sal.nodeResults.beta2_cardiac.state, '+');
  assert.equal(sal.nodeResults.airway_tone.state, '−');
  assert.equal(sal.nodeResults.hr.state, '+');
  assert.equal(sal.nodeResults.tachycardia_risk.state, '+');
});

test('formatStateSymbol renders +, −, 0, and ? for undetermined (mixed response)', () => {
  assert.equal(formatStateSymbol('+'), '+');
  assert.equal(formatStateSymbol('−'), '−');
  assert.equal(formatStateSymbol('0'), '0');
  assert.equal(formatStateSymbol('undetermined'), '?');
  assert.equal(formatResultSymbol('+', true), '+*');
  assert.equal(formatResultSymbol('−', true), '−*');
  assert.equal(formatResultSymbol('+', false), '+');
  assert.equal(formatResultSymbol('undetermined', true), '?');
});

test('Node biological classification and clinical endpoint abbreviation validation', () => {
  // 1. All clinical endpoints must have null abbreviation
  const endpointNodes = CAUSAL_NODES.filter((n) => n.kind === 'endpoint');
  assert.ok(endpointNodes.length >= 10, 'Expected >= 10 endpoint nodes');
  for (const ep of endpointNodes) {
    assert.equal(ep.abbreviation, null, `Endpoint ${ep.id} must not have an abbreviation`);
    assert.equal(ep.nodeClass, 'endpoint', `Endpoint ${ep.id} must have nodeClass endpoint`);
  }

  // 2. Airway sensory nerve activity & Sympathetic tone
  const sensory = NODE_MAP['airway_sensory_nerve'];
  assert.equal(sensory.name, 'Airway sensory nerve activity');
  assert.equal(sensory.nodeClass, 'variable');

  const sns = NODE_MAP['sympathetic_tone'];
  assert.equal(sns.nodeClass, 'variable');

  // 3. Cough reflex is a physiological process
  const cough = NODE_MAP['cough_reflex'];
  assert.equal(cough.nodeClass, 'process');

  // 4. Mediators
  for (const mId of ['ang_i', 'ang_ii', 'aldosterone', 'bradykinin', 'pge2', 'txa2', 'leukotrienes']) {
    assert.equal(NODE_MAP[mId].nodeClass, 'mediator', `Mediator ${mId} must have nodeClass mediator`);
  }

  // 5. Zero nodes in CAUSAL_NODES retain vague 'physiology' or 'downstream'
  for (const n of CAUSAL_NODES) {
    assert.notEqual(n.nodeClass, 'downstream', `Node ${n.id} must not have vague downstream class`);
    assert.notEqual(n.nodeClass, 'physiology', `Node ${n.id} must not have vague physiology class`);
  }
});

test('Nutrition-blood library: iron, folate, cobalamin and erythropoiesis stimulants raise erythroid activity without haemoglobin signs', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const fe = runQualitativeInference({ drugIds: ['ferrous_sulphate'], context, calculationMode: 'primary' });
  assert.equal(fe.nodeResults.iron_availability.state, '+');
  assert.equal(fe.nodeResults.erythroid_activity.state, '+');
  assert.equal(fe.nodeResults.anaemia_control_benefit.state, '+');
  assert.equal(fe.activeNodeIds.includes('marrow_function'), false);
  assert.equal(fe.activeNodeIds.includes('bp'), false);

  const fol = runQualitativeInference({ drugIds: ['folic_acid'], context, calculationMode: 'primary' });
  assert.equal(fol.nodeResults.folate_erythroid_support.state, '+');
  assert.equal(fol.nodeResults.erythroid_activity.state, '+');
  assert.equal(fol.nodeResults.anaemia_control_benefit.state, '+');
  assert.equal(fol.activeNodeIds.includes('dihydrofolate_reductase'), false);
  assert.equal(fol.activeNodeIds.includes('marrow_function'), false);

  const b12 = runQualitativeInference({ drugIds: ['hydroxocobalamin'], context, calculationMode: 'primary' });
  assert.equal(b12.nodeResults.cobalamin_erythroid_support.state, '+');
  assert.equal(b12.nodeResults.erythroid_activity.state, '+');
  assert.equal(b12.nodeResults.anaemia_control_benefit.state, '+');

  const epo = runQualitativeInference({ drugIds: ['erythropoietin_beta'], context, calculationMode: 'primary' });
  assert.equal(epo.nodeResults.epo_receptor.state, '+');
  assert.equal(epo.nodeResults.erythroid_activity.state, '+');
  assert.equal(epo.nodeResults.anaemia_control_benefit.state, '+');
  assert.equal(epo.activeNodeIds.includes('endogenous_erythropoietin'), false);
  assert.equal(epo.activeNodeIds.includes('bp'), false);
  assert.equal(epo.activeNodeIds.includes('thrombosis_risk'), false);

  const rox = runQualitativeInference({ drugIds: ['roxadustat'], context, calculationMode: 'primary' });
  assert.equal(rox.nodeResults.hif_prolyl_hydroxylase.state, '−');
  assert.equal(rox.nodeResults.hif_alpha.state, '+');
  assert.equal(rox.nodeResults.endogenous_erythropoietin.state, '+');
  assert.equal(rox.nodeResults.epo_receptor.state, '+');
  assert.equal(rox.nodeResults.anaemia_control_benefit.state, '+');
  assert.equal(rox.activeNodeIds.includes('bp'), false);
});

test('Nutrition-blood library: chelator, G-CSF, TPO agonist, anagrelide, phytomenadione, calcitriol and nintedanib keep partitioned paths', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const dfo = runQualitativeInference({ drugIds: ['desferrioxamine'], context, calculationMode: 'primary' });
  assert.equal(dfo.nodeResults.iron_chelation.state, '+');
  assert.equal(dfo.nodeResults.iron_tissue_burden.state, '−');
  assert.equal(dfo.nodeResults.iron_overload_control_benefit.state, '+');
  assert.equal(dfo.activeNodeIds.includes('iron_availability'), false);
  assert.equal(dfo.activeNodeIds.includes('erythroid_activity'), false);

  const fil = runQualitativeInference({ drugIds: ['filgrastim'], context, calculationMode: 'primary' });
  assert.equal(fil.nodeResults.gcsf_receptor.state, '+');
  assert.equal(fil.nodeResults.neutrophil_production.state, '+');
  assert.equal(fil.nodeResults.neutrophil_recovery_benefit.state, '+');
  assert.equal(fil.activeNodeIds.includes('marrow_function'), false);
  assert.equal(fil.activeNodeIds.includes('myelosuppression_risk'), false);

  const elt = runQualitativeInference({ drugIds: ['eltrombopag'], context, calculationMode: 'primary' });
  assert.equal(elt.nodeResults.tpo_receptor.state, '+');
  assert.equal(elt.nodeResults.platelet_production.state, '+');
  assert.equal(elt.nodeResults.thrombocytopenia_control_benefit.state, '+');
  assert.equal(elt.activeNodeIds.includes('platelet_function'), false);
  assert.equal(elt.activeNodeIds.includes('thrombocytosis_control_benefit'), false);

  const ana = runQualitativeInference({ drugIds: ['anagrelide'], context, calculationMode: 'primary' });
  assert.equal(ana.nodeResults.megakaryocyte_maturation.state, '−');
  assert.equal(ana.nodeResults.thrombocytosis_drive.state, '−');
  assert.equal(ana.nodeResults.thrombocytosis_control_benefit.state, '+');
  assert.equal(ana.activeNodeIds.includes('platelet_production'), false);
  assert.equal(ana.activeNodeIds.includes('platelet_function'), false);

  const phy = runQualitativeInference({ drugIds: ['phytomenadione'], context, calculationMode: 'primary' });
  assert.equal(phy.nodeResults.vitamin_k_factors.state, '+');
  assert.equal(phy.nodeResults.fibrin_clot.state, '+');
  assert.equal(phy.nodeResults.bleeding_risk.state, '−');
  assert.equal(phy.nodeResults.vitamin_k_clotting_benefit.state, '+');
  assert.equal(phy.activeNodeIds.includes('vkor'), false);

  const cal = runQualitativeInference({ drugIds: ['calcitriol'], context, calculationMode: 'primary' });
  assert.equal(cal.nodeResults.vitamin_d_receptor.state, '+');
  assert.equal(cal.nodeResults.intestinal_calcium_absorption.state, '+');
  assert.equal(cal.nodeResults.serum_calcium.state, '+');
  assert.equal(cal.nodeResults.hypercalcemia_risk.state, '+');
  assert.equal(cal.activeNodeIds.includes('vitamin_d_receptor_skin'), false);
  assert.equal(cal.activeNodeIds.includes('pth'), false);
  assert.equal(cal.activeNodeIds.includes('bp'), false);

  const nin = runQualitativeInference({ drugIds: ['nintedanib_ofev'], context, calculationMode: 'primary' });
  assert.equal(nin.nodeResults.lung_fibroblast_rtk.state, '−');
  assert.equal(nin.nodeResults.lung_fibroblast_activity.state, '−');
  assert.equal(nin.nodeResults.pulmonary_fibrosis_drive.state, '−');
  assert.equal(nin.nodeResults.pulmonary_fibrosis_control_benefit.state, '+');
  assert.equal(nin.activeNodeIds.includes('vegf'), false);
  assert.equal(nin.activeNodeIds.includes('vegf_receptor'), false);
  assert.equal(nin.activeNodeIds.includes('bp'), false);
});

test('Nutrition-blood library: earlier drugs stay unchanged and left-out items are absent', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const war = runQualitativeInference({ drugIds: ['warfarin'], context, calculationMode: 'primary' });
  assert.equal(war.nodeResults.vkor.state, '−');
  assert.equal(war.nodeResults.vitamin_k_factors.state, '−');
  assert.equal(war.nodeResults.bleeding_risk.state, '+');
  assert.equal(DRUG_MAP['warfarin']?.actions.length, 1);

  const ca = runQualitativeInference({ drugIds: ['calcium_gluconate'], context, calculationMode: 'primary' });
  assert.equal(ca.nodeResults.serum_calcium.state, '+');
  assert.equal(ca.activeNodeIds.includes('vitamin_d_receptor'), false);
  assert.equal(DRUG_MAP['calcium_gluconate']?.actions.length, 1);

  const calp = runQualitativeInference({ drugIds: ['calcipotriol'], context, calculationMode: 'primary' });
  assert.equal(calp.nodeResults.vitamin_d_receptor_skin.state, '+');
  assert.equal(calp.activeNodeIds.includes('vitamin_d_receptor'), false);
  assert.equal(calp.activeNodeIds.includes('serum_calcium'), false);
  assert.equal(DRUG_MAP['calcipotriol']?.actions.length, 1);

  const mtx = runQualitativeInference({ drugIds: ['methotrexate'], context, calculationMode: 'primary' });
  assert.equal(mtx.nodeResults.dihydrofolate_reductase.state, '−');
  assert.equal(mtx.nodeResults.folate_erythroid_support.state, '−');
  assert.equal(DRUG_MAP['methotrexate']?.actions.length, 1);

  const nacl = runQualitativeInference({ drugIds: ['sodium_chloride'], context, calculationMode: 'primary' });
  assert.equal(nacl.nodeResults.extracellular_sodium_load.state, '+');
  assert.equal(DRUG_MAP['sodium_chloride']?.actions.length, 1);

  const alb = runQualitativeInference({ drugIds: ['albumin'], context, calculationMode: 'primary' });
  assert.equal(alb.nodeResults.plasma_oncotic_pressure.state, '+');
  assert.equal(DRUG_MAP['albumin']?.actions.length, 1);

  assert.equal(DRUG_MAP['ferric_saccharate'], undefined);
  assert.equal(DRUG_MAP['cholecalciferol'], undefined);
  assert.equal(DRUG_MAP['multivitamin'], undefined);
  assert.equal(DRUG_MAP['intralipid'], undefined);
  assert.equal(DRUG_MAP['aminoleban'], undefined);
  assert.equal(DRUG_MAP['sodium_benzoate'], undefined);
  assert.equal(DRUG_MAP['pirfenidone'], undefined);
  assert.equal(DRUG_MAP['thiamine'], undefined);
});

test('Oxygen library: oxygen raises alveolar and arterial oxygen without drive, HIF or blood-pressure nodes', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const, copd: 'absent' as const };
  const oxy = runQualitativeInference({ drugIds: ['oxygen'], context, calculationMode: 'primary' });
  assert.equal(oxy.nodeResults.alveolar_oxygen.state, '+');
  assert.equal(oxy.nodeResults.arterial_oxygen.state, '+');
  assert.equal(oxy.nodeResults.arterial_oxygen.limitedChange, false);
  assert.equal(oxy.nodeResults.haemoglobin_oxygen_binding.state, '+');
  assert.equal(oxy.nodeResults.hypoxaemia_relief_benefit.state, '+');
  assert.equal(oxy.activeNodeIds.includes('haemoglobin_carbon_dioxide_carriage'), false);
  assert.equal(oxy.activeNodeIds.includes('hypoxic_pulmonary_vasoconstriction'), false);
  assert.equal(oxy.activeNodeIds.includes('pulmonary_shunt'), false);
  assert.equal(oxy.activeNodeIds.includes('arterial_carbon_dioxide'), false);
  assert.equal(oxy.activeNodeIds.includes('carbon_dioxide_retention_risk'), false);
  assert.equal(oxy.activeNodeIds.includes('respiratory_drive'), false);
  assert.equal(oxy.activeNodeIds.includes('hif_alpha'), false);
  assert.equal(oxy.activeNodeIds.includes('myocardial_o2'), false);
  assert.equal(oxy.activeNodeIds.includes('bp'), false);
  assert.equal(oxy.activeNodeIds.includes('pulmonary_vascular_resistance'), false);
  assert.equal(DRUG_MAP['oxygen']?.actions.length, 1);
});

test('Oxygen library: COPD plus oxygen shows carbon-dioxide carriage and shunt paths', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const, copd: 'present' as const };
  const oxy = runQualitativeInference({ drugIds: ['oxygen'], context, calculationMode: 'primary' });
  assert.equal(oxy.nodeResults.alveolar_oxygen.state, '+');
  assert.equal(oxy.nodeResults.arterial_oxygen.state, '+');
  assert.notEqual(oxy.nodeResults.arterial_oxygen.state, 'undetermined');
  assert.equal(oxy.nodeResults.arterial_oxygen.limitedChange, true);
  assert.equal(formatResultSymbol(oxy.nodeResults.arterial_oxygen.state, oxy.nodeResults.arterial_oxygen.limitedChange), '+*');
  assert.ok(oxy.nodeResults.arterial_oxygen.reasonZh.includes('limited'));
  assert.equal(oxy.nodeResults.hypoxaemia_relief_benefit.state, '+');
  assert.equal(oxy.nodeResults.haemoglobin_oxygen_binding.state, '+');
  assert.equal(oxy.nodeResults.haemoglobin_carbon_dioxide_carriage.state, '−');
  assert.equal(oxy.nodeResults.hypoxic_pulmonary_vasoconstriction.state, '−');
  assert.equal(oxy.nodeResults.pulmonary_shunt.state, '+');
  assert.equal(oxy.nodeResults.arterial_carbon_dioxide.state, '+');
  assert.equal(oxy.nodeResults.carbon_dioxide_retention_risk.state, '+');
  assert.equal(oxy.edgeResults['e-hbbind-co2carry']?.conditionStatus, 'met');
  assert.equal(oxy.edgeResults['e-hpv-shunt']?.conditionStatus, 'met');
  assert.equal(oxy.edgeResults['e-shunt-artox-limit']?.conditionStatus, 'met');
  assert.equal(oxy.edgeResults['e-shunt-artox-limit']?.edge.limitsMagnitude, true);
  assert.equal(oxy.activeNodeIds.includes('respiratory_drive'), false);
  assert.equal(oxy.activeNodeIds.includes('hif_alpha'), false);
});

test('Oxygen library: unknown COPD keeps gated paths inactive and left-out items stay absent', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const, copd: 'unknown' as const };
  const oxy = runQualitativeInference({ drugIds: ['oxygen'], context, calculationMode: 'primary' });
  assert.equal(oxy.nodeResults.arterial_oxygen.state, '+');
  assert.equal(oxy.nodeResults.arterial_oxygen.limitedChange, false);
  assert.equal(oxy.edgeResults['e-hbbind-co2carry']?.conditionStatus, 'unknown');
  assert.equal(oxy.activeNodeIds.includes('pulmonary_shunt'), false);
  assert.equal(oxy.activeNodeIds.includes('arterial_carbon_dioxide'), false);
  assert.ok(oxy.defaultsUsedZh.some((note) => note.includes('Chronic obstructive pulmonary disease')));

  const caf = runQualitativeInference({
    drugIds: ['caffeine'],
    context: { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const },
    calculationMode: 'primary',
  });
  assert.equal(caf.nodeResults.respiratory_drive.state, '+');
  assert.equal(caf.activeNodeIds.includes('alveolar_oxygen'), false);
  assert.equal(DRUG_MAP['caffeine']?.actions.length, 1);

  const ber = runQualitativeInference({
    drugIds: ['beractant'],
    context: { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const },
    calculationMode: 'primary',
  });
  assert.equal(ber.nodeResults.alveolar_surface_tension.state, '−');
  assert.equal(ber.activeNodeIds.includes('alveolar_oxygen'), false);

  const ino = runQualitativeInference({
    drugIds: ['nitric_oxide_mixture_medical'],
    context: { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const },
    calculationMode: 'primary',
  });
  assert.equal(ino.nodeResults.inhaled_nitric_oxide_activity.state, '+');
  assert.equal(ino.activeNodeIds.includes('hypoxic_pulmonary_vasoconstriction'), false);
  assert.equal(ino.activeNodeIds.includes('pulmonary_shunt'), false);

  assert.equal(DRUG_MAP['bcg_vaccine'], undefined);
  assert.equal(DRUG_MAP['naloxone']?.actions.some((action) => action.targetNodeId === 'mu_opioid_analgesia'), true);
  assert.equal(DRUG_MAP['povidone_iodine'], undefined);
  assert.equal(DRUG_MAP['lutetium_oxodotreotide'], undefined);
  assert.equal(DRUG_MAP['acetylcysteine']?.actions.some((action) => action.targetNodeId === 'hepatocyte_glutathione'), true);
  assert.equal(DRUG_MAP['atropine']?.actions.length, 1);
});

test('Magnitude-limit input keeps a directional rise and does not become mixed ?', () => {
  const driver: CausalNode = {
    id: 'limit_driver',
    name: 'Limit driver',
    abbreviation: 'LD',
    nodeClass: 'variable',
    site: 'Test',
    systems: ['respiratory'],
    sourceId: 'src-primekg',
    reviewStatus: 'verified',
    kind: 'physiology',
    descriptionZh: '測試用驅動變量。',
  };
  const limiter: CausalNode = {
    id: 'limit_factor',
    name: 'Limit factor',
    abbreviation: 'LF',
    nodeClass: 'variable',
    site: 'Test',
    systems: ['respiratory'],
    sourceId: 'src-primekg',
    reviewStatus: 'verified',
    kind: 'physiology',
    descriptionZh: '測試用幅度限制變量。',
  };
  const target: CausalNode = {
    id: 'limit_target',
    name: 'Limit target',
    abbreviation: 'LT',
    nodeClass: 'variable',
    site: 'Test',
    systems: ['respiratory'],
    sourceId: 'src-primekg',
    reviewStatus: 'verified',
    kind: 'physiology',
    descriptionZh: '測試用目標變量。',
  };
  const testDrug: DrugDefinition = {
    id: 'drug_limit_test',
    name: 'Limit Test Drug',
    abbreviation: 'LTD',
    drugClass: 'Test class',
    drugClassZh: '測試類別',
    descriptionZh: '測試幅度限制規則',
    systems: ['respiratory'],
    sourceId: 'src-primekg',
    reviewStatus: 'verified',
    actions: [
      {
        targetNodeId: 'limit_driver',
        direction: 'promote',
        verb: 'modulate',
        rawActionType: 'TEST',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-primekg',
        reviewStatus: 'verified',
        mechanismNoteZh: '提高驅動變量。',
      },
    ],
  };
  const edgesCatalog: CausalEdge[] = [
    {
      id: 'e-limit-driver-target',
      from: 'limit_driver',
      to: 'limit_target',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Test',
      sourceId: 'src-primekg',
      reviewStatus: 'verified',
      mechanismDetailZh: '驅動變量上升時，目標方向上升。',
    },
    {
      id: 'e-limit-driver-factor',
      from: 'limit_driver',
      to: 'limit_factor',
      direction: 'promote',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Test',
      sourceId: 'src-primekg',
      reviewStatus: 'verified',
      mechanismDetailZh: '驅動變量上升時，限制因子上升。',
    },
    {
      id: 'e-limit-factor-target',
      from: 'limit_factor',
      to: 'limit_target',
      direction: 'inhibit',
      verb: 'regulate',
      isFeedback: false,
      tissue: 'Test',
      sourceId: 'src-primekg',
      reviewStatus: 'verified',
      limitsMagnitude: true,
      mechanismDetailZh: '限制因子上升時，目標升幅受限，方向仍保留。',
    },
  ];

  const withLimit = runQualitativeInference({
    drugIds: [testDrug.id],
    context: { ...EMPTY_CONTEXT, volume: 'normal' },
    drugsCatalog: { [testDrug.id]: testDrug },
    nodesCatalog: [driver, limiter, target],
    edgesCatalog,
    calculationMode: 'primary',
  });
  assert.equal(withLimit.nodeResults.limit_target.state, '+');
  assert.equal(withLimit.nodeResults.limit_target.limitedChange, true);
  assert.notEqual(withLimit.nodeResults.limit_target.state, 'undetermined');

  const opposingEdges = edgesCatalog.map((edge) =>
    edge.id === 'e-limit-factor-target' ? { ...edge, limitsMagnitude: false } : edge,
  );
  const opposing = runQualitativeInference({
    drugIds: [testDrug.id],
    context: { ...EMPTY_CONTEXT, volume: 'normal' },
    drugsCatalog: { [testDrug.id]: testDrug },
    nodesCatalog: [driver, limiter, target],
    edgesCatalog: opposingEdges,
    calculationMode: 'primary',
  });
  assert.equal(opposing.nodeResults.limit_target.state, 'undetermined');
});

test('Pathway: heparin alone raises antithrombin; protamine alone does not invent a reversal direction', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const hep = runQualitativeInference({ drugIds: ['heparin'], context, calculationMode: 'primary' });
  assert.equal(hep.nodeResults.heparin_molecule.state, '+');
  assert.equal(hep.nodeResults.antithrombin.state, '+');
  assert.equal(hep.nodeResults.thrombin.state, '−');
  assert.equal(hep.nodeResults.fibrin_clot.state, '−');
  assert.equal(hep.nodeResults.bleeding_risk.state, '+');

  const prot = runQualitativeInference({ drugIds: ['protamine_sulphate'], context, calculationMode: 'primary' });
  assert.equal(prot.nodeResults.protamine_binding.state, '+');
  assert.equal(prot.nodeResults.heparin_molecule.state, '0');
  assert.equal(prot.nodeResults.antithrombin.state, '0');
  assert.notEqual(prot.nodeResults.antithrombin.state, '−');
  assert.notEqual(prot.nodeResults.antithrombin.state, '+');
  assert.equal(prot.nodeResults.bleeding_risk.state, '0');
});

test('Pathway: heparin plus protamine is inferred from heparin molecule and protamine binding', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const both = runQualitativeInference({
    drugIds: ['heparin', 'protamine_sulphate'],
    context,
    calculationMode: 'primary',
  });
  assert.equal(both.nodeResults.heparin_molecule.state, '0');
  assert.equal(both.nodeResults.antithrombin.state, '0');
  assert.notEqual(both.nodeResults.antithrombin.state, 'undetermined');
  assert.equal(both.nodeResults.thrombin.state, '0');
  assert.equal(both.nodeResults.fibrin_clot.state, '0');
  assert.equal(both.nodeResults.bleeding_risk.state, '0');
  assert.ok(both.nodeResults.heparin_molecule.reasonZh.includes('neutraliz'));
});

test('Pathway: warfarin alone lowers vitamin K factors; phytomenadione alone raises them', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const war = runQualitativeInference({ drugIds: ['warfarin'], context, calculationMode: 'primary' });
  assert.equal(war.nodeResults.vkor.state, '−');
  assert.equal(war.nodeResults.vitamin_k.state, '−');
  assert.equal(war.nodeResults.vitamin_k_factors.state, '−');
  assert.equal(war.nodeResults.bleeding_risk.state, '+');

  const phy = runQualitativeInference({ drugIds: ['phytomenadione'], context, calculationMode: 'primary' });
  assert.equal(phy.nodeResults.vitamin_k.state, '+');
  assert.equal(phy.nodeResults.vitamin_k_factors.state, '+');
  assert.equal(phy.nodeResults.fibrin_clot.state, '+');
  assert.equal(phy.nodeResults.bleeding_risk.state, '−');
  assert.equal(phy.activeNodeIds.includes('vkor'), false);
});

test('Pathway: warfarin plus phytomenadione stays undetermined when vitamin K inputs oppose', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };
  const both = runQualitativeInference({
    drugIds: ['warfarin', 'phytomenadione'],
    context,
    calculationMode: 'primary',
  });
  assert.equal(both.nodeResults.vkor.state, '−');
  assert.equal(both.nodeResults.vitamin_k.state, 'undetermined');
  assert.equal(both.nodeResults.vitamin_k_factors.state, 'undetermined');
  assert.notEqual(both.nodeResults.vitamin_k_factors.state, '0');
  assert.notEqual(both.nodeResults.vitamin_k_factors.state, '+');
  assert.equal(both.nodeResults.bleeding_risk.state, 'undetermined');
});

test('Reconnected pathway targets: caffeine, metformin, mebeverine and peppermint oil reach later physiology only through their own earlier targets', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const, diabetes: 'present' as const };

  assert.equal(DRUG_MAP['caffeine']?.actions[0]?.targetNodeId, 'adenosine_cns_respiratory');
  assert.equal(DRUG_MAP['metformin']?.actions[0]?.targetNodeId, 'mitochondrial_complex_i');
  assert.equal(DRUG_MAP['mebeverine']?.actions[0]?.targetNodeId, 'nav_gi_smooth_muscle');
  assert.equal(DRUG_MAP['peppermint_oil']?.actions[0]?.targetNodeId, 'cav12_gi');

  const caf = runQualitativeInference({ drugIds: ['caffeine'], context, calculationMode: 'primary' });
  assert.equal(caf.nodeResults.adenosine_cns_respiratory.state, '−');
  assert.equal(caf.nodeResults.respiratory_drive.state, '+');
  assert.equal(caf.nodeResults.apnoea_benefit.state, '+');

  const met = runQualitativeInference({ drugIds: ['metformin'], context, calculationMode: 'primary' });
  assert.equal(met.nodeResults.mitochondrial_complex_i.state, '−');
  assert.equal(met.nodeResults.hepatic_glucose_production.state, '−');
  assert.equal(met.nodeResults.blood_glucose.state, '−');

  const meb = runQualitativeInference({ drugIds: ['mebeverine'], context, calculationMode: 'primary' });
  assert.equal(meb.nodeResults.nav_gi_smooth_muscle.state, '−');
  assert.equal(meb.nodeResults.intestinal_smooth_muscle_tone.state, '−');
  assert.equal(meb.nodeResults.antispasmodic_benefit.state, '+');
  assert.equal(meb.activeNodeIds.includes('m3_gi'), false);

  const pep = runQualitativeInference({ drugIds: ['peppermint_oil'], context, calculationMode: 'primary' });
  assert.equal(pep.nodeResults.cav12_gi.state, '−');
  assert.equal(pep.nodeResults.intestinal_smooth_muscle_tone.state, '−');
  assert.equal(pep.nodeResults.antispasmodic_benefit.state, '+');
  assert.equal(pep.activeNodeIds.includes('m3_gi'), false);
});

test('Pathway inference does not reverse unrelated opposing drugs and stores no partner-drug ids', () => {
  const context = { ...EMPTY_CONTEXT, asthma: 'present' as const };
  const opposing = runQualitativeInference({
    drugIds: ['propranolol', 'salbutamol'],
    context,
    calculationMode: 'primary',
  });
  assert.equal(opposing.nodeResults.beta2_airway.state, 'undetermined');
  assert.equal(opposing.nodeResults.airway_tone.state, 'undetermined');
  assert.equal(opposing.nodeResults.bronchospasm_risk.state, 'undetermined');

  for (const drugId of ['heparin', 'protamine_sulphate', 'warfarin', 'phytomenadione']) {
    const action = DRUG_MAP[drugId]?.actions[0] ?? {};
    assert.equal('reversesOpposingDrugEffect' in action, false);
    assert.equal('reversalDirection' in action, false);
    assert.equal('reversesSelectedDrugIds' in action, false);
  }
  assert.equal(DRUG_MAP['heparin']?.actions[0]?.targetNodeId, 'heparin_molecule');
  assert.equal(DRUG_MAP['protamine_sulphate']?.actions[0]?.targetNodeId, 'protamine_binding');
  assert.equal(DRUG_MAP['warfarin']?.actions[0]?.targetNodeId, 'vkor');
  assert.equal(DRUG_MAP['phytomenadione']?.actions[0]?.targetNodeId, 'vitamin_k');
});

test('Metabolism v1: single clopidogrel keeps platelet inhibition through the active metabolite', () => {
  const clo = runQualitativeInference({ drugIds: ['clopidogrel'], context: EMPTY_CONTEXT, calculationMode: 'primary' });
  assert.equal(clo.nodeResults.clopidogrel_prodrug_amount.state, '+');
  assert.equal(clo.nodeResults.clopidogrel_active_metabolite.state, '+');
  assert.equal(clo.nodeResults.p2y12.state, '−');
  assert.equal(clo.nodeResults.platelet_function.state, '−');
  assert.equal(clo.activeNodeIds.includes('cyp2c19'), true);
  assert.equal(clo.activeNodeIds.includes('cyp2c19_clopidogrel_activation'), true);
  assert.equal(clo.activeNodeIds.includes('cyp2c19_oxidative_clearance'), false);
  assert.equal(clo.metabolism?.findings.some((finding) => finding.status === 'recorded'), false);
});

test('Metabolism v1: recorded clopidogrel interaction weakens antiplatelet effect without reversal', () => {
  const both = runQualitativeInference({
    drugIds: ['clopidogrel', 'omeprazole'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  assert.equal(both.nodeResults.p2y12.state, '−');
  assert.equal(both.nodeResults.platelet_function.state, '−');
  assert.notEqual(both.nodeResults.p2y12.state, '+');
  assert.equal(both.nodeResults.hk_atpase.state, '−');
  const finding = both.metabolism?.findings.find((item) => item.recordId === 'ddi-omeprazole-clopidogrel-cyp2c19');
  assert.ok(finding);
  assert.equal(finding?.status, 'recorded');
  assert.equal(finding?.comparison, 'weaker');
  assert.equal(finding?.enteredMainGraph, true);
  assert.equal(both.metabolism?.nodeMarkers.p2y12?.marker, 'weaker');
  assert.match(both.metabolism?.nodeMarkers.p2y12?.labelZh ?? '', /Weaker/);
  assert.equal(both.nodeResults.gi_bleeding_risk.state, 'undetermined');
  assert.equal(both.metabolism?.nodeMarkers.gi_bleeding_risk?.marker, 'unknown');
});

test('Metabolism v1: lamotrigine exposure can be shown while seizure results stay unchanged', () => {
  const ltg = runQualitativeInference({ drugIds: ['lamotrigine'], context: EMPTY_CONTEXT, calculationMode: 'primary' });
  assert.equal(ltg.nodeResults.lamotrigine_exposure.state, '+');
  assert.equal(ltg.activeNodeIds.includes('ugt'), true);
  assert.equal(ltg.activeNodeIds.includes('ugt_glucuronidation'), true);
  assert.equal(ltg.activeNodeIds.includes('renal_excretion'), true);
  assert.equal(ltg.activeNodeIds.includes('seizure_drive'), false);
  assert.equal(ltg.nodeResults.seizure_drive.state, '0');

  const vpaAlone = runQualitativeInference({ drugIds: ['valproate_sodium'], context: EMPTY_CONTEXT, calculationMode: 'primary' });
  const pair = runQualitativeInference({
    drugIds: ['lamotrigine', 'valproate_sodium'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  assert.equal(pair.nodeResults.valproate_cellular_action.state, vpaAlone.nodeResults.valproate_cellular_action.state);
  assert.equal(pair.nodeResults.seizure_drive.state, vpaAlone.nodeResults.seizure_drive.state);
  assert.equal(pair.nodeResults.lamotrigine_exposure.state, '+');
  const finding = pair.metabolism?.findings.find((item) => item.recordId === 'ddi-valproate-lamotrigine-exposure');
  assert.ok(finding);
  assert.equal(finding?.enteredMainGraph, false);
  assert.equal(finding?.status, 'unconfirmed');
  assert.match(finding?.statusSentenceZh ?? '', /unconfirmed/i);
});

test('Metabolism v1: missing pair record is unrecorded, not no interaction', () => {
  const pair = runQualitativeInference({
    drugIds: ['clopidogrel', 'pantoprazole'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  const finding = pair.metabolism?.findings.find((item) => item.status === 'unrecorded');
  assert.ok(finding);
  assert.match(finding?.statusSentenceZh ?? '', /Unrecorded does not equal no interaction|Unrecorded does not mean there is no interaction/);
  assert.equal(pair.nodeResults.p2y12.state, '−');
  assert.equal(pair.nodeResults.hk_atpase.state, '−');
});

test('Metabolism v1: unrelated paths stay unchanged and interactions-off keeps perpetrator own action', () => {
  const aspirin = runQualitativeInference({ drugIds: ['aspirin'], context: EMPTY_CONTEXT, calculationMode: 'primary' });
  const mixed = runQualitativeInference({
    drugIds: ['aspirin', 'omeprazole'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  assert.equal(mixed.nodeResults.platelet_function.state, aspirin.nodeResults.platelet_function.state);
  const omeprazoleAlone = runQualitativeInference({ drugIds: ['omeprazole'], context: EMPTY_CONTEXT, calculationMode: 'primary' });
  assert.equal(omeprazoleAlone.activeNodeIds.includes('cyp2c19'), true);
  assert.equal(omeprazoleAlone.activeNodeIds.includes('cyp2c19_oxidative_clearance'), true);
  assert.equal(omeprazoleAlone.activeNodeIds.includes('cyp2c19_clopidogrel_activation'), false);
  assert.equal(omeprazoleAlone.activeNodeIds.includes('p2y12'), false);
  const digoxinFull = runQualitativeInference({ drugIds: ['digoxin'], context: EMPTY_CONTEXT, calculationMode: 'full' });
  assert.equal(digoxinFull.activeNodeIds.includes('apixaban_exposure'), false);

  const withoutLayer = runQualitativeInference({
    drugIds: ['clopidogrel', 'omeprazole'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
    includeMetabolismInteractions: false,
  });
  assert.equal(withoutLayer.nodeResults.hk_atpase.state, '−');
  assert.equal(withoutLayer.nodeResults.cyp2c19.state, '0');
  assert.equal(withoutLayer.nodeResults.p2y12.state, '−');
});

test('Metabolism v1: opposing inhibitor and inducer signals stay unknown', () => {
  const nodes: CausalNode[] = [
    {
      id: 'enz_x',
      name: 'Enzyme X',
      abbreviation: 'EX',
      nodeClass: 'enzyme',
      site: 'Liver',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'mechanism',
      descriptionZh: '測試酶',
    },
    {
      id: 'step_x',
      name: 'Clearance step X',
      abbreviation: 'SX',
      nodeClass: 'process',
      site: 'Liver',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'mechanism',
      columnRole: 'mediator_receptor',
      conflictRule: 'clearance-step',
      descriptionZh: '測試清除步驟',
    },
    {
      id: 'expose_x',
      name: 'Exposure X',
      abbreviation: 'PX',
      nodeClass: 'variable',
      site: 'Systemic',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'physiology',
      columnRole: 'physiology',
      descriptionZh: '測試暴露',
    },
  ];
  const edges: CausalEdge[] = [
    {
      id: 'e-enz-step',
      from: 'enz_x',
      to: 'step_x',
      direction: 'promote',
      verb: 'clear',
      isFeedback: false,
      tissue: 'Liver',
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      reactionRole: 'enzyme',
      mechanismDetailZh: '酶支持清除步驟。',
    },
    {
      id: 'e-step-expose',
      from: 'step_x',
      to: 'expose_x',
      direction: 'inhibit',
      verb: 'clear',
      isFeedback: true,
      tissue: 'Liver',
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      mechanismDetailZh: '清除步驟降低暴露。',
    },
  ];
  const drugs: Record<string, DrugDefinition> = {
    victim: {
      id: 'victim',
      name: 'Victim',
      abbreviation: 'VIC',
      drugClass: 'Test',
      drugClassZh: '測試',
      descriptionZh: '測試底物',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      actions: [{
        targetNodeId: 'expose_x',
        direction: 'promote',
        verb: 'modulate',
        rawActionType: 'EXPOSURE',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-katzung-14-metabolism',
        reviewStatus: 'unverified',
        mechanismNoteZh: '提高自身暴露。',
      }],
    },
    inhibitor: {
      id: 'inhibitor',
      name: 'Inhibitor',
      abbreviation: 'INH',
      drugClass: 'Test',
      drugClassZh: '測試',
      descriptionZh: '測試抑制',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      actions: [{
        targetNodeId: 'enz_x',
        direction: 'inhibit',
        verb: 'inhibit',
        rawActionType: 'INHIBITOR',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-katzung-14-metabolism',
        reviewStatus: 'unverified',
        mechanismNoteZh: '抑制測試酶。',
      }],
    },
    inducer: {
      id: 'inducer',
      name: 'Inducer',
      abbreviation: 'IND',
      drugClass: 'Test',
      drugClassZh: '測試',
      descriptionZh: '測試誘導',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      actions: [{
        targetNodeId: 'enz_x',
        direction: 'promote',
        verb: 'modulate',
        rawActionType: 'INDUCER',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-katzung-14-metabolism',
        reviewStatus: 'unverified',
        mechanismNoteZh: '誘導測試酶。',
      }],
    },
  };
  const paths = [
    {
      id: 'p-victim',
      drugId: 'victim',
      parentName: 'Victim',
      processKind: 'cyp' as const,
      enzymeOrProcessId: 'enz_x',
      role: 'substrate' as const,
      reactionKind: 'clearance' as const,
      isProdrug: false,
      metabolites: [],
      exposureNodeId: 'expose_x',
      stepNodeId: 'step_x',
      sourceId: 'src-katzung-14-metabolism',
      evidenceType: 'test',
      reviewStatus: 'unverified' as const,
      limitsZh: '測試',
      uncertaintyNoteZh: '測試',
    },
    {
      id: 'p-inh',
      drugId: 'inhibitor',
      parentName: 'Inhibitor',
      processKind: 'cyp' as const,
      enzymeOrProcessId: 'enz_x',
      role: 'inhibitor' as const,
      reactionKind: 'unknown' as const,
      isProdrug: false,
      metabolites: [],
      exposureNodeId: 'expose_x',
      sourceId: 'src-katzung-14-metabolism',
      evidenceType: 'test',
      reviewStatus: 'unverified' as const,
      limitsZh: '測試',
      uncertaintyNoteZh: '測試',
    },
    {
      id: 'p-ind',
      drugId: 'inducer',
      parentName: 'Inducer',
      processKind: 'cyp' as const,
      enzymeOrProcessId: 'enz_x',
      role: 'inducer' as const,
      reactionKind: 'unknown' as const,
      isProdrug: false,
      metabolites: [],
      exposureNodeId: 'expose_x',
      sourceId: 'src-katzung-14-metabolism',
      evidenceType: 'test',
      reviewStatus: 'unverified' as const,
      limitsZh: '測試',
      uncertaintyNoteZh: '測試',
    },
  ];
  const result = runQualitativeInference({
    drugIds: ['victim', 'inhibitor', 'inducer'],
    context: EMPTY_CONTEXT,
    calculationMode: 'full',
    drugsCatalog: drugs,
    nodesCatalog: nodes,
    edgesCatalog: edges,
    metabolismPaths: paths,
    ddiRecords: [],
  });
  assert.equal(result.nodeResults.enz_x.state, 'undetermined');
  assert.equal(result.nodeResults.step_x.state, 'undetermined');
  const finding = result.metabolism?.findings.find((item) => item.affectedDrugId === 'victim');
  assert.ok(finding);
  assert.equal(finding?.comparison, 'unknown');
});

test('Metabolism v1 export includes qualitative DDI block', () => {
  const result = runQualitativeInference({
    drugIds: ['clopidogrel', 'omeprazole'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  const tab: WorkspaceTab = {
    id: 'ddi-export',
    label: 'DDI export',
    drugIds: ['clopidogrel', 'omeprazole'],
    context: EMPTY_CONTEXT,
    selectedEndpointId: 'all',
    selectedSystemFilter: 'all',
    searchQuery: '',
    showSecondaryEndpoints: true,
    hiddenNodeIds: [],
    isolatedBranchIds: [],
  };
  const layout = buildOrthogonalLayout({
    nodes: result.activeNodeIds.map((id) => resolveNodeDefinition(id)!).filter(Boolean),
    edges: result.activeEdgeIds.map((id) => result.edgeResults[id].edge),
  });
  const bundle = buildExportBundle(tab, result, layout);
  assert.equal(bundle.schemaVersion, '1.1');
  assert.equal(bundle.metabolismDdi?.qualitativeOnly, true);
  assert.ok((bundle.metabolismDdi?.findings.length ?? 0) > 0);
  assert.match(bundle.disclaimerZh, /qualitative/);
});

test('Compact main graph hides metabolism process nodes without changing inference', () => {
  const clo = runQualitativeInference({ drugIds: ['clopidogrel'], context: EMPTY_CONTEXT, calculationMode: 'primary' });
  assert.equal(clo.activeNodeIds.includes('cyp2c19_clopidogrel_activation'), true);
  assert.equal(clo.activeNodeIds.includes('clopidogrel_active_metabolite'), true);
  assert.equal(clo.nodeResults.p2y12.state, '−');
  const compact = projectCompactMainGraph({
    inference: clo,
    visibleNodeIds: clo.activeNodeIds,
    visibleEdgeIds: clo.activeEdgeIds,
    drugIds: ['clopidogrel'],
  });
  assert.equal(compact.visibleNodeIds.includes('cyp2c19_clopidogrel_activation'), false);
  assert.equal(compact.visibleNodeIds.includes('clopidogrel_prodrug_amount'), false);
  assert.equal(compact.visibleNodeIds.includes('clopidogrel_active_metabolite'), true);
  assert.equal(compact.visibleNodeIds.includes('cyp2c19'), true);
  assert.equal(compact.visibleNodeIds.includes('p2y12'), true);
  assert.equal(compact.visibleEdges.some((edge) => edge.id === 'e-clop-active-p2y12'), true);
  assert.equal(compact.visibleEdges.some((edge) => edge.from === 'drug:clopidogrel' && edge.to === 'cyp2c19'), true);
  assert.equal(compact.visibleEdges.some((edge) => edge.from === 'cyp2c19' && edge.to === 'clopidogrel_active_metabolite'), true);
  assert.equal(compact.visibleEdges.some((edge) => edge.from === 'clopidogrel_active_metabolite' && edge.to === 'p2y12'), true);
  assert.equal(compact.visibleEdges.some((edge) => edge.from === 'clopidogrel_active_metabolite' && edge.to === 'cyp2c19'), false);
  assert.equal(compact.displayLayerByNodeId.cyp2c19, 0);
  assert.equal(compact.displayLayerByNodeId['drug:clopidogrel'], 1);
  assert.equal(compact.displayLayerByNodeId.clopidogrel_active_metabolite, 1);
  assert.equal(compact.displayLayerByNodeId.p2y12, 2);
  assert.equal(compact.nodeNotes.cyp2c19?.extraLines.join(' ') ?? '', '');
  const card = compact.compactCards['drug:clopidogrel'];
  assert.ok(card);
  assert.doesNotMatch(card.extraLines.join(' '), /前藥|下層|經此活化/);
  assert.equal(card.metaboliteLines.length, 1);
  assert.equal(compact.displayGroups['drug:clopidogrel']?.sectionLabel, 'Prodrug');
  assert.equal(compact.displayGroups.clopidogrel_active_metabolite?.sectionLabel, 'Active metabolite');
  assert.equal(
    compact.displayGroups['drug:clopidogrel']?.groupKey,
    compact.displayGroups.clopidogrel_active_metabolite?.groupKey,
  );

  const both = runQualitativeInference({
    drugIds: ['clopidogrel', 'omeprazole'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  assert.equal(both.activeNodeIds.includes('cyp2c19_oxidative_clearance'), true);
  assert.equal(both.nodeResults.hk_atpase.state, '−');
  assert.equal(both.nodeResults.p2y12.state, '−');
  const compactBoth = projectCompactMainGraph({
    inference: both,
    visibleNodeIds: both.activeNodeIds,
    visibleEdgeIds: both.activeEdgeIds,
    drugIds: ['clopidogrel', 'omeprazole'],
  });
  assert.equal(compactBoth.visibleNodeIds.includes('cyp2c19_oxidative_clearance'), false);
  assert.equal(compactBoth.visibleNodeIds.includes('cyp2c19_clopidogrel_activation'), false);
  assert.equal(compactBoth.visibleNodeIds.includes('omeprazole_exposure'), false);
  assert.equal(compactBoth.visibleNodeIds.includes('hk_atpase'), true);
  assert.equal(compactBoth.visibleNodeIds.includes('cyp2c19'), true);
  assert.equal(compactBoth.visibleEdges.some((edge) => edge.id === 'e-clop-active-p2y12'), true);
  assert.equal(
    compactBoth.visibleEdges.some((edge) => edge.from === 'drug:omeprazole' && edge.to === 'hk_atpase'),
    true,
  );
  assert.equal(compactBoth.visibleEdges.some((edge) => edge.from === 'drug:omeprazole' && edge.to === 'cyp2c19' && edge.displayLabel === 'inhibit'), true);
  assert.equal(compactBoth.visibleEdges.some((edge) => edge.from === 'drug:omeprazole' && edge.to === 'cyp2c19' && edge.displayLabel === 'substrate · clearance'), true);
  assert.equal(compactBoth.nodeNotes.cyp2c19?.extraLines.join(' ') ?? '', '');
  assert.doesNotMatch(compactBoth.compactCards['drug:clopidogrel']?.extraLines.join(' ') ?? '', /DDI /);
  const finding = both.metabolism?.findings.find((item) => item.recordId === 'ddi-omeprazole-clopidogrel-cyp2c19');
  assert.ok(finding);
  const detail = buildDdiDetailView(finding!, { inference: both });
  assert.equal(detail.mechanismStepsZh.length, 0);
  assert.equal(detail.processNotesZh.length, 0);
  assert.ok(detail.limitsZh || detail.uncertaintyZh || detail.sourceTitles.length > 0);
  assert.doesNotMatch(detail.titleZh, /DDI|weaker|stronger|similar|unknown/);
  assert.equal(compactBoth.compactCards['drug:clopidogrel']?.extraLines.some((line) => line.startsWith('DDI ')), false);
  assert.equal(Object.values(compactBoth.compactCards).some((card) => card.extraLines.some((line) => /DDI (stronger|weaker|similar|unknown)/.test(line))), false);

  const ltg = runQualitativeInference({ drugIds: ['lamotrigine'], context: EMPTY_CONTEXT, calculationMode: 'primary' });
  const compactLtg = projectCompactMainGraph({
    inference: ltg,
    visibleNodeIds: ltg.activeNodeIds,
    visibleEdgeIds: ltg.activeEdgeIds,
    drugIds: ['lamotrigine'],
  });
  assert.equal(ltg.activeNodeIds.includes('ugt_glucuronidation'), true);
  assert.equal(compactLtg.visibleNodeIds.includes('ugt_glucuronidation'), false);
  assert.equal(compactLtg.visibleNodeIds.includes('ugt'), true);
  assert.equal(compactLtg.visibleNodeIds.includes('lamotrigine_exposure'), false);
  assert.match(compactLtg.compactCards['drug:lamotrigine']?.extraLines.join(' ') ?? '', /Parent exposure/);
  assert.equal(compactLtg.visibleEdges.some((edge) => edge.from === 'drug:lamotrigine' && edge.to === 'ugt'), true);
  const pair = runQualitativeInference({
    drugIds: ['lamotrigine', 'valproate_sodium'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  const unconfirmed = pair.metabolism?.findings.find((item) => item.recordId === 'ddi-valproate-lamotrigine-exposure');
  assert.equal(unconfirmed?.status, 'unconfirmed');
  assert.equal(unconfirmed?.enteredMainGraph, false);
});

test('Compact card lists multiple active metabolites separately', () => {
  const nodes: CausalNode[] = [
    {
      id: 'target_a',
      name: 'Target A',
      abbreviation: 'TA',
      nodeClass: 'gpcr',
      site: 'Test',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'mechanism',
      descriptionZh: '測試標的 A',
    },
    {
      id: 'target_b',
      name: 'Target B',
      abbreviation: 'TB',
      nodeClass: 'gpcr',
      site: 'Test',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'mechanism',
      descriptionZh: '測試標的 B',
    },
    {
      id: 'pro_amount',
      name: 'Prodrug amount',
      abbreviation: 'PA',
      nodeClass: 'variable',
      site: 'Systemic',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'physiology',
      columnRole: 'physiology',
      descriptionZh: '前藥量',
    },
    {
      id: 'met_a',
      name: 'Active metabolite A',
      abbreviation: 'MA',
      nodeClass: 'variable',
      site: 'Systemic',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'physiology',
      columnRole: 'physiology',
      descriptionZh: '活性代謝物 A',
    },
    {
      id: 'met_b',
      name: 'Active metabolite B',
      abbreviation: 'MB',
      nodeClass: 'variable',
      site: 'Systemic',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'physiology',
      columnRole: 'physiology',
      descriptionZh: '活性代謝物 B',
    },
    {
      id: 'step_act',
      name: 'Activation step',
      abbreviation: 'ACT',
      nodeClass: 'process',
      site: 'Liver',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'mechanism',
      columnRole: 'mediator_receptor',
      conflictRule: 'activation-step',
      descriptionZh: '活化步驟',
    },
    {
      id: 'enz_act',
      name: 'Enzyme Act',
      abbreviation: 'EA',
      nodeClass: 'enzyme',
      site: 'Liver',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      kind: 'mechanism',
      descriptionZh: '活化酶',
    },
  ];
  const edges: CausalEdge[] = [
    {
      id: 'e-step-a',
      from: 'step_act',
      to: 'met_a',
      direction: 'promote',
      verb: 'convert',
      isFeedback: false,
      tissue: 'Liver',
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      mechanismDetailZh: '生成 A',
    },
    {
      id: 'e-step-b',
      from: 'step_act',
      to: 'met_b',
      direction: 'promote',
      verb: 'convert',
      isFeedback: false,
      tissue: 'Liver',
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      mechanismDetailZh: '生成 B',
    },
    {
      id: 'e-a-ta',
      from: 'met_a',
      to: 'target_a',
      direction: 'inhibit',
      verb: 'antagonise',
      isFeedback: false,
      tissue: 'Test',
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      mechanismDetailZh: 'A 作用於 A 標的',
    },
    {
      id: 'e-b-tb',
      from: 'met_b',
      to: 'target_b',
      direction: 'inhibit',
      verb: 'antagonise',
      isFeedback: false,
      tissue: 'Test',
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      mechanismDetailZh: 'B 作用於 B 標的',
    },
    {
      id: 'e-enz-step',
      from: 'enz_act',
      to: 'step_act',
      direction: 'promote',
      verb: 'activate',
      isFeedback: false,
      tissue: 'Liver',
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      reactionRole: 'enzyme',
      mechanismDetailZh: '酶支持活化',
    },
  ];
  const drugs: Record<string, DrugDefinition> = {
    dual_prodrug: {
      id: 'dual_prodrug',
      name: 'Dual prodrug',
      abbreviation: 'DP',
      drugClass: 'Test',
      drugClassZh: '測試',
      descriptionZh: '測試前藥',
      systems: ['metabolic'],
      sourceId: 'src-katzung-14-metabolism',
      reviewStatus: 'unverified',
      actions: [{
        targetNodeId: 'pro_amount',
        direction: 'promote',
        verb: 'modulate',
        rawActionType: 'PRODRUG EXPOSURE',
        sourceDatabase: 'Curated Literature',
        sourceId: 'src-katzung-14-metabolism',
        reviewStatus: 'unverified',
        mechanismNoteZh: '提高前藥量。',
      }],
    },
  };
  const paths: MetabolismPath[] = [{
    id: 'mp-dual',
    drugId: 'dual_prodrug',
    parentName: 'Dual prodrug',
    processKind: 'cyp',
    enzymeOrProcessId: 'enz_act',
    role: 'substrate',
    reactionKind: 'activation',
    isProdrug: true,
    metabolites: [
      { name: 'Active metabolite A', activity: 'active', nodeId: 'met_a' },
      { name: 'Active metabolite B', activity: 'active', nodeId: 'met_b' },
    ],
    exposureNodeId: 'pro_amount',
    stepNodeId: 'step_act',
    sourceId: 'src-katzung-14-metabolism',
    evidenceType: 'test',
    reviewStatus: 'unverified',
    limitsZh: '測試',
    uncertaintyNoteZh: '測試',
  }];
  const result = runQualitativeInference({
    drugIds: ['dual_prodrug'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
    drugsCatalog: drugs,
    nodesCatalog: nodes,
    edgesCatalog: edges,
    metabolismPaths: paths,
    ddiRecords: [],
  });
  const compact = projectCompactMainGraph({
    inference: result,
    visibleNodeIds: result.activeNodeIds,
    visibleEdgeIds: result.activeEdgeIds,
    drugIds: ['dual_prodrug'],
    drugsCatalog: drugs,
    nodesById: Object.fromEntries(nodes.map((node) => [node.id, node])),
    paths,
  });
  const card = compact.compactCards['drug:dual_prodrug'];
  assert.doesNotMatch(card?.extraLines.join(' ') ?? '', /下層/);
  assert.equal(card?.metaboliteLines.length, 2);
  assert.equal(card?.metaboliteLines[0]?.targetNodeIds.includes('target_a'), true);
  assert.equal(card?.metaboliteLines[1]?.targetNodeIds.includes('target_b'), true);
  assert.equal(compact.visibleEdges.some((edge) => edge.to === 'target_a'), true);
  assert.equal(compact.visibleEdges.some((edge) => edge.to === 'target_b'), true);
  assert.equal(compact.visibleNodeIds.includes('met_a'), true);
  assert.equal(compact.visibleNodeIds.includes('met_b'), true);
  assert.equal(compact.displayLayerByNodeId.met_a, 1);
  assert.equal(compact.displayLayerByNodeId.met_b, 1);
});

test('Column 0 metabolism display keeps substrate edges and hides interactions when the toggle is off', () => {
  const ome = runQualitativeInference({ drugIds: ['omeprazole'], context: EMPTY_CONTEXT, calculationMode: 'primary' });
  const compactOme = projectCompactMainGraph({
    inference: ome,
    visibleNodeIds: ome.activeNodeIds,
    visibleEdgeIds: ome.activeEdgeIds,
    drugIds: ['omeprazole'],
  });
  assert.equal(compactOme.visibleNodeIds.includes('cyp2c19'), true);
  assert.equal(compactOme.nodeNotes.cyp2c19?.extraLines.join(' ') ?? '', '');

  const off = runQualitativeInference({
    drugIds: ['clopidogrel', 'omeprazole'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
    includeMetabolismInteractions: false,
  });
  const compactOff = projectCompactMainGraph({
    inference: off,
    visibleNodeIds: off.activeNodeIds,
    visibleEdgeIds: off.activeEdgeIds,
    drugIds: ['clopidogrel', 'omeprazole'],
  });
  assert.equal(compactOff.visibleNodeIds.includes('cyp2c19'), true);
  assert.equal(compactOff.visibleEdges.some((edge) => edge.from === 'drug:clopidogrel' && edge.to === 'cyp2c19'), true);
  assert.equal(compactOff.visibleEdges.some((edge) => edge.from === 'drug:omeprazole' && edge.to === 'cyp2c19' && edge.displayLabel === 'substrate · clearance'), true);
  assert.equal(compactOff.visibleEdges.some((edge) => edge.displayLabel === 'inhibit'), false);
  assert.equal(compactOff.compactCards['drug:clopidogrel']?.extraLines.some((line) => line.startsWith('DDI ')) ?? false, false);
  assert.doesNotMatch(compactOff.nodeNotes.cyp2c19?.extraLines.join(' ') ?? '', /inhibit|抑制/);

  const api = runQualitativeInference({ drugIds: ['apixaban'], context: EMPTY_CONTEXT, calculationMode: 'primary' });
  const compactApi = projectCompactMainGraph({
    inference: api,
    visibleNodeIds: api.activeNodeIds,
    visibleEdgeIds: api.activeEdgeIds,
    drugIds: ['apixaban'],
  });
  assert.equal(compactApi.visibleNodeIds.includes('cyp3a4'), true);
  assert.equal(compactApi.visibleNodeIds.includes('p_gp'), true);
  assert.equal(compactApi.visibleNodeIds.includes('bcrp'), true);
  assert.equal(compactApi.visibleNodeIds.includes('renal_excretion'), true);
  assert.equal(compactApi.nodeNotes.cyp3a4?.processKind, 'cyp');
  assert.equal(compactApi.nodeNotes.p_gp?.processKind, 'transporter');
  assert.equal(compactApi.nodeNotes.renal_excretion?.processKind, 'renal');
  assert.notEqual(compactApi.nodeColors.cyp3a4?.borderHex, compactApi.nodeColors.p_gp?.borderHex);
  assert.equal(compactApi.visibleEdges.some((edge) => edge.from === 'drug:apixaban' && edge.to === 'factor_xa'), true);
  const apiNodes = compactApi.visibleNodeIds
    .map((id) => resolveNodeDefinition(id))
    .filter((node): node is NonNullable<typeof node> => Boolean(node));
  const apiLayout = buildOrthogonalLayout({
    nodes: apiNodes,
    edges: compactApi.visibleEdges,
    extraLineCounts: compactApi.extraLineCounts,
    displayLayerByNodeId: compactApi.displayLayerByNodeId,
    deckPairs: compactApi.deckPairs,
    leftwardEdgeIds: compactApi.leftwardEdgeIds,
    displayGroups: compactApi.displayGroups,
  });
  assert.equal(apiLayout.validationIssues.length, 0, apiLayout.validationIssues.join('; '));
  const apiLabels = apiLayout.edges
    .filter((edge) => compactApi.leftwardEdgeIds.includes(edge.edgeId) && edge.labelPoint)
    .map((edge) => edge.labelPoint!);
  for (let i = 0; i < apiLabels.length; i++) {
    for (let j = i + 1; j < apiLabels.length; j++) {
      assert.ok(
        Math.abs(apiLabels[i].y - apiLabels[j].y) >= 16 || Math.abs(apiLabels[i].x - apiLabels[j].x) >= 80,
        'Apixaban metabolism labels should not stack on the same crowded run',
      );
    }
  }

  const pair = runQualitativeInference({
    drugIds: ['lamotrigine', 'valproate_sodium'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  const compactPair = projectCompactMainGraph({
    inference: pair,
    visibleNodeIds: pair.activeNodeIds,
    visibleEdgeIds: pair.activeEdgeIds,
    drugIds: ['lamotrigine', 'valproate_sodium'],
  });
  assert.equal(compactPair.visibleEdges.some((edge) => edge.from === 'drug:valproate_sodium' && edge.to === 'ugt'), false);
  assert.equal(compactPair.visibleEdges.some((edge) => edge.displayLabel === 'induce'), false);

  const omeLayoutInference = runQualitativeInference({
    drugIds: ['omeprazole'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  const omeCompact = projectCompactMainGraph({
    inference: omeLayoutInference,
    visibleNodeIds: omeLayoutInference.activeNodeIds,
    visibleEdgeIds: omeLayoutInference.activeEdgeIds,
    drugIds: ['omeprazole'],
  });
  const omeNodes = omeCompact.visibleNodeIds
    .map((id) => resolveNodeDefinition(id))
    .filter((node): node is NonNullable<typeof node> => Boolean(node));
  const omeLayout = buildOrthogonalLayout({
    nodes: omeNodes,
    edges: omeCompact.visibleEdges,
    extraLineCounts: omeCompact.extraLineCounts,
    displayLayerByNodeId: omeCompact.displayLayerByNodeId,
    deckPairs: omeCompact.deckPairs,
    leftwardEdgeIds: omeCompact.leftwardEdgeIds,
    displayGroups: omeCompact.displayGroups,
  });
  const omeDrugBox = omeLayout.boxes.find((box) => box.members.some((member) => member.nodeId === 'drug:omeprazole'));
  const omeEnzymeBox = omeLayout.boxes.find((box) => box.members.some((member) => member.nodeId === 'cyp2c19'));
  assert.ok(omeDrugBox && omeEnzymeBox);
  assert.ok(Math.abs((omeEnzymeBox!.y + omeEnzymeBox!.height / 2) - (omeDrugBox!.y + omeDrugBox!.height / 2)) < 80);

  const pairInference = runQualitativeInference({
    drugIds: ['clopidogrel', 'omeprazole'],
    context: EMPTY_CONTEXT,
    calculationMode: 'primary',
  });
  const pairCompact = projectCompactMainGraph({
    inference: pairInference,
    visibleNodeIds: pairInference.activeNodeIds,
    visibleEdgeIds: pairInference.activeEdgeIds,
    drugIds: ['clopidogrel', 'omeprazole'],
  });
  const pairNodes = pairCompact.visibleNodeIds
    .map((id) => resolveNodeDefinition(id))
    .filter((node): node is NonNullable<typeof node> => Boolean(node));
  const pairLayout = buildOrthogonalLayout({
    nodes: pairNodes,
    edges: pairCompact.visibleEdges,
    extraLineCounts: pairCompact.extraLineCounts,
    displayLayerByNodeId: pairCompact.displayLayerByNodeId,
    deckPairs: pairCompact.deckPairs,
    leftwardEdgeIds: pairCompact.leftwardEdgeIds,
    displayGroups: pairCompact.displayGroups,
  });
  const pairDrugBox = pairLayout.boxes.find((box) => box.members.some((member) => member.nodeId === 'drug:clopidogrel'));
  const pairMetaboliteMember = pairDrugBox?.members.find((member) => member.nodeId === 'clopidogrel_active_metabolite');
  const pairTargetBox = pairLayout.boxes.find((box) => box.members.some((member) => member.nodeId === 'p2y12'));
  const pairAcidBox = pairLayout.boxes.find((box) => box.members.some((member) => member.nodeId === 'hk_atpase'));
  assert.ok(pairDrugBox && pairMetaboliteMember && pairTargetBox && pairAcidBox);
  assert.equal(pairDrugBox!.isGroup, true);
  assert.equal(pairDrugBox!.title, 'Clopidogrel');
  assert.equal(pairDrugBox!.members[0]?.sectionLabel, 'Prodrug');
  assert.equal(pairMetaboliteMember!.sectionLabel, 'Active metabolite');
  const pairDrugMember = pairDrugBox!.members.find((member) => member.nodeId === 'drug:clopidogrel');
  assert.ok(pairDrugMember);
  assert.equal(
    pairDrugMember!.yOffset,
    computeDrugIdentityGroupHeaderHeight(
      'Clopidogrel',
      pairDrugMember!.node,
      pairCompact.extraLineCounts['drug:clopidogrel'] ?? 0,
    ),
  );
  assert.equal(
    pairLayout.boxes.some((box) => !box.isGroup && box.members.some((member) => member.nodeId === 'clopidogrel_active_metabolite')),
    false,
  );
  assert.equal(pairTargetBox!.layer, 2);
  const metaboliteCenterY = pairDrugBox!.y + pairMetaboliteMember!.yOffset + pairMetaboliteMember!.height / 2;
  assert.ok(Math.abs((pairTargetBox!.y + pairTargetBox!.height / 2) - metaboliteCenterY) < 48);
  const pairOmeprazoleBox = pairLayout.boxes.find((box) => box.members.some((member) => member.nodeId === 'drug:omeprazole'));
  assert.ok(pairOmeprazoleBox);
  assert.ok(
    Math.abs((pairAcidBox!.y + pairAcidBox!.height / 2) - (pairOmeprazoleBox!.y + pairOmeprazoleBox!.height / 2)) < 80,
  );
});

test('Haemostasis pathway: anticoagulant and antiplatelet drugs reach the expanded cascade nodes', () => {
  const context = { ...EMPTY_CONTEXT, volume: 'normal' as const, baroreflex: 'normal' as const };

  const war = runQualitativeInference({ drugIds: ['warfarin'], context, calculationMode: 'primary' });
  for (const nodeId of ['factor_vii', 'factor_viia', 'factor_ix_pool', 'factor_ixa', 'factor_x', 'factor_xa', 'prothrombin', 'thrombin', 'fibrinogen', 'fibrin', 'factor_xiii_pool', 'fibrin_crosslink', 'arterial_thrombus_formation', 'par1_receptor', 'platelet_gpiib_iiia', 'platelet_aggregation']) {
    assert.equal(war.activeNodeIds.includes(nodeId), true, `warfarin should reach ${nodeId}`);
  }
  assert.equal(war.nodeResults.fibrin_clot.state, '−');
  assert.equal(war.nodeResults.arterial_thrombus_formation.state, '−');

  const api = runQualitativeInference({ drugIds: ['apixaban'], context, calculationMode: 'primary' });
  for (const nodeId of ['prothrombin', 'thrombin', 'fibrinogen', 'fibrin', 'factor_xiii_pool', 'arterial_thrombus_formation', 'par1_receptor', 'platelet_aggregation']) {
    assert.equal(api.activeNodeIds.includes(nodeId), true, `apixaban should reach ${nodeId}`);
  }
  assert.equal(api.nodeResults.thrombin.state, '−');

  const dab = runQualitativeInference({ drugIds: ['dabigatran'], context, calculationMode: 'primary' });
  for (const nodeId of ['fibrinogen', 'fibrin', 'factor_xiii_pool', 'fibrin_crosslink', 'arterial_thrombus_formation', 'par1_receptor', 'platelet_gpiib_iiia', 'platelet_aggregation']) {
    assert.equal(dab.activeNodeIds.includes(nodeId), true, `dabigatran should reach ${nodeId}`);
  }
  assert.equal(dab.nodeResults.fibrin_clot.state, '−');

  const hep = runQualitativeInference({ drugIds: ['heparin'], context, calculationMode: 'primary' });
  for (const nodeId of ['factor_xa', 'prothrombin', 'thrombin', 'fibrinogen', 'fibrin', 'arterial_thrombus_formation']) {
    assert.equal(hep.activeNodeIds.includes(nodeId), true, `heparin should reach ${nodeId}`);
  }
  assert.equal(hep.nodeResults.thrombin.state, '−');

  const asa = runQualitativeInference({ drugIds: ['aspirin'], context, calculationMode: 'primary' });
  for (const nodeId of ['txa2', 'txa2_receptor', 'platelet_activation', 'platelet_granule_secretion', 'platelet_adp', 'platelet_gpiib_iiia', 'fibrinogen_binding', 'platelet_aggregation', 'arterial_thrombus_formation']) {
    assert.equal(asa.activeNodeIds.includes(nodeId), true, `aspirin should reach ${nodeId}`);
  }
  assert.equal(asa.nodeResults.platelet_function.state, '−');

  const clo = runQualitativeInference({ drugIds: ['clopidogrel'], context, calculationMode: 'primary' });
  for (const nodeId of ['p2y12', 'platelet_activation', 'platelet_gpiib_iiia', 'fibrinogen_binding', 'platelet_aggregation', 'arterial_thrombus_formation']) {
    assert.equal(clo.activeNodeIds.includes(nodeId), true, `clopidogrel should reach ${nodeId}`);
  }
  assert.equal(clo.nodeResults.platelet_function.state, '−');

  assert.equal(NODE_MAP.factor_ix_pool !== undefined, true);
  assert.equal(NODE_MAP.protein_c_activity !== undefined, true);
  assert.equal(war.activeNodeIds.includes('protein_c_activity'), true);
  assert.equal(dab.activeNodeIds.includes('protein_c_activity'), true);

  const referencePathway = [
    'exposed_collagen',
    'vwf_release',
    'platelet_gpib',
    'platelet_gpvi',
    'platelet_gpiib_iiia',
    'txa2_receptor',
    'platelet_adp',
    'p2y12',
    'par1_receptor',
    'platelet_granule_secretion',
    'fibrinogen',
    'platelet_activation',
    'platelet_aggregation',
    'tissue_factor',
    'factor_viia',
    'factor_xii',
    'factor_xi',
    'factor_ix_pool',
    'factor_viii_activity',
    'factor_x',
    'factor_xa',
    'factor_v',
    'prothrombin',
    'thrombin',
    'fibrin',
    'factor_xiii_pool',
    'fibrin_crosslink',
    'arterial_thrombus_formation',
  ];
  for (const [drugId, result] of [
    ['warfarin', war],
    ['apixaban', api],
    ['dabigatran', dab],
    ['heparin', hep],
    ['aspirin', asa],
    ['clopidogrel', clo],
  ] as const) {
    for (const nodeId of referencePathway) {
      assert.equal(result.activeNodeIds.includes(nodeId), true, `${drugId} should show ${nodeId}`);
    }
    assert.equal(result.activeEdgeIds.includes('e-hs-adp-p2y12'), true, `${drugId} should show ADP to P2Y12`);
    assert.equal(result.activeEdgeIds.includes('e-hs-v-va'), true, `${drugId} should show factor V on the common path`);
  }
});











