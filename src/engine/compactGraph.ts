import { METABOLISM_PATHS } from '../data/metabolism';
import { NODE_MAP } from '../data/nodes';
import { SOURCE_MAP } from '../data/sources';
import { DRUG_MAP } from '../data/drugs';
import {
  CausalEdge,
  CausalNode,
  DdiFinding,
  DrugDefinition,
  InferenceOutput,
  MetabolismPath,
} from '../types/pharma';
import { comparisonLabelZh } from './metabolism';
import { wrapNodeText } from './layout';

export interface CompactMetaboliteLine {
  metaboliteName: string;
  metaboliteNodeId?: string;
  targetNodeIds: string[];
  targetNames: string[];
}

export interface CompactDrugCard {
  drugId: string;
  isProdrug: boolean;
  metaboliteLines: CompactMetaboliteLine[];
  extraLines: string[];
  ddiFindingId?: string;
  ddiLabelZh?: string;
}

export interface DdiDetailView {
  findingId: string;
  titleZh: string;
  mechanismStepsZh: string[];
  processNotesZh: string[];
  comparisonBaselineZh: string;
  sourceTitles: string[];
  uncertaintyZh?: string;
  limitsZh?: string;
  conditionsZh?: string;
  enteredMainGraph: boolean;
}

export interface CompactMainGraph {
  visibleNodeIds: string[];
  visibleEdges: CausalEdge[];
  hiddenNodeIds: string[];
  compactCards: Record<string, CompactDrugCard>;
  extraLineCounts: Record<string, number>;
  displayEdgeIds: string[];
}

const METABOLISM_STEP_RULES = new Set(['activation-step', 'clearance-step']);

function nodeName(id: string, nodesById: Record<string, CausalNode>, drugs: Record<string, DrugDefinition>): string {
  if (id.startsWith('drug:')) return drugs[id.slice(5)]?.name ?? id;
  return nodesById[id]?.name ?? id;
}

function selectedPaths(drugIds: string[], paths: MetabolismPath[]): MetabolismPath[] {
  const selected = new Set(drugIds);
  return paths.filter((path) => selected.has(path.drugId));
}

function isMetabolismStep(node: CausalNode | undefined): boolean {
  return Boolean(node?.conflictRule && METABOLISM_STEP_RULES.has(node.conflictRule));
}

function outgoingTargets(
  fromId: string,
  edges: CausalEdge[],
  visible: Set<string>,
): CausalEdge[] {
  return edges.filter((edge) => edge.from === fromId && visible.has(edge.to) && !edge.isFeedback);
}

/**
 * Display-only projection of the main graph.
 * Inference, stored metabolism nodes, and stored edges stay unchanged.
 */
export function projectCompactMainGraph(args: {
  inference: InferenceOutput;
  visibleNodeIds: string[];
  visibleEdgeIds: string[];
  drugIds: string[];
  drugsCatalog?: Record<string, DrugDefinition>;
  nodesById?: Record<string, CausalNode>;
  paths?: MetabolismPath[];
}): CompactMainGraph {
  const drugs = args.drugsCatalog ?? DRUG_MAP;
  const nodesById = args.nodesById ?? NODE_MAP;
  const paths = args.paths ?? METABOLISM_PATHS;
  const visible = new Set(args.visibleNodeIds);
  const visibleEdges = args.visibleEdgeIds
    .map((id) => args.inference.edgeResults[id]?.edge)
    .filter((edge): edge is CausalEdge => Boolean(edge));
  const activePaths = selectedPaths(args.drugIds, paths);

  const hidden = new Set<string>();

  // Process / clearance / transport steps stay in data and inference, but leave the main graph.
  args.visibleNodeIds.forEach((id) => {
    if (isMetabolismStep(nodesById[id])) hidden.add(id);
  });

  const compactCards: Record<string, CompactDrugCard> = {};
  const displayEdges: CausalEdge[] = [];

  activePaths.forEach((path) => {
    if (!path.isProdrug) return;
    const activeMetabolites = path.metabolites.filter((item) => item.activity === 'active' && item.nodeId);
    if (activeMetabolites.length === 0) return;

    const drugNodeId = `drug:${path.drugId}`;
    if (!visible.has(drugNodeId)) return;

    if (path.exposureNodeId && visible.has(path.exposureNodeId)) hidden.add(path.exposureNodeId);

    const metaboliteLines: CompactMetaboliteLine[] = [];
    activeMetabolites.forEach((metabolite) => {
      const metaboliteId = metabolite.nodeId!;
      if (visible.has(metaboliteId)) hidden.add(metaboliteId);
      const activeEdges = args.inference.activeEdgeIds
        .map((id) => args.inference.edgeResults[id]?.edge)
        .filter((edge): edge is CausalEdge => Boolean(edge));
      const targetEdges = outgoingTargets(metaboliteId, activeEdges, visible)
        .filter((edge) => !hidden.has(edge.to) && !isMetabolismStep(nodesById[edge.to]));
      const targetNodeIds = Array.from(new Set(targetEdges.map((edge) => edge.to)));
      metaboliteLines.push({
        metaboliteName: metabolite.name,
        metaboliteNodeId: metaboliteId,
        targetNodeIds,
        targetNames: targetNodeIds.map((id) => nodeName(id, nodesById, drugs)),
      });

      targetEdges.forEach((edge) => {
        const displayId = `display-edge:${path.drugId}:${metaboliteId}:${edge.to}:${edge.id}`;
        if (displayEdges.some((item) => item.id === displayId)) return;
        displayEdges.push({
          id: displayId,
          from: drugNodeId,
          to: edge.to,
          direction: edge.direction,
          verb: edge.verb,
          isFeedback: false,
          tissue: edge.tissue,
          sourceId: edge.sourceId,
          reviewStatus: edge.reviewStatus,
          mechanismDetailZh: `${drugs[path.drugId]?.name ?? path.drugId} 前藥經活化後，由 ${metabolite.name} 作用於 ${nodeName(edge.to, nodesById, drugs)}。主圖精簡顯示此段，推論仍走活性代謝物。`,
          drugId: path.drugId,
          drugAbbreviation: drugs[path.drugId]?.abbreviation,
        });
      });
    });

    const finding = args.inference.metabolism?.findings.find(
      (item) => item.affectedDrugId === path.drugId && (item.enteredMainGraph || item.status === 'recorded' || item.status === 'unconfirmed'),
    );
    const extraLines: string[] = [];
    if (metaboliteLines.length === 1) {
      extraLines.push('前藥 → 活性代謝物');
      const targetLabels = metaboliteLines[0].targetNodeIds.map(
        (id) => nodesById[id]?.abbreviation ?? nodeName(id, nodesById, drugs),
      );
      if (targetLabels.length > 0) extraLines.push(`→ ${targetLabels.join('、')}`);
    } else {
      metaboliteLines.forEach((line) => {
        extraLines.push(`前藥 → ${line.metaboliteName}`);
        const targetLabels = line.targetNodeIds.map(
          (id) => nodesById[id]?.abbreviation ?? nodeName(id, nodesById, drugs),
        );
        if (targetLabels.length > 0) extraLines.push(`→ ${targetLabels.join('、')}`);
      });
    }

    let ddiFindingId: string | undefined;
    let ddiLabelZh: string | undefined;
    if (finding && args.inference.metabolism?.includeMetabolismInteractions !== false) {
      ddiFindingId = finding.id;
      const marker = finding.comparisonLabelZh;
      ddiLabelZh = `DDI ${marker}`;
      extraLines.push(ddiLabelZh);
      if (finding.comparison === 'weaker') {
        extraLines.push('活性代謝物較單用時減少');
      } else if (finding.comparison === 'stronger') {
        extraLines.push('活性代謝物較單用時增加');
      }
      extraLines.push('比較：單用，非基線 +／−');
    }

    compactCards[drugNodeId] = {
      drugId: path.drugId,
      isProdrug: true,
      metaboliteLines,
      extraLines,
      ddiFindingId,
      ddiLabelZh,
    };
  });

  // Hide a substrate-only enzyme on the main graph when no selected drug directly inhibits or induces it.
  const perpetratorEnzymes = new Set(
    activePaths
      .filter((path) => path.role === 'inhibitor' || path.role === 'inducer')
      .map((path) => path.enzymeOrProcessId),
  );
  activePaths
    .filter((path) => path.role === 'substrate')
    .forEach((path) => {
      if (perpetratorEnzymes.has(path.enzymeOrProcessId)) return;
      const enzymeId = path.enzymeOrProcessId;
      if (!visible.has(enzymeId) || hidden.has(enzymeId)) return;
      const selectedDrugActsOnEnzyme = args.drugIds.some((drugId) =>
        (drugs[drugId]?.actions ?? []).some((action) => action.targetNodeId === enzymeId),
      );
      if (!selectedDrugActsOnEnzyme) hidden.add(enzymeId);
    });

  // Parent-exposure bookkeeping nodes stay hidden when the drug already has a non-metabolism path on the main graph.
  activePaths.forEach((path) => {
    path.metabolites.forEach((item) => {
      if (item.nodeId && visible.has(item.nodeId)) hidden.add(item.nodeId);
    });
  });

  activePaths.forEach((path) => {
    if (path.isProdrug) return;
    const exposureId = path.exposureNodeId;
    if (!exposureId || !visible.has(exposureId)) return;
    const drug = drugs[path.drugId];
    const hasOwnPharmacologicTarget = (drug?.actions ?? []).some((action) => {
      const target = nodesById[action.targetNodeId];
      if (!target) return false;
      if (action.targetNodeId === exposureId) return false;
      if (isMetabolismStep(target)) return false;
      if (path.enzymeOrProcessId === action.targetNodeId) return false;
      return visible.has(action.targetNodeId);
    });
    if (hasOwnPharmacologicTarget) hidden.add(exposureId);
  });

  const visibleNodeIds = args.visibleNodeIds.filter((id) => !hidden.has(id));
  const kept = new Set(visibleNodeIds);
  const keptEdges = visibleEdges.filter((edge) => kept.has(edge.from) && kept.has(edge.to));
  const compactVisibleEdges = [...keptEdges, ...displayEdges.filter((edge) => kept.has(edge.from) && kept.has(edge.to))];

  const extraLineCounts: Record<string, number> = {};
  Object.entries(compactCards).forEach(([nodeId, card]) => {
    extraLineCounts[nodeId] = card.extraLines.reduce(
      (sum, line) => sum + wrapNodeText(line, 22).length,
      0,
    );
  });

  return {
    visibleNodeIds,
    visibleEdges: compactVisibleEdges,
    hiddenNodeIds: Array.from(hidden),
    compactCards,
    extraLineCounts,
    displayEdgeIds: displayEdges.map((edge) => edge.id),
  };
}

export function buildDdiDetailView(
  finding: DdiFinding,
  args: {
    inference: InferenceOutput;
    drugsCatalog?: Record<string, DrugDefinition>;
    nodesById?: Record<string, CausalNode>;
    paths?: MetabolismPath[];
  },
): DdiDetailView {
  const drugs = args.drugsCatalog ?? DRUG_MAP;
  const nodesById = args.nodesById ?? NODE_MAP;
  const paths = args.paths ?? METABOLISM_PATHS;
  const perpetrator = drugs[finding.perpetratorDrugId];
  const affected = drugs[finding.affectedDrugId];
  const enzymeName = nodeName(finding.enzymeOrProcessId, nodesById, drugs);
  const perpetratorPath = paths.find(
    (path) =>
      path.drugId === finding.perpetratorDrugId &&
      path.enzymeOrProcessId === finding.enzymeOrProcessId &&
      (path.role === 'inhibitor' || path.role === 'inducer'),
  );
  const substratePath = paths.find(
    (path) =>
      path.drugId === finding.affectedDrugId &&
      path.enzymeOrProcessId === finding.enzymeOrProcessId &&
      path.role === 'substrate',
  );

  const mechanismStepsZh: string[] = [];
  if (perpetratorPath?.role === 'inhibitor') {
    mechanismStepsZh.push(`${perpetrator?.name ?? finding.perpetratorDrugId} 抑制 ${enzymeName}`);
  } else if (perpetratorPath?.role === 'inducer') {
    mechanismStepsZh.push(`${perpetrator?.name ?? finding.perpetratorDrugId} 誘導 ${enzymeName}`);
  } else {
    mechanismStepsZh.push(finding.mechanismZh);
  }

  if (substratePath?.reactionKind === 'activation') {
    if (finding.comparison === 'weaker' || finding.effectOnExposure === 'decrease') {
      mechanismStepsZh.push(`→ ${affected?.name ?? finding.affectedDrugId} 活化減少`);
      mechanismStepsZh.push('→ 活性代謝物生成減少');
    } else if (finding.comparison === 'stronger' || finding.effectOnExposure === 'increase') {
      mechanismStepsZh.push(`→ ${affected?.name ?? finding.affectedDrugId} 活化增加`);
      mechanismStepsZh.push('→ 活性代謝物生成增加');
    } else {
      mechanismStepsZh.push(`→ ${affected?.name ?? finding.affectedDrugId} 活化改變未能判定`);
    }
  } else if (substratePath) {
    mechanismStepsZh.push(`→ 受影響實體：${finding.affectedEntity === 'parent' ? '原藥' : finding.affectedEntity ?? '未標明'}`);
  }

  const processNotesZh: string[] = [];
  if (substratePath?.stepNodeId) {
    processNotesZh.push(`過程節點（只在此詳細說明出現）：${nodeName(substratePath.stepNodeId, nodesById, drugs)}`);
  }
  paths
    .filter((path) => path.drugId === finding.perpetratorDrugId && path.stepNodeId)
    .forEach((path) => {
      processNotesZh.push(`作用藥自身過程：${nodeName(path.stepNodeId!, nodesById, drugs)}`);
    });
  if (substratePath?.metabolites.some((item) => item.activity === 'active')) {
    substratePath.metabolites
      .filter((item) => item.activity === 'active')
      .forEach((item) => {
        processNotesZh.push(`活性代謝物：${item.name}${item.nodeId ? `（${nodeName(item.nodeId, nodesById, drugs)}）` : ''}`);
      });
  }

  return {
    findingId: finding.id,
    titleZh: `${finding.status === 'recorded' ? '已記錄交互' : finding.status === 'unconfirmed' ? '未確認' : '未記錄'} · ${finding.comparisonLabelZh}`,
    mechanismStepsZh,
    processNotesZh,
    comparisonBaselineZh: `DDI「${comparisonLabelZh(finding.comparison)}」是相對不含 ${perpetrator?.name ?? finding.perpetratorDrugId}、也就是相對 ${affected?.name ?? finding.affectedDrugId} 單用或去掉作用藥後的比較。主圖 +／− 仍是相對所選情境基線。抑制變弱不是轉為促進，也不是逆轉。`,
    sourceTitles: finding.sourceIds.map((id) => SOURCE_MAP[id]?.title ?? id),
    uncertaintyZh: finding.uncertaintyZh ?? finding.unjudgedReasonZh,
    limitsZh: finding.limitsZh,
    conditionsZh: finding.conditionsZh,
    enteredMainGraph: finding.enteredMainGraph,
  };
}
